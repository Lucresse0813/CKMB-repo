export type AuthSessionStatus = {
  valid: boolean;
  active: boolean;
  role: "admin" | "checkpoint" | "pending" | null;
  expires_at: string | null;
  server_now: string;
};

export function isAuthSessionStatus(value: unknown): value is AuthSessionStatus {
  if (typeof value !== "object" || value === null) return false;
  const status = value as Record<string, unknown>;
  return (
    typeof status.valid === "boolean" &&
    typeof status.active === "boolean" &&
    (status.role === null ||
      status.role === "admin" ||
      status.role === "checkpoint" ||
      status.role === "pending") &&
    (status.expires_at === null || typeof status.expires_at === "string") &&
    typeof status.server_now === "string"
  );
}
