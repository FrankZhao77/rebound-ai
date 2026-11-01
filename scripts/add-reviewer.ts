import { createClient } from "@supabase/supabase-js";

// Usage: npm run reviewer:add -- person@example.com "Display Name"
// The person must sign up first. Email isn't verified at sign-up, so the role is tied to the
// account that exists when the team runs this, not to whoever signs up with that email later.
async function main() {
  const [email, displayName] = process.argv.slice(2);
  if (!email || !displayName) throw new Error('Usage: npm run reviewer:add -- person@example.com "Display Name"');

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  const user = data.users.find((candidate) => candidate.email?.toLowerCase() === email.toLowerCase());
  if (!user) throw new Error(`No account for ${email}. They need to sign up first.`);

  const { error: writeError } = await db.from("reviewers").upsert({ user_id: user.id, display_name: displayName });
  if (writeError) throw writeError;
  console.log(`${displayName} is now a reviewer.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
