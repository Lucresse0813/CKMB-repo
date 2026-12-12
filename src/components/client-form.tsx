"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { ImagePlus, FileText, LoaderCircle, Trash2, Save } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { CameraCapture } from "@/components/camera-capture";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PROFILE_IMAGE_TYPES = new Set(["image/jpeg", "image/png"]);
const DOCUMENT_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);

type InitialClient = {
  id?: string;
  full_name?: string;
  contact_number?: string;
  gender?: string;
  address?: string;
  profile_url?: string;
  profile_preview_url?: string;
  forest_product_type?: string | null;
  quantity?: number | string | null;
  measurement_unit?: "BF" | "M3" | null;
  total_board_feet?: number | string | null;
  vehicle_type?: string | null;
  plate_number?: string | null;
  destination?: string | null;
  consignee?: string | null;
  share_contact?: boolean;
  share_gender?: boolean;
  share_address?: boolean;
  documents_public?: boolean;
};

export function ClientForm({ initial }: { initial?: InitialClient }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [profilePreview, setProfilePreview] = useState(initial?.profile_preview_url || "");
  const [profileRemoved, setProfileRemoved] = useState(false);
  const [documents, setDocuments] = useState<File[]>([]);
  const [measurementUnit, setMeasurementUnit] = useState<"BF" | "M3">(initial?.measurement_unit || "BF");

  useEffect(() => {
    return () => {
      if (profilePreview.startsWith("blob:")) URL.revokeObjectURL(profilePreview);
    };
  }, [profilePreview]);

  function chooseProfile(file: File) {
    if (!PROFILE_IMAGE_TYPES.has(file.type)) {
      setError("Profile photos must be a JPEG or PNG image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("Profile photos must be 10 MB or smaller.");
      return;
    }
    setError("");
    setProfileFile(file);
    setProfileRemoved(false);
    setProfilePreview(URL.createObjectURL(file));
  }

  function addDocuments(files: File[]) {
    const validFiles = files.filter((file) => DOCUMENT_TYPES.has(file.type) && file.size <= MAX_UPLOAD_BYTES);
    const invalidFiles = files.filter((file) => !DOCUMENT_TYPES.has(file.type) || file.size > MAX_UPLOAD_BYTES);
    if (invalidFiles.length > 0) {
      setError("Supporting files must be JPEG, PNG, or PDF and 10 MB or smaller. Invalid files were not added.");
    } else {
      setError("");
    }
    if (validFiles.length > 0) setDocuments((current) => [...current, ...validFiles]);
  }

  function safeFileName(name: string) {
    return name.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "upload";
  }

  function randomToken() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      setLoading(true);
      setError("");
      const form = new FormData(event.currentTarget);
      const supabase = createBrowserSupabase();
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        const user = session?.user;
        if (!user) throw new Error("Your session expired. Please sign in again.");
        const forestProductType = String(form.get("forestProductType") || "").trim();
        const quantityText = String(form.get("quantity") || "").trim();
        const quantity = Number(quantityText);
        const selectedUnit = String(form.get("measurementUnit") || "");
        const decimalPlaces = quantityText.includes(".") ? quantityText.split(".")[1].length : 0;
        if (!forestProductType) throw new Error("Type of forest product is required.");
        if (!quantityText || !Number.isFinite(quantity) || quantity < 0 || quantity > 999999999999.999) {
          throw new Error("Enter a valid quantity of zero or greater.");
        }
        if (selectedUnit !== "BF" && selectedUnit !== "M3") {
          throw new Error("Choose Board Feet or Cubic Meter as the measurement unit.");
        }
        if ((selectedUnit === "BF" && decimalPlaces > 2) || (selectedUnit === "M3" && decimalPlaces > 3)) {
          throw new Error(selectedUnit === "BF"
            ? "Board Feet can have up to two decimal places."
            : "Cubic Meter can have up to three decimal places.");
        }
        const payload = {
          full_name: String(form.get("fullName")).trim(),
          contact_number: String(form.get("contactNumber")).trim(),
          gender: String(form.get("gender")),
          address: String(form.get("address")).trim(),
          forest_product_type: forestProductType,
          quantity,
          measurement_unit: selectedUnit,
          vehicle_type: String(form.get("vehicleType") || "").trim() || null,
          plate_number: String(form.get("plateNumber") || "").trim() || null,
          destination: String(form.get("destination") || "").trim() || null,
          consignee: String(form.get("consignee") || "").trim() || null,
          share_contact: form.get("shareContact") === "on",
          share_gender: form.get("shareGender") === "on",
          share_address: form.get("shareAddress") === "on",
          documents_public: form.get("documentsPublic") === "on",
        };
        if (!payload.full_name || !payload.contact_number || !payload.address) throw new Error("Required fields cannot be empty.");

        let clientId = initial?.id;
        let profilePath = initial?.profile_url || null;

        if (clientId) {
          const { error: updateError } = await supabase.from("clients").update(payload).eq("id", clientId);
          if (updateError) throw updateError;
        } else {
          const { data: created, error: createError } = await supabase
            .from("clients")
            .insert({ ...payload, owner_id: user.id })
            .select("id")
            .single();
          if (createError) throw createError;
          clientId = created.id;
        }

        if (profileFile) {
          profilePath = `clients/${clientId}/profiles/${crypto.randomUUID()}-${safeFileName(profileFile.name)}`;
          const { error: uploadError } = await supabase.storage
            .from("client-files")
            .upload(profilePath, profileFile);
          if (uploadError) throw uploadError;
          const { error: profileError } = await supabase
            .from("clients")
            .update({ profile_url: profilePath })
            .eq("id", clientId);
          if (profileError) throw profileError;
        } else if (profileRemoved && initial?.id) {
          const { error: profileError } = await supabase
            .from("clients")
            .update({ profile_url: null })
            .eq("id", clientId);
          if (profileError) throw profileError;
        }

        if (!initial?.id) {
          const token = randomToken();
          const { error: tokenError } = await supabase.from("qr_tokens").insert({ client_id: clientId, token, active: true });
          if (tokenError) throw tokenError;
        }

        const documentRecords = await Promise.all(documents.map(async (file) => {
          const path = `clients/${clientId}/documents/${crypto.randomUUID()}-${safeFileName(file.name)}`;
          const { error: uploadError } = await supabase.storage.from("client-files").upload(path, file);
          if (uploadError) throw uploadError;
          return {
            client_id: clientId,
            owner_id: user.id,
            name: file.name,
            file_path: path,
            mime_type: file.type,
            size_bytes: file.size,
          };
        }));
        if (documentRecords.length > 0) {
          const { error: documentsError } = await supabase.from("client_documents").insert(documentRecords);
          if (documentsError) throw documentsError;
        }

        router.push(`/dashboard/clients/${clientId}`);
        router.refresh();
      } catch (caught) {
        const message =
          caught instanceof Error
            ? caught.message
            : typeof caught === "object" &&
                caught !== null &&
                "message" in caught &&
                typeof caught.message === "string"
              ? caught.message
              : "Could not save client.";
        setError(message);
      } finally {
        setLoading(false);
      }
    }} className="space-y-6">
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <section className="rounded-2xl border border-slate-200/70 bg-white p-5 lg:p-7">
        <h2 className="mb-5 text-lg font-bold">Personal Information</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="text-sm font-semibold">Full Name *<input name="fullName" defaultValue={initial?.full_name} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" /></label>
          <label className="text-sm font-semibold">Contact Number *<input name="contactNumber" defaultValue={initial?.contact_number} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" /></label>
          <label className="text-sm font-semibold">Gender *<select name="gender" defaultValue={initial?.gender || ""} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]"><option value="" disabled>Select gender</option><option>Male</option><option>Female</option></select></label>
          <label className="text-sm font-semibold md:col-span-2">Complete Address *<textarea name="address" defaultValue={initial?.address} required rows={3} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-3 outline-none focus:border-[#26744d]" /></label>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200/70 bg-white p-5 lg:p-7">
        <h2 className="mb-5 text-lg font-bold">Forest Product Information</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="text-sm font-semibold">Type of Forest Product *
            <input name="forestProductType" defaultValue={initial?.forest_product_type || ""} required maxLength={120} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" placeholder="e.g. Lumber" />
          </label>
          <label className="text-sm font-semibold">Unit of Measurement *
            <select name="measurementUnit" value={measurementUnit} onChange={(event) => setMeasurementUnit(event.target.value as "BF" | "M3")} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]">
              <option value="BF">Board Feet (BF)</option>
              <option value="M3">Cubic Meter (m³)</option>
            </select>
          </label>
          <label className="text-sm font-semibold">Quantity ({measurementUnit === "BF" ? "Board Feet" : "Cubic Meter"}) *
            <input name="quantity" type="number" min="0" max="999999999999.999" step={measurementUnit === "BF" ? "0.01" : "0.001"} defaultValue={initial?.quantity ?? initial?.total_board_feet ?? ""} required className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" placeholder={measurementUnit === "BF" ? "e.g. 500" : "e.g. 2.5"} />
          </label>
        </div>
        <p className="mt-4 text-xs text-slate-500">The approving account is recorded automatically when the client is first registered.</p>
      </section>
      <section className="rounded-2xl border border-slate-200/70 bg-white p-5 lg:p-7">
        <h2 className="mb-5 text-lg font-bold">Transportation and Shipment Information</h2>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="text-sm font-semibold">Type of Vehicle
            <input name="vehicleType" list="client-vehicle-types" maxLength={80} defaultValue={initial?.vehicle_type || ""} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" placeholder="Select or enter a vehicle type" />
            <datalist id="client-vehicle-types">
              <option value="Truck" />
              <option value="Elf Truck" />
              <option value="Forward Truck" />
              <option value="Pickup" />
              <option value="Van" />
            </datalist>
          </label>
          <label className="text-sm font-semibold">Plate Number
            <input name="plateNumber" maxLength={24} defaultValue={initial?.plate_number || ""} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" />
          </label>
          <label className="text-sm font-semibold">Place of Destination
            <input name="destination" maxLength={240} defaultValue={initial?.destination || ""} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" />
          </label>
          <label className="text-sm font-semibold">Consignee
            <input name="consignee" maxLength={160} defaultValue={initial?.consignee || ""} className="mt-2 h-12 w-full rounded-xl border border-slate-200 px-3 outline-none focus:border-[#26744d]" />
          </label>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200/70 bg-white p-5 lg:p-7">
        <h2 className="mb-5 text-lg font-bold">Client Photo</h2>
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <div className="grid h-28 w-28 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-slate-400">{profilePreview ? <Image src={profilePreview} alt="Profile preview" width={112} height={112} unoptimized className="h-full w-full object-contain" /> : <ImagePlus />}</div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold hover:bg-slate-50"><ImagePlus size={17} className="mr-2" />Choose Photo<input type="file" accept="image/jpeg,image/png" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) chooseProfile(file); event.currentTarget.value = ""; }} /></label>
            <CameraCapture label={profilePreview ? "Retake Photo" : "Take Photo"} facingMode="user" onCapture={chooseProfile} />
            {profilePreview && <button type="button" onClick={() => { setProfileFile(null); setProfileRemoved(true); setProfilePreview(""); }} className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-bold text-red-600 hover:bg-red-50">Remove</button>}
            <p className="w-full text-xs text-slate-500">JPG or PNG, up to 10 MB. Captured photos can be reviewed before saving.</p>
          </div>
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200/70 bg-white p-5 lg:p-7">
        <h2 className="mb-5 text-lg font-bold">Documents</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-sm font-semibold text-slate-600 hover:bg-emerald-50/40"><FileText className="mb-2 text-[#26744d]" />Choose files<input type="file" multiple accept=".jpg,.jpeg,.png,.pdf" className="hidden" onChange={(event) => { addDocuments(Array.from(event.target.files || [])); event.currentTarget.value = ""; }} /></label>
          <div className="flex min-h-24 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50"><CameraCapture label="Take Photo" facingMode="environment" allowFacingModeSwitch={false} onCapture={(file) => addDocuments([file])} /></div>
        </div>
        <p className="mt-2 text-xs text-slate-500">Take a document photo with the rear camera, or choose JPEG, PNG, or PDF files up to 10 MB each. Review each photo before adding it.</p>
        {documents.length > 0 && <div className="mt-4 space-y-2">{documents.map((file, index) => <div key={`${file.name}-${index}`} className="flex items-center rounded-xl border px-4 py-3 text-sm"><FileText size={17} className="mr-3 text-[#26744d]" /><span className="flex-1 truncate">{file.name}</span><button type="button" onClick={() => setDocuments((items) => items.filter((_, i) => i !== index))}><Trash2 size={16} className="text-red-500" /></button></div>)}</div>}
      </section>
      <section className="rounded-2xl border border-slate-200/70 bg-white p-5 lg:p-7">
        <h2 className="mb-5 text-lg font-bold">QR Sharing Permissions</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {[["shareContact","Contact number",initial?.share_contact],["shareGender","Gender",initial?.share_gender],["shareAddress","Complete address",initial?.share_address],["documentsPublic","Uploaded documents",initial?.documents_public]].map(([name, label, checked]) => <label key={String(name)} className="flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-semibold"><span>{String(label)}</span><input name={String(name)} type="checkbox" defaultChecked={Boolean(checked)} className="h-4 w-4 accent-[#26744d]" /></label>)}
        </div>
      </section>
      <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row"><button type="button" onClick={() => router.back()} className="h-12 rounded-xl border border-slate-200 px-5 text-sm font-bold transition-colors hover:bg-slate-50">Cancel</button><button type="reset" onClick={() => { setProfileFile(null); setProfileRemoved(false); setProfilePreview(initial?.profile_preview_url || ""); setDocuments([]); setMeasurementUnit(initial?.measurement_unit || "BF"); }} className="h-12 rounded-xl border border-slate-200 px-5 text-sm font-bold transition-colors hover:bg-slate-50">Reset Form</button><button disabled={loading} className="flex h-12 items-center justify-center rounded-xl bg-[#26744d] px-5 text-sm font-bold text-white transition-colors hover:bg-[#1d6040] disabled:opacity-60">{loading ? <LoaderCircle size={17} className="mr-2 animate-spin" /> : <Save size={17} className="mr-2" />}{loading ? "Saving…" : "Save Client"}</button></div>
    </form>
  );
}
