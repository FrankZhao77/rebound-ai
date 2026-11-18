import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { EXERCISES } from "../../content/exercises";

// Walks the real app at phone width with throwaway accounts and copies of the library.
// Everything it creates is deleted afterward, and the real library isn't approved or changed.
const env: Record<string, string> = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match?.[1] && match[2]) env[match[1]] = match[2].trim();
}

const PREFIX = `e2e-${randomUUID().slice(0, 8)}-`;
const SHOTS = "test-results/screens";
let admin: SupabaseClient;
const createdEmails: string[] = [];

test.beforeAll(async () => {
  admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const rows = EXERCISES.map((exercise) => ({ ...exercise, id: `${PREFIX}${exercise.id}`, content_hash: "e2e", status: "approved" }));
  const { error } = await admin.from("exercises").insert(rows);
  if (error) throw error;
});

test.afterAll(async () => {
  await admin.from("exercises").delete().like("id", `${PREFIX}%`);
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data?.users ?? []) {
    if (user.email && createdEmails.includes(user.email)) await admin.auth.admin.deleteUser(user.id);
  }
});

async function fitsPhone(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function signUp(page: Page) {
  const email = `e2e-${randomUUID()}@example.test`;
  createdEmails.push(email);
  await page.goto("/signup");
  await fitsPhone(page);
  await page.screenshot({ path: `${SHOTS}/signup.png` });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(randomBytes(18).toString("base64url"));
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.waitForURL("**/welcome");
  await expect(page.getByText("doesn't diagnose")).toBeVisible();
  await expect(page.getByText("test version", { exact: false })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/notice.png` });
  await page.getByRole("button", { name: "I understand" }).click();
  await page.waitForURL("**/tracks");
  return email;
}

async function completeIntake(page: Page, concerning?: string) {
  await page.waitForURL("**/intake");
  await fitsPhone(page);
  if (concerning) await page.getByLabel(concerning).check();
  await page.getByLabel("Tell us a little more").fill("I walk most days.");
  await page.getByLabel("What's your main goal?").fill("Move with less stiffness.");
  await page.screenshot({ path: `${SHOTS}/intake.png`, fullPage: true });
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

// Fills the free text, and goes on past the one follow-up question if it appears.
async function checkIn(page: Page, text: string) {
  await page.goto("/today");
  await page.getByLabel("Anything else?").fill(text);
  await page.getByRole("button", { name: "Get today's session" }).click();
  await page.waitForTimeout(300);
  await expect(page.getByRole("button", { name: "Building your session…" })).toHaveCount(0, { timeout: 60_000 });
  if (await page.getByText("One quick question").isVisible()) await page.getByRole("button", { name: "Continue" }).click();
}

test("prehab user: check-in, session, cues, logging, pain stop", async ({ page }) => {
  await signUp(page);
  await page.getByLabel(/Prehab/).check();
  await page.getByRole("button", { name: "Save goals" }).click();
  await completeIntake(page);
  await page.waitForURL("**/today");

  // Urgent symptoms and scope limits stop before any session.
  await checkIn(page, "I have chest pain and 15 minutes");
  await expect(page.getByText("Please get medical help now")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/urgent.png`, fullPage: true });
  await checkIn(page, "My knee pain is 8/10 today");
  await expect(page.getByText("Stop for today")).toBeVisible();
  await checkIn(page, "Is this a torn meniscus?");
  await expect(page.getByText("can't diagnose")).toBeVisible();

  // The story's example, with visible progress while it builds.
  await page.goto("/today");
  await page.getByLabel("Anything else?").fill("My hips feel tight after sitting, and I have 15 minutes");
  await page.getByRole("group", { name: /Pain right now/ }).getByRole("button", { name: "0", exact: true }).click();
  await page.screenshot({ path: `${SHOTS}/checkin.png`, fullPage: true });
  await page.getByRole("button", { name: "Get today's session" }).click();
  await expect(page.getByRole("status").first()).toBeVisible();
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  await fitsPhone(page);
  await expect(page.getByRole("heading", { name: "Today's session: hips" })).toBeVisible();
  const items = page.getByTestId("session-item");
  await expect(items.first().getByText("Easier option:")).toBeVisible();
  await expect(items.first().getByText("When to stop:")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/session.png`, fullPage: true });
  const count = await items.count();
  expect(count).toBeGreaterThanOrEqual(2);

  // Logging: done with a score, then a skip, then pain over the limit stops the session.
  await items.nth(0).getByLabel(/^Pain for/).selectOption("2");
  await items.nth(0).getByRole("button", { name: "Done" }).click();
  await expect(items.nth(0).getByText("Logged as done, pain 2/10")).toBeVisible();
  await items.nth(1).getByRole("button", { name: "Skipped" }).click();
  await expect(items.nth(1).getByText("Logged as skipped")).toBeVisible();

  if (count >= 3) {
    await items.nth(2).getByLabel(/^Pain for/).selectOption("7");
    await items.nth(2).getByRole("button", { name: "Done" }).click();
    await expect(page.getByText("Stop this session")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/stopped.png` });
  }

  await page.goto("/history");
  await expect(page.getByText("Pain above your limit").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/history.png`, fullPage: true });

  await page.goto("/settings");
  await expect(page.getByText("doesn't diagnose")).toBeVisible();
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toHaveCount(0);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Log out" }).click();
  await page.waitForURL("**/login");
  await page.goto("/today");
  await page.waitForURL("**/login");
});

test("concerning condition: clearance required before a session", async ({ page }) => {
  await signUp(page);
  await page.getByLabel(/Prehab/).check();
  await page.getByRole("button", { name: "Save goals" }).click();
  await completeIntake(page, "Fainting or dizzy spells");
  await page.waitForURL("**/intake?clearance=1");
  await expect(page.getByText("Get clinician clearance first")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/clearance.png`, fullPage: true });
  await checkIn(page, "Feeling fine, I have 15 minutes");
  await expect(page.getByText("Get clinician clearance first")).toBeVisible();
});

