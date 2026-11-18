import { timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";
import * as webpush from "web-push";
import { logError, logEvent } from "@/lib/log";
import { isDue, REMINDER_BODY, REMINDER_TITLE } from "@/lib/reminders";
import { createAdminClient } from "@/lib/supabase/admin";

// Called every 15 minutes by the database scheduler with a shared secret.
function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret || header.length !== secret.length + 7) return false;
  return timingSafeEqual(Buffer.from(header), Buffer.from(`Bearer ${secret}`));
}

export async function POST(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });

  const admin = createAdminClient();
  const { data: prefs, error } = await admin.from("reminder_prefs").select("*").eq("enabled", true);
  if (error) {
    logError("reminders.load_failed", error);
    return Response.json({ ok: false }, { status: 500 });
  }

  const pushReady = Boolean(process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  if (pushReady) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@example.com", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const mailer = process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } })
    : null;
  const appUrl = new URL(request.url).origin;

  const now = new Date();
  let sent = 0;
  for (const pref of prefs ?? []) {
    const { due, localDate } = isDue(pref, now);
    if (!due) continue;
    // Marked first, so a slow send can't cause a second reminder on the next run.
    await admin.from("reminder_prefs").update({ last_sent_on: localDate }).eq("user_id", pref.user_id);

    if (pref.push && pushReady) {
      const { data: subscriptions } = await admin.from("push_subscriptions").select("*").eq("user_id", pref.user_id);
      for (const subscription of subscriptions ?? []) {
        try {
          await webpush.sendNotification(
            { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
            JSON.stringify({ title: REMINDER_TITLE, body: REMINDER_BODY, url: "/today" }),
          );
          sent += 1;
        } catch (failure) {
          const status = (failure as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", subscription.id);
          else logError("reminders.push_failed", failure);
        }
      }
    }

    if (pref.email && mailer) {
      const { data: user } = await admin.auth.admin.getUserById(pref.user_id);
      if (user.user?.email) {
        try {
          await mailer.sendMail({
            from: `Rebound AI <${process.env.GMAIL_USER}>`,
            to: user.user.email,
            subject: "Time for your Rebound check-in",
            text: `${REMINDER_BODY}\n\n${appUrl}/today\n\nYou can change or turn off reminders in Settings.`,
          });
          sent += 1;
        } catch (failure) {
          logError("reminders.email_failed", failure);
        }
      }
    }
  }
  logEvent("reminders.run", { sent });
  return Response.json({ ok: true, sent });
}
