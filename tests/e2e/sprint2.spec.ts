import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { EXERCISES } from "../../content/exercises";

// Sprint 2 journeys at phone width, with throwaway accounts and copies of the library.
// Everything created here is deleted afterward, including uploaded files.
const env: Record<string, string> = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match?.[1] && match[2]) env[match[1]] = match[2].trim();
}

const PREFIX = `e2e-${randomUUID().slice(0, 8)}-`;
const SHOTS = "test-results/screens";
let admin: SupabaseClient;
const createdEmails: string[] = [];

async function userIdFor(email: string): Promise<string | undefined> {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  return data.users.find((user) => user.email === email)?.id;
}

async function removeUploads(userId: string) {
  const { data } = await admin.storage.from("plan-uploads").list(userId);
  if (data?.length) await admin.storage.from("plan-uploads").remove(data.map((file) => `${userId}/${file.name}`));
}

test.beforeAll(async () => {
  admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const rows = EXERCISES.map((exercise) => ({ ...exercise, id: `${PREFIX}${exercise.id}`, content_hash: "e2e", status: "approved" }));
  const { error } = await admin.from("exercises").insert(rows);
  if (error) throw error;
});

test.afterAll(async () => {
  await admin.from("exercises").delete().like("id", `${PREFIX}%`);
  for (const email of createdEmails) {
    const id = await userIdFor(email);
    if (id) {
      await removeUploads(id);
      await admin.auth.admin.deleteUser(id);
    }
  }
});

async function accessible(page: Page, name: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const problems = results.violations.map((violation) => `${name}: ${violation.id} (${violation.nodes.length}) ${violation.nodes[0]?.target.join(" ")}`);
  expect(problems).toEqual([]);
}

