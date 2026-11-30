import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";

// Sprint 3 profile journeys at phone width, with throwaway accounts deleted afterward.
const env: Record<string, string> = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match?.[1] && match[2]) env[match[1]] = match[2].trim();
}

const SHOTS = "test-results/screens";
let admin: SupabaseClient;
const createdEmails: string[] = [];

test.beforeAll(() => {
  admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
});

test.afterAll(async () => {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) {
    if (user.email && createdEmails.includes(user.email)) await admin.auth.admin.deleteUser(user.id);
  }
});

async function accessible(page: Page, name: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((violation) => `${name}: ${violation.id} ${violation.nodes[0]?.target.join(" ")}`)).toEqual([]);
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
  await page.getByLabel("Tell us a little more").fill("I walk most days.");
  await page.getByLabel("What's your main goal?").fill("Move with less stiffness.");
}

const clearanceAlert = (page: Page) => page.getByRole("status").filter({ hasText: "Get clinician clearance first" });

test("profile: history, conditions synced with intake, medications and the clinician summary", async ({ page }) => {
  await signUp(page, /Weight management/);
  await page.getByLabel("Fainting or dizzy spells").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/intake?clearance=1");

  // The menu says Profile, and the old History address still works (KAN-44).
  await page.goto("/history");
  await page.waitForURL("**/profile?tab=history");
  await expect(page.getByRole("link", { name: "Profile" })).toBeVisible();
  await expect(page.getByText("No check-ins yet.")).toBeVisible();

  // A check-in shows its outcome, with the written text folded away (KAN-45).
  await page.goto("/today");
  await page.getByLabel("Anything else?").fill("I fainted this morning");
  await page.getByRole("button", { name: "Get today's session" }).click();
  await expect(page.getByText("Please get medical help now")).toBeVisible();
  await page.goto("/profile?tab=history");
  const entry = page.getByTestId("checkin-entry").first();
  await expect(entry.getByText("Urgent care advice, no workout")).toBeVisible();
  await expect(entry.getByText("I fainted this morning")).toBeHidden();
  await entry.getByText("Show what you wrote").click();
  await expect(entry.getByText("I fainted this morning")).toBeVisible();
  await fitsPhone(page);
  await accessible(page, "history tab");

  // Conditions come from intake, and clearance can be confirmed here (KAN-46).
  await page.getByRole("link", { name: "Conditions" }).click();
  await page.waitForURL("**/profile?tab=conditions");
  await expect(page.getByRole("link", { name: "Conditions" })).toHaveAttribute("aria-current", "page");
  const fainting = page.getByTestId("condition").filter({ hasText: "Fainting or dizzy spells" });
  await expect(fainting.getByText("sessions need a clinician's clearance")).toBeVisible();
  await expect(clearanceAlert(page)).toBeVisible();
  await page.getByLabel("A clinician has cleared me to exercise").check();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(clearanceAlert(page)).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/s3-conditions.png`, fullPage: true });
  await accessible(page, "conditions tab");

  // Marking it past updates the intake form too.
  await fainting.getByRole("button", { name: "Mark as past" }).click();
  await expect(page.getByRole("region", { name: "Past" }).getByText("Fainting or dizzy spells")).toBeVisible();
  await page.goto("/intake");
  await expect(page.getByLabel("Fainting or dizzy spells")).not.toBeChecked();

  // A new condition that sounds concerning needs clearance again.
  await page.goto("/profile?tab=conditions");
  await page.getByLabel("Name").last().fill("Knee surgery");
  await page.getByLabel("Since (optional)").last().fill("2026-11-01");
  await page.getByRole("button", { name: "Add condition" }).click();
  await expect(page.getByTestId("condition").filter({ hasText: "Knee surgery" })).toBeVisible();
  await expect(clearanceAlert(page)).toBeVisible();

  // An eating disorder history says what it affects and turns calories off.
  await page.getByRole("combobox", { name: "Condition" }).selectOption("eating_disorder");
  await page.getByRole("button", { name: "Add condition" }).click();
  await expect(page.getByTestId("condition").filter({ hasText: "An eating disorder" }).getByText("Keeps calorie tracking turned off.")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByText("Calorie tracking is turned off because you shared an eating disorder history")).toBeVisible();

  // Medications: a record only, shared in the summary only when chosen (KAN-47).
  await page.goto("/profile?tab=prescriptions");
  await expect(page.getByText("You don't have a confirmed clinician plan.")).toBeVisible();
  await expect(page.getByText("The app never uses this list")).toBeVisible();
  await page.getByLabel("Medication", { exact: true }).fill("Lisinopril");
  await page.getByLabel("Dose (optional)").fill("10 mg");
  await page.getByLabel("How often (optional)").fill("Once a day");
  await page.getByRole("button", { name: "Add medication" }).click();
  await expect(page.getByTestId("medication").filter({ hasText: "Lisinopril" })).toContainText("10 mg, Once a day");
  await page.screenshot({ path: `${SHOTS}/s3-prescriptions.png`, fullPage: true });
  await accessible(page, "prescriptions tab");

  await page.goto("/progress/summary");
  await expect(page.getByText("Lisinopril")).toHaveCount(0);
  await page.goto("/profile?tab=prescriptions");
  await page.getByLabel("Include my medications in the summary for my clinician").check();
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), page.getByRole("button", { name: "Save", exact: true }).last().click()]);
  await page.goto("/progress/summary");
  await expect(page.getByText("Lisinopril, 10 mg, Once a day")).toBeVisible();
});

test("profile: prescribed exercises from the confirmed plan (KAN-48)", async ({ page }) => {
  await signUp(page, /Rehab/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/plan");
  await page.getByLabel("Your clinician's instructions").fill("No kneeling for 6 weeks. Do heel slides, 2 sets of 10, 3 times a week.");
  await page.getByRole("button", { name: "Read instructions" }).click();
  await page.waitForURL("**/plan/**", { timeout: 90_000 });
  await page.getByRole("button", { name: "Confirm this plan" }).click();
  await page.waitForURL("**/today");

  await page.goto("/profile?tab=prescriptions");
  const exercise = page.getByTestId("prescribed").first();
  await expect(exercise).toContainText(/heel slides/i);
  await expect(exercise).toContainText("0 of 3 times in the past 7 days");
  await expect(exercise.locator("blockquote")).toBeVisible();
  await expect(page.getByRole("link", { name: "Update your plan or see earlier plans" })).toBeVisible();
  await fitsPhone(page);
});
