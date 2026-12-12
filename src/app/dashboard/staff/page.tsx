import { StaffManager } from "@/components/staff-manager";

export default function StaffPage() {
  return (
    <div>
      <div className="mb-7">
        <p className="text-sm font-semibold text-[#26744d]">Administrator controls</p>
        <h1 className="mt-1 text-3xl font-bold">Staff & Access</h1>
      </div>
      <StaffManager />
    </div>
  );
}
