import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { EXERCISES } from "../../content/exercises";

// Sprint 3 profile journeys at phone width, with throwaway accounts deleted afterward.
const env: Record<string, string> = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const match = line.match(/^([A-Z_]+)=(.*)$/);
  if (match?.[1] && match[2]) env[match[1]] = match[2].trim();
}

const SHOTS = "test-results/screens";
const PREFIX = `e2e-${randomUUID().slice(0, 8)}-`;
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

test("session: the finish button ends the session and opens the Progress tab", async ({ page }) => {
  await signUp(page, /Prehab/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  await page.getByLabel("Anything else?").fill("15 minutes, no pain, feeling good");
  await page.getByRole("button", { name: "Get today's session" }).click();
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  const sessionUrl = page.url();

  await page.getByTestId("session-item").first().getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("session-item").first().getByText("Logged as done")).toBeVisible();
  await page.getByRole("button", { name: "Finish today's session" }).click();
  await page.waitForURL("**/profile?tab=progress");
  await expect(page.getByRole("link", { name: "Progress" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Consistency" })).toBeVisible();
  await expect(page.getByText(/1 of your \d planned days so far/)).toBeVisible();

  // The calendar fills today's box, labeled for screen readers, with Sunday first.
  const calendar = page.getByTestId("attendance-calendar");
  await expect(calendar.getByRole("columnheader").nth(1)).toHaveText("Sun");
  await expect(calendar.locator('[data-active="true"]')).toHaveCount(1);
  await expect(calendar.getByRole("img", { name: /, today: session done$/ })).toBeVisible();
  await page.getByTestId("attendance-calendar").screenshot({ path: `${SHOTS}/s3-calendar.png` });
  await fitsPhone(page);
  await accessible(page, "progress tab");

  // The session is complete, so Today no longer offers to go back to it.
  await page.goto(sessionUrl);
  await expect(page.getByText("Session complete")).toBeVisible();
  await expect(page.getByRole("button", { name: "Finish today's session" })).toHaveCount(0);
  await page.goto("/today");
  await expect(page.getByRole("link", { name: "Go back to your current session" })).toHaveCount(0);

  // Profile opens on Progress, and the old address still works.
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: "Progress" })).toHaveAttribute("aria-current", "page");
  await page.goto("/progress");
  await page.waitForURL("**/profile?tab=progress");
});

