import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { EXERCISES } from "../../content/exercises";
import { callModel } from "@/lib/ai/client";
import { SELECTION_INSTRUCTIONS, selectionInput, selectionSchema } from "@/lib/ai/prompts";
import type { LibraryExercise } from "@/lib/coach/types";

// KAN-42: a session should be generated within about 10 seconds. This times the AI step
// with the whole library as candidates, which is the slowest case.
beforeAll(() => {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const match = line.match(/^(OPENAI_API_KEY|OPENAI_MODEL)=(.*)$/);
    if (match?.[1] && match[2]) process.env[match[1]] = match[2].trim();
  }
});

it("chooses a session within 10 seconds", async () => {
  const library: LibraryExercise[] = EXERCISES.map((exercise) => ({ ...exercise, version: 1 }));
  const times: number[] = [];
  for (let run = 0; run < 3; run += 1) {
    const started = Date.now();
    await callModel({
      kind: "test",
      instructions: SELECTION_INSTRUCTIONS,
      input: selectionInput("Time available: 20 minutes. Energy: ok. Soreness: mild. Pain: 1/10. My lower back is stiff.", library, 20),
      schema: selectionSchema,
      schemaName: "session_selection",
      maxOutputTokens: 2000,
    });
    times.push(Date.now() - started);
  }
  console.info(`selection times (ms): ${times.join(", ")}`);
  expect(Math.max(...times)).toBeLessThan(10_000);
});
