import { StorageApiError } from "@supabase/supabase-js";

export function isMissingStorageObject(error: unknown): boolean {
  return (
    error instanceof StorageApiError &&
    (error.code === "NoSuchKey" || (error.status === 404 && error.code === undefined))
  );
}