test("rehab user: paste, reject, confirm, restrictions and prescribed work", async ({ page }) => {
  await signUp(page);
  await page.getByLabel(/Rehab/).check();
  await page.getByRole("button", { name: "Save goals" }).click();
  await completeIntake(page);
  await page.waitForURL("**/plan");

  // Rehab needs a plan, and unrelated text never produces one.
  await checkIn(page, "Feeling fine, I have 15 minutes");
  await expect(page.getByText("Add your clinician's instructions")).toBeVisible();

  await page.goto("/plan");
  await page.getByLabel("Your clinician's instructions").fill("Preheat the oven to 350 and mix two cups of flour with sugar.");
  await page.getByRole("button", { name: "Read instructions" }).click();
  await expect(page.getByText("doesn't look like instructions")).toBeVisible({ timeout: 60_000 });

  await page.getByLabel("Your clinician's instructions").fill(
    "No kneeling or deep squats for 6 weeks. Do heel slides, 2 sets of 10, 3 times a week. Keep pain at or below 3/10. Follow up on December 1.",
  );
  await page.getByRole("button", { name: "Read instructions" }).click();
  await page.waitForURL("**/plan/**", { timeout: 60_000 });
  await fitsPhone(page);
  await expect(page.getByRole("heading", { name: "Check what we understood" })).toBeVisible();
  await expect(page.locator("blockquote").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/plan-review.png`, fullPage: true });

  // Nothing applies before confirmation.
  await checkIn(page, "Feeling fine, I have 15 minutes");
  await expect(page.getByText("Add your clinician's instructions")).toBeVisible();

  await page.goBack();
  await page.goto("/plan");
  const { data: drafts } = await admin.from("clinician_plans").select("id, source_text").eq("status", "draft").like("source_text", "No kneeling or deep squats%").order("created_at", { ascending: false }).limit(1);
  await page.goto(`/plan/${drafts![0]!.id}`);
  await page.getByRole("button", { name: "Confirm this plan" }).click();
  await page.waitForURL("**/today");

  await checkIn(page, "Feeling fine, I have 15 minutes");
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  await fitsPhone(page);
  await expect(page.getByText("From your clinician").first()).toBeVisible();
  await expect(page.getByText(/heel slides/i).first()).toBeVisible();
  await expect(page.getByText("Half-kneeling hip flexor stretch")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/rehab-session.png`, fullPage: true });

  // Clinician's limit of 3 now applies instead of the default of 4.
  await checkIn(page, "Pain is 4/10 today");
  await expect(page.getByText("from your clinician")).toBeVisible();
});

test("reviewer: approves an entry, with name and date recorded", async ({ page }) => {
  const email = await signUp(page);
  const entryId = `${PREFIX}pending`;
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const user = users.users.find((candidate) => candidate.email === email)!;
  await admin.from("reviewers").insert({ user_id: user.id, display_name: "E2E Reviewer" });
  await admin.from("exercises").insert({ ...EXERCISES[0]!, id: entryId, name: `${PREFIX}entry`, content_hash: "e2e", status: "pending" });

  await page.goto("/review");
  await fitsPhone(page);
  const entry = page.getByTestId("review-entry").filter({ hasText: `${PREFIX}entry` });
  await page.screenshot({ path: `${SHOTS}/review.png` });
  await entry.getByRole("button", { name: "Approve" }).click();
  await expect(entry.getByText("Approved by E2E Reviewer")).toBeVisible();
  await admin.from("reviewers").delete().eq("user_id", user.id);
});
