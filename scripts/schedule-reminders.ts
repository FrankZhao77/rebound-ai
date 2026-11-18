import { Client } from "pg";

// Usage: npm run reminders:schedule -- https://your-app.vercel.app
// Sets up a database job that calls the app's reminder route every 15 minutes. The secret is
// kept in the database vault, not in this repo. Run it again to change the URL or secret.
async function main() {
  const appUrl = process.argv[2]?.replace(/\/$/, "");
  if (!appUrl?.startsWith("https://")) throw new Error("Pass the app's https URL.");
  if (!process.env.CRON_SECRET || !process.env.SUPABASE_DB_URL) throw new Error("CRON_SECRET and SUPABASE_DB_URL must be in .env.local.");

  const client = new Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("create extension if not exists pg_cron");
    await client.query("create extension if not exists pg_net");
    await client.query("delete from vault.secrets where name = 'reminders_cron_secret'");
    await client.query("select vault.create_secret($1, 'reminders_cron_secret')", [process.env.CRON_SECRET]);
    await client.query("select cron.unschedule(jobid) from cron.job where jobname = 'rebound-reminders'");
    await client.query(
      `select cron.schedule('rebound-reminders', '*/15 * * * *', $job$
        select net.http_post(
          url := '${appUrl.replace(/'/g, "")}/api/reminders',
          headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reminders_cron_secret'))
        )
      $job$)`,
    );
    console.log(`Reminders will be checked every 15 minutes at ${appUrl}/api/reminders.`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
