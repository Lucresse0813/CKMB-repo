"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { LoaderCircle, Save, ShieldCheck, UserPlus, UserRound } from "lucide-react";

type StaffRole = "admin" | "checkpoint" | "pending";
type Checkpoint = { id: string; name: string; active: boolean };
type StaffUser = {
  id: string;
  full_name: string;
  email: string;
  role: StaffRole;
  is_active: boolean;
  checkpoint_id: string | null;
  checkpointName: string | null;
  created_at: string;
};

type StaffResponse = { users: StaffUser[]; checkpoints: Checkpoint[]; currentUserId: string };

async function fetchStaff(): Promise<StaffResponse> {
  const response = await fetch("/api/admin/users", { cache: "no-store" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Account list could not be loaded.");
  return body as StaffResponse;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "The account operation could not be completed.";
}

export function StaffManager() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [roles, setRoles] = useState<Record<string, StaffRole>>({});
  const [activeStates, setActiveStates] = useState<Record<string, boolean>>({});
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [currentUserId, setCurrentUserId] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "checkpoint">("checkpoint");
  const [newCheckpoint, setNewCheckpoint] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchStaff();
      setUsers(result.users);
      setCheckpoints(result.checkpoints);
      setRoles(Object.fromEntries(result.users.map((user) => [user.id, user.role])));
      setActiveStates(Object.fromEntries(result.users.map((user) => [user.id, user.is_active])));
      setAssignments(Object.fromEntries(result.users.map((user) => [user.id, user.checkpoint_id || ""])));
      setNames(Object.fromEntries(result.users.map((user) => [user.id, user.full_name])));
      setEmails(Object.fromEntries(result.users.map((user) => [user.id, user.email])));
      setCurrentUserId(result.currentUserId);
      setNewCheckpoint((current) =>
        current || result.checkpoints.find((checkpoint) => checkpoint.active)?.id || "",
      );
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void fetchStaff()
      .then((result) => {
        if (!active) return;
        setUsers(result.users);
        setCheckpoints(result.checkpoints);
        setRoles(Object.fromEntries(result.users.map((user) => [user.id, user.role])));
        setActiveStates(Object.fromEntries(result.users.map((user) => [user.id, user.is_active])));
        setAssignments(Object.fromEntries(result.users.map((user) => [user.id, user.checkpoint_id || ""])));
        setNames(Object.fromEntries(result.users.map((user) => [user.id, user.full_name])));
        setEmails(Object.fromEntries(result.users.map((user) => [user.id, user.email])));
        setCurrentUserId(result.currentUserId);
        setNewCheckpoint((current) =>
          current || result.checkpoints.find((checkpoint) => checkpoint.active)?.id || "",
        );
      })
      .catch((caught: unknown) => {
        if (active) setError(getErrorMessage(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy("create");
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          fullName: fullName.trim(),
          password,
          role: newRole,
          checkpointId: newRole === "checkpoint" ? newCheckpoint || null : null,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The account could not be created.");
      setEmail("");
      setFullName("");
      setPassword("");
      setConfirmPassword("");
      setMessage("Account created and invitation email sent. Share the initial password securely with the account holder.");
      await load();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy("");
    }
  }

  async function saveAccount(user: StaffUser, isActive = activeStates[user.id] ?? user.is_active) {
    const role = roles[user.id] || user.role;
    const checkpointId = assignments[user.id] || "";
    setBusy(user.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          isActive,
          checkpointId: role === "checkpoint" ? checkpointId || null : null,
          fullName: names[user.id]?.trim() || user.full_name,
          email: emails[user.id]?.trim() || user.email,
        }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "The account settings could not be updated.");
      setMessage(`Account settings updated for ${names[user.id]?.trim() || user.full_name}.`);
      await load();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setBusy("");
    }
  }

  const activeCheckpoints = checkpoints.filter((checkpoint) => checkpoint.active);

  return (
    <div className="space-y-6">
      <form onSubmit={createAccount} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-[#26744d]"><UserPlus size={19} /></div>
          <div><h2 className="font-bold">Create an account</h2><p className="text-sm text-slate-500">Set an initial password and send the account holder a Supabase invitation. Share the password securely. Only administrators assign roles.</p></div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">Full name
            <input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} maxLength={120} className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3" autoComplete="name" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Email
            <input value={email} onChange={(event) => setEmail(event.target.value)} required type="email" maxLength={254} className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3" autoComplete="email" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Password
            <input value={password} onChange={(event) => setPassword(event.target.value)} required type="password" minLength={8} maxLength={72} autoComplete="new-password" className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Confirm password
            <input value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required type="password" minLength={8} maxLength={72} autoComplete="new-password" className="mt-2 h-11 w-full rounded-lg border border-slate-200 px-3" />
          </label>
          <label className="text-sm font-semibold text-slate-700">Role
            <select value={newRole} onChange={(event) => setNewRole(event.target.value as "admin" | "checkpoint")} className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3">
              <option value="checkpoint">Checkpoint personnel</option>
              <option value="admin">Administrator</option>
            </select>
          </label>
          {newRole === "checkpoint" && (
            <label className="text-sm font-semibold text-slate-700">Assigned checkpoint
              <select value={newCheckpoint} onChange={(event) => setNewCheckpoint(event.target.value)} required disabled={!activeCheckpoints.length} className="mt-2 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 disabled:bg-slate-50">
                <option value="">Select a checkpoint</option>
                {activeCheckpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.name}</option>)}
              </select>
            </label>
          )}
        </div>
        {newRole === "checkpoint" && !activeCheckpoints.length && (
          <p className="mt-3 text-sm text-amber-800">Create an active checkpoint before adding checkpoint personnel.</p>
        )}
        <button disabled={busy === "create" || (newRole === "checkpoint" && !activeCheckpoints.length)} className="mt-4 flex h-10 items-center gap-2 rounded-lg bg-[#26744d] px-4 text-sm font-bold text-white disabled:opacity-60">
          {busy === "create" ? <LoaderCircle size={16} className="animate-spin" /> : <UserPlus size={16} />} Create account
        </button>
      </form>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4"><h2 className="font-bold">Accounts and permissions</h2><p className="mt-1 text-xs text-slate-500">Administrators can edit names, email addresses, roles, and checkpoint assignments. Email changes apply immediately.</p></div>
        {loading ? (
          <div className="flex min-h-36 items-center justify-center gap-2 text-sm text-slate-500"><LoaderCircle size={17} className="animate-spin" />Loading accounts…</div>
        ) : users.length ? (
          <div className="divide-y">
            {users.map((user) => (
              <article key={user.id} className="grid gap-3 p-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(150px,.8fr)_minmax(180px,1fr)_auto_auto] lg:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <UserRound size={19} className="mt-0.5 shrink-0 text-slate-400" />
                  <div className="grid min-w-0 flex-1 gap-2">
                    <label className="text-xs font-semibold text-slate-500">Full name
                      <input
                        value={names[user.id] ?? user.full_name}
                        onChange={(event) => setNames((current) => ({ ...current, [user.id]: event.target.value }))}
                        maxLength={120}
                        disabled={user.id === currentUserId}
                        aria-label={`Full name for ${user.full_name}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-800 disabled:bg-slate-50"
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-500">Email
                      <input
                        type="email"
                        value={emails[user.id] ?? user.email}
                        onChange={(event) => setEmails((current) => ({ ...current, [user.id]: event.target.value }))}
                        maxLength={254}
                        disabled={user.id === currentUserId}
                        aria-label={`Email for ${user.full_name}`}
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-800 disabled:bg-slate-50"
                      />
                    </label>
                    <p className={`mt-1 text-xs font-semibold ${user.is_active ? "text-emerald-700" : "text-amber-700"}`}>{user.is_active ? "Active" : "Inactive"}</p>
                    <p className="mt-1 text-xs text-slate-400">Added {new Date(user.created_at).toLocaleDateString("en-PH")}</p>
                  </div>
                </div>
                <label className="text-xs font-semibold text-slate-500">Role
                  <select value={roles[user.id] || user.role} disabled={user.id === currentUserId} onChange={(event) => setRoles((current) => ({ ...current, [user.id]: event.target.value as StaffRole }))} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800 disabled:bg-slate-50">
                    <option value="admin">Administrator</option>
                    <option value="checkpoint">Checkpoint personnel</option>
                    <option value="pending">Unassigned</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-500">Checkpoint
                  <select value={assignments[user.id] || ""} onChange={(event) => setAssignments((current) => ({ ...current, [user.id]: event.target.value }))} disabled={user.id === currentUserId || (roles[user.id] || user.role) !== "checkpoint"} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800 disabled:bg-slate-50 disabled:text-slate-400">
                    <option value="">Not assigned</option>
                    {checkpoints.map((checkpoint) => <option key={checkpoint.id} value={checkpoint.id}>{checkpoint.name}{checkpoint.active ? "" : " (inactive)"}</option>)}
                  </select>
                </label>
                <button type="button" onClick={() => void saveAccount(user)} disabled={busy === user.id || user.id === currentUserId} className="flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-bold hover:bg-slate-50 disabled:opacity-60">
                  {busy === user.id ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />} Save
                </button>
                <button
                  type="button"
                  onClick={() => void saveAccount(user, !(activeStates[user.id] ?? user.is_active))}
                  disabled={busy === user.id || user.id === currentUserId}
                  className={`h-10 rounded-lg border px-3 text-sm font-bold disabled:opacity-50 ${user.is_active ? "border-amber-200 text-amber-800 hover:bg-amber-50" : "border-emerald-200 text-emerald-800 hover:bg-emerald-50"}`}
                  title={user.id === currentUserId ? "You cannot deactivate your own account." : undefined}
                >
                  {user.is_active ? "Deactivate" : "Activate"}
                </button>
                {user.role === "admin" && <p className="lg:col-span-5 flex items-center gap-1 text-xs text-emerald-700"><ShieldCheck size={14} /> Administrator access to shared client records and scan history.</p>}
              </article>
            ))}
          </div>
        ) : (
          <div className="grid min-h-36 place-items-center px-5 text-sm text-slate-500">No accounts available.</div>
        )}
      </section>
    </div>
  );
}
