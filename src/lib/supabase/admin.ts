import "server-only";
import { createClient } from "@supabase/supabase-js";

// Uses the secret key, which bypasses access rules. Only for the AI usage ledger.
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