test("today: counts sessions against a plan of 3 times daily (KAN-49)", async ({ page }) => {
  await signUp(page, /Rehab/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/plan");
  await page.getByLabel("Your clinician's instructions").fill("Finger flexion and extension: 10 repetitions, 3 times daily.");
  await page.getByRole("button", { name: "Read instructions" }).click();
  await page.waitForURL("**/plan/**", { timeout: 90_000 });
  await page.getByRole("button", { name: "Confirm this plan" }).click();
  await page.waitForURL("**/today");

  const counter = page.getByTestId("session-counter");
  await expect(counter).toContainText("Session 1 of 3 today");
  await expect(counter).toContainText("You haven't done a session yet today.");
  await page.screenshot({ path: `${SHOTS}/s3-counter.png` });

  await page.getByLabel("Anything else?").fill("10 minutes, no pain");
  await page.getByRole("button", { name: "Get today's session" }).click();
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  await expect(page.getByText("3 times a day")).toBeVisible();
  const prescribed = page.getByTestId("session-item").filter({ hasText: "From your clinician" }).first();
  await prescribed.getByRole("button", { name: "Done" }).click();
  await expect(prescribed.getByText("Logged as done")).toBeVisible();

  await page.goto("/today");
  await expect(counter).toContainText("Session 2 of 3 today");
  await expect(counter).toContainText("You've done 1 so far.");
  await page.goto("/profile?tab=prescriptions");
  await expect(page.getByTestId("prescribed").first()).toContainText("Today: 1 of 3 times");
});

test("control: schedule, favorites and hidden exercises (KAN-50, KAN-51)", async ({ page }) => {
  await signUp(page, /Prehab/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  await expect(page.getByTestId("session-counter")).toContainText(/Today's session|Rest day/);

  // Two sessions a day, every day.
  await page.goto("/settings");
  await page.getByLabel("Sessions per day").selectOption("2");
  for (const day of ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]) await page.getByLabel(day, { exact: true }).first().check();
  await page.getByRole("button", { name: "Save schedule" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await accessible(page, "settings with schedule");
  await page.goto("/today");
  await expect(page.getByTestId("session-counter")).toContainText("Session 1 of 2 today");

  // Hide everything except two, and favorite one.
  await page.goto("/exercises");
  await fitsPhone(page);
  await accessible(page, "exercises page");
  const entries = page.getByTestId("exercise-entry");
  await expect(entries.first()).toBeVisible();
  await entries.filter({ hasText: "Seated trunk rotation" }).first().getByRole("button", { name: /^Favorite/ }).click();
  await expect(entries.filter({ hasText: "Seated trunk rotation" }).first().getByText("A favorite.")).toBeVisible();
  // The tests copy the library, so an exercise can be listed twice. Hide every copy.
  const hideButtons = page.getByRole("button", { name: /^Hide Cat-cow/ });
  while ((await hideButtons.count()) > 0) {
    const before = await hideButtons.count();
    await hideButtons.first().click();
    await expect(hideButtons).toHaveCount(before - 1);
  }
  await expect(page.getByRole("heading", { name: /^Hidden/ })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/s3-exercises.png`, fullPage: true });

  // The favorite shows up and the hidden one doesn't.
  await page.goto("/today");
  await page.getByLabel("Anything else?").fill("20 minutes, no pain, stiff back");
  await page.getByRole("button", { name: "Get today's session" }).click();
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Cat-cow" })).toHaveCount(0);
  const prefs = page.getByTestId("exercise-prefs");
  await expect(prefs.first()).toBeVisible();

  // Unhide from the list.
  await page.goto("/exercises");
  const unhideButtons = page.getByRole("button", { name: /^Unhide Cat-cow/ });
  while ((await unhideButtons.count()) > 0) {
    const before = await unhideButtons.count();
    await unhideButtons.first().click();
    await expect(unhideButtons).toHaveCount(before - 1);
  }
  await expect(page.getByRole("heading", { name: /^Hidden/ })).toHaveCount(0);
});

test("routines: build, reorder and run my own routine (KAN-52)", async ({ page }) => {
  await signUp(page, /Prehab/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  await page.getByRole("link", { name: "Build your own routine" }).click();
  await page.waitForURL("**/routines");
  await accessible(page, "routines page");

  await page.getByLabel("Routine name").fill("Morning stretch");
  await page.getByLabel(/^Seated trunk rotation/).first().check();
  await page.getByLabel(/^March in place/).first().check();
  await page.getByRole("button", { name: "Save routine" }).click();
  await expect(page.getByText('Saved "Morning stretch".')).toBeVisible();
  const routine = page.getByTestId("routine").filter({ hasText: "Morning stretch" });
  const order = async () => (await routine.locator("li").allTextContents()).map((text) => text.replace(/^\d+\.\s*/, "").split(" (")[0]);
  const firstBefore = (await order())[0];
  await routine.getByRole("button", { name: /^Move .* down$/ }).first().click();
  await expect.poll(async () => (await order())[1]).toBe(firstBefore);
  await fitsPhone(page);

  // Run it from Today, with a quick answer that's still screened first.
  await page.goto("/today");
  await page.getByRole("group", { name: /Pain right now/ }).getByRole("button", { name: "0", exact: true }).click();
  await page.getByRole("button", { name: "Morning stretch" }).click();
  await page.waitForURL("**/session/**", { timeout: 60_000 });
  await expect(page.getByText('Your routine "Morning stretch"')).toBeVisible();
  const names = await page.getByTestId("session-item").getByRole("heading").allTextContents();
  expect(names).toEqual((await (async () => { await page.goto("/routines"); return order(); })()));
});

test("about me: personal details, shared in the summary only when chosen (KAN-53)", async ({ page }) => {
  await signUp(page, /Prehab/);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForURL("**/today");
  await page.goto("/profile?tab=about");
  await expect(page.getByRole("link", { name: "About me" })).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Full name").fill("Test Patient");
  await page.getByLabel("Date of birth").fill("1990-05-20");
  await page.getByRole("textbox", { name: /^Allergies/ }).fill("Penicillin");
  await page.getByLabel("Clinician's name").fill("Dr. Rivera");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await fitsPhone(page);
  await accessible(page, "about me tab");
  await page.screenshot({ path: `${SHOTS}/s3-about.png`, fullPage: true });

  await page.goto("/progress/summary");
  await expect(page.getByText("Penicillin")).toHaveCount(0);
  await page.goto("/profile?tab=about");
  await expect(page.getByLabel("Full name")).toHaveValue("Test Patient");
  await page.getByLabel("Include these details in the summary for my clinician").check();
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  await page.goto("/progress/summary");
  await expect(page.getByRole("heading", { name: "Patient details" })).toBeVisible();
  await expect(page.getByText("Penicillin")).toBeVisible();
  await expect(page.getByText("Dr. Rivera")).toBeVisible();
});
