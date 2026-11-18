import { createBrowserClient } from "@supabase/ssr";

// Used only to upload documents straight to private storage, under the user's own access rules.
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
}
