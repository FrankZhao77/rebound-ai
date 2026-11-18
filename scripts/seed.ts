import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { EXERCISES } from "../content/exercises";

// Loads the library file into the database. A changed entry gets a new version and
// goes back to pending, so edited content can't reach users without a fresh review.
async function main() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data: existing, error } = await db.from("exercises").select("id, version, content_hash, edited_in_app");
  if (error) throw error;
  const byId = new Map((existing ?? []).map((row) => [row.id, row]));

  for (const exercise of EXERCISES) {
    // Level is pacing metadata, so it updates without sending the entry back for review.
    const { level, ...content } = exercise;
    const hash = createHash("sha256").update(JSON.stringify(content)).digest("hex");
    const current = byId.get(exercise.id);
    if (current?.content_hash === hash) {
      await db.from("exercises").update({ level }).eq("id", exercise.id);
      continue;
    }
    if (current?.edited_in_app) {
      console.warn(`Skipped ${exercise.id}: a reviewer edited it in the app. Copy their edit into the file first.`);
      continue;
    }
    const { error: writeError } = await db.from("exercises").upsert({
      ...exercise,
      version: current ? current.version + 1 : 1,
      content_hash: hash,
      status: "pending",
      reviewed_by: null,
      reviewer_name: null,
      reviewed_at: null,
      updated_at: new Date().toISOString(),
    });
    if (writeError) throw writeError;
    console.log(`${current ? "Updated" : "Added"} ${exercise.id}`);
  }
  console.log(`Library has ${EXERCISES.length} entries.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