async function fitsPhone(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

async function signUp(page: Page, track: RegExp) {
  const email = `e2e-${randomUUID()}@example.test`;
  createdEmails.push(email);
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(randomBytes(18).toString("base64url"));
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.waitForURL("**/welcome");
  await page.getByRole("button", { name: "I understand" }).click();
  await page.waitForURL("**/tracks");
  await page.getByLabel(track).check();
  await page.getByRole("button", { name: "Save goals" }).click();
  await page.waitForURL("**/intake");
  return email;
}

async function fillIntake(page: Page, options: { activity?: string; equipment?: string[] } = {}) {
  await page.getByLabel(options.activity ?? "Somewhat active").check();
  await page.getByLabel("Tell us a little more").fill("I walk most days.");
  await page.getByLabel("What's your main goal?").fill("Move with less stiffness.");
  for (const item of options.equipment ?? []) await page.getByLabel(item).check();
}

const quick = (page: Page, group: RegExp, option: string) =>
  page.getByRole("group", { name: group }).getByRole("button", { name: option, exact: true }).click();

test("prehab: drafts, quick check-in, follow-up, reason, swap, detailed logs, progress", async ({ page }) => {
  await signUp(page, /Prehab/);
  await accessible(page, "intake");

  // Save partway, come back, then finish (KAN-34).
  await page.getByLabel("What's your main goal?").fill("Hike again by spring.");
  await page.getByRole("button", { name: "Save and finish later" }).click();
  await expect(page.getByText("You can come back and finish")).toBeVisible();
  await page.goto("/intake");
  await expect(page.getByText("We loaded the answers you saved earlier")).toBeVisible();
  await expect(page.getByLabel("What's your main goal?")).toHaveValue("Hike again by spring.");
  await fillIntake(page, { activity: "Active most days", equipment: ["An exercise mat", "Resistance bands", "Dumbbells"] });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  await fitsPhone(page);
  await expect(page.getByTestId("level")).toContainText("Level 2 of 3");
  await accessible(page, "today");

  // Quick inputs alone: time and energy, so one follow-up asks about pain (KAN-37).
  await quick(page, /How much time/, "10 min");
  await quick(page, /Energy/, "Low");
  await page.getByRole("button", { name: "Get today's session" }).click();
  await expect(page.getByText("One quick question")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Do you have any pain right now?")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-followup.png`, fullPage: true });
  await quick(page, /Pain right now/, "1");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  await fitsPhone(page);

  // A reason written by code, gentle choices for low energy, within 10 minutes (KAN-38, KAN-14).
  await expect(page.getByText("Why this session:")).toBeVisible();
  await expect(page.getByText("energy is low")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-session.png`, fullPage: true });
  await accessible(page, "session");
  const items = page.getByTestId("session-item");
  const firstName = await items.first().getByRole("heading").textContent();

  // Swap the first exercise because it hurt a little (KAN-15).
  await items.first().getByText("Can't do this one? Swap it").click();
  await items.first().getByLabel("It hurt").check();
  await items.first().getByLabel("Pain from this exercise").selectOption("2");
  await items.first().getByRole("button", { name: /^(Swap|Skip it)$/ }).click();
  await expect(page.getByTestId("session-item-swapped").first()).toContainText(`${firstName}: swapped, pain 2/10`);

  // Modified, with effort and a note, then edited (KAN-39).
  const next = page.getByTestId("session-item").first();
  await next.getByLabel(/^Effort for/).selectOption("6");
  await next.getByText("Add a note").click();
  await next.getByLabel(/^Note for/).fill("Did the easier option.");
  await next.getByRole("button", { name: "Modified" }).click();
  await expect(next.getByText("Logged as modified, effort 6/10")).toBeVisible();
  await next.getByLabel(/^Effort for/).selectOption("4");
  await next.getByRole("button", { name: "Done" }).click();
  await expect(next.getByText("Logged as done, effort 4/10")).toBeVisible();

  // Leaving keeps progress (KAN-39).
  const sessionUrl = page.url();
  await page.goto("/history");
  await page.goto(sessionUrl);
  await expect(page.getByTestId("session-item").first().getByText("Logged as done, effort 4/10")).toBeVisible();

  // Progress and the clinician summary (KAN-26).
  await page.goto("/progress");
  await fitsPhone(page);
  await expect(page.getByRole("heading", { name: "Consistency" })).toBeVisible();
  await expect(page.getByText(/Your average logged pain over the last two weeks was/)).toBeVisible();
  await expect(page.getByText("It isn't a diagnosis")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-progress.png`, fullPage: true });
  await accessible(page, "progress");
  await page.getByRole("link", { name: "Get a summary for your clinician" }).click();
  await expect(page.getByRole("heading", { name: "Rebound AI activity summary" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeVisible();

  // Settings: reminders save, then turn off (KAN-27). Accessibility of settings too.
  await page.goto("/settings");
  await page.getByLabel("Send me reminders").check();
  await page.getByRole("button", { name: "Save reminders" }).click();
  await expect(page.getByText("Reminders saved.")).toBeVisible();
  await page.getByLabel("Send me reminders").uncheck();
  await page.getByRole("button", { name: "Save reminders" }).click();
  await expect(page.getByText("Reminders are off.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-settings.png`, fullPage: true });
  await accessible(page, "settings");
});

test("rehab: PDF and photo uploads, unreadable photo, plan history", async ({ page }) => {
  await signUp(page, /Rehab/);
  await fillIntake(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/plan");
  await accessible(page, "plan");

  // Fixtures made in the browser: a text PDF, a photo of instructions, and a blank photo.
  const helper = await page.context().newPage();
  await helper.setContent(`<div style="font: 22px Arial; padding: 40px; width: 700px">
    <h1>Physical therapy home program</h1><p>No overhead lifting for 8 weeks.</p>
    <p>Do wall slides, 2 sets of 10, 5 times a week.</p><p>Keep pain at or below 3 out of 10.</p></div>`);
  const pdf = await helper.pdf({ format: "Letter" });
  await helper.setViewportSize({ width: 800, height: 420 });
  const photo = await helper.screenshot({ type: "png" });
  await helper.setContent(`<div style="width: 800px; height: 420px; background: #777"></div>`);
  const blank = await helper.screenshot({ type: "png" });
  await helper.close();

  const upload = (name: string, mimeType: string, buffer: Buffer) => page.locator("input[type=file]").setInputFiles({ name, mimeType, buffer });

  // Unreadable photo: a clear message, no plan (KAN-36).
  await upload("blank.png", "image/png", blank);
  await expect(page.getByText("We couldn't read the text in that photo")).toBeVisible({ timeout: 90_000 });

  // PDF goes through the same extraction (KAN-35).
  await upload("program.pdf", "application/pdf", pdf);
  await page.waitForURL("**/plan/**", { timeout: 90_000 });
  await expect(page.getByText("No overhead lifting for 8 weeks.").first()).toBeVisible();
  await page.getByRole("button", { name: "Confirm this plan" }).click();
  await page.waitForURL("**/today");

  // A photo of the same handout replaces it, and the old plan stays in history (KAN-36, KAN-10).
  await page.goto("/plan");
  await upload("program.png", "image/png", photo);
  await page.waitForURL("**/plan/**", { timeout: 90_000 });
  await expect(page.locator("blockquote").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-photo-review.png`, fullPage: true });
  await page.getByRole("button", { name: "Confirm this plan" }).click();
  await page.waitForURL("**/today");
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "Earlier plans" })).toBeVisible();
  await expect(page.getByText("From a photo")).toBeVisible();
});

test("weight management: unsafe goal refused, calories off by default and blocked after an eating disorder history", async ({ page }) => {
  await signUp(page, /Weight management/);
  await fillIntake(page);
  await page.getByLabel("Now (lbs)", { exact: true }).fill("200");
  await page.getByLabel("Goal (lbs)", { exact: true }).fill("170");
  await page.getByLabel("Weeks", { exact: true }).fill("4");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/faster than is safe.*at least 15 weeks/)).toBeVisible();
  await page.getByLabel("Weeks", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");

  // Off by default; on, a food entry shows an estimated total with no target (KAN-19).
  await page.goto("/food");
  await expect(page.getByText("Calorie tracking is off")).toBeVisible();
  await page.goto("/settings");
  await page.getByLabel("Turn on calorie tracking").check();
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), page.getByRole("button", { name: "Save", exact: true }).click()]);
  await page.goto("/food");
  await page.getByLabel("What you ate").fill("Oatmeal");
  await page.getByLabel("Calories (estimate)").fill("300");
  await page.getByRole("button", { name: "Add food" }).click();
  await expect(page.getByText("About 300 calories (estimate)")).toBeVisible();
  await expect(page.getByText(/target|burn|earn/i)).toHaveCount(0);

  // Weight logging is optional and neutral (KAN-18).
  await page.goto("/progress");
  await page.getByLabel("Weight (lbs)").fill("199.5");
  await page.getByRole("button", { name: "Add weight" }).click();
  await expect(page.getByText(/Latest: 199.5 lbs/)).toBeVisible();

  // Reporting an eating disorder history turns calories off and shows a referral.
  await page.goto("/intake");
  await page.getByLabel("I have an eating disorder, now or in the past").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  await page.goto("/settings");
  await expect(page.getByText("Calorie tracking is turned off because you shared an eating disorder history")).toBeVisible();
  await page.goto("/food");
  await expect(page.getByLabel("What you ate")).toHaveCount(0);
});

test("account deletion removes records and uploaded documents", async ({ page }) => {
  const email = await signUp(page, /Rehab/);
  await fillIntake(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/plan");
  const helper = await page.context().newPage();
  await helper.setContent("<p style='font: 20px Arial'>No kneeling for 4 weeks. Heel slides 2 sets of 10 daily.</p>");
  const pdf = await helper.pdf();
  await helper.close();
  await page.locator("input[type=file]").setInputFiles({ name: "plan.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.waitForURL("**/plan/**", { timeout: 90_000 });

  const userId = (await userIdFor(email))!;
  const { data: before } = await admin.storage.from("plan-uploads").list(userId);
  expect(before?.length).toBe(1);

  await page.goto("/forgot");
  await expect(page.getByRole("heading", { name: "Reset your password" })).toHaveCount(0);
  await page.goto("/settings");
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete my account" }).click();
  await page.waitForURL("**/login?deleted=1");
  await expect(page.getByText("Your account and all of its data have been deleted")).toBeVisible();

  expect(await userIdFor(email)).toBeUndefined();
  const { data: after } = await admin.storage.from("plan-uploads").list(userId);
  expect(after ?? []).toEqual([]);
  const { count } = await admin.from("clinician_plans").select("id", { count: "exact", head: true }).eq("user_id", userId);
  expect(count).toBe(0);

  // Signed out, the reset page is reachable from login (KAN-33).
  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await accessible(page, "forgot");
});

test("reviewer: withdraw, edit a new version, dashboard", async ({ page }) => {
  const email = await signUp(page, /Prehab/);
  await fillIntake(page);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  const userId = (await userIdFor(email))!;
  await admin.from("reviewers").insert({ user_id: userId, display_name: "E2E Reviewer" });
  const entryId = `${PREFIX}zz-entry`;
  await admin.from("exercises").insert({ ...EXERCISES[0]!, id: entryId, name: `${PREFIX}zz entry`, content_hash: "e2e", status: "approved", reviewer_name: "Someone", reviewed_at: new Date().toISOString() });

  await page.goto("/review");
  const entry = page.getByTestId("review-entry").filter({ hasText: `${PREFIX}zz entry` });
  await entry.getByText("Edit this entry").click();
  await entry.getByLabel("Dose").fill("3 minutes at an easy pace");
  await entry.getByRole("button", { name: "Save as a new version" }).click();
  await expect(entry.getByText("Saved as a new version, approved by you.")).toBeVisible();
  await expect(entry.getByText("Version 2")).toBeVisible();

  await entry.getByRole("button", { name: "Withdraw" }).click();
  await expect(entry.getByText("Withdrawn. Users won't get this exercise.")).toBeVisible();
  const { data: row } = await admin.from("exercises").select("status, version, dose, edited_in_app").eq("id", entryId).single();
  expect(row).toMatchObject({ status: "withdrawn", version: 2, dose: "3 minutes at an easy pace", edited_in_app: true });

  await page.getByRole("link", { name: "Safety and cost dashboard" }).click();
  await expect(page.getByRole("heading", { name: "Safety flags" })).toBeVisible();
  await expect(page.getByText("AI spend per user")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s2-dashboard.png`, fullPage: true });
  await accessible(page, "dashboard");
  await admin.from("reviewers").delete().eq("user_id", userId);
});
