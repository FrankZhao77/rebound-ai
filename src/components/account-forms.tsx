"use client";

import { useActionState, useEffect, useState } from "react";
import { deleteAccount, requestReset, saveReminders, savePushSubscription, setNewPassword } from "@/app/actions/account";
import { SubmitButton } from "./submit-button";
import { Alert, buttonClass, CheckOption, Field, inputClass } from "./ui";

export function ForgotForm() {
  const [state, action] = useActionState(requestReset, null);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <Field label="Email">
        <input name="email" type="email" required autoComplete="email" className={inputClass} />
      </Field>
      <SubmitButton className="w-full" pendingLabel="Sending…">Send reset link</SubmitButton>
    </form>
  );
}

export function ResetForm() {
  const [state, action] = useActionState(setNewPassword, null);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Field label="New password" hint="At least 8 characters">
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
      </Field>
      <Field label="Type it again">
        <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
      </Field>
      <SubmitButton className="w-full" pendingLabel="Saving…">Save new password</SubmitButton>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action] = useActionState(deleteAccount, null);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <p className="text-sm">This permanently deletes your account, check-ins, sessions, logs, plans and uploaded documents. It can&apos;t be undone.</p>
      <Field label="Type DELETE to confirm">
        <input name="confirm" autoComplete="off" required className={inputClass} />
      </Field>
      <button type="submit" className={`${buttonClass.secondary} w-full border-danger text-danger`}>Delete my account</button>
    </form>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export type ReminderValues = { enabled: boolean; days: number[]; time_of_day: string; timezone: string; push: boolean; email: boolean };

export function RemindersForm({ values, vapidKey, pushDevices }: { values: ReminderValues | null; vapidKey: string | null; pushDevices: number }) {
  const [state, action] = useActionState(saveReminders, null);
  const [timezone, setTimezone] = useState(values?.timezone ?? "America/Chicago");
  const [pushStatus, setPushStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!values) setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, [values]);

  async function enablePush() {
    if (!vapidKey || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatus("This browser doesn't support notifications. On an iPhone, add the app to your home screen first.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return setPushStatus("Notifications are blocked. You can allow them in your browser settings.");
    try {
      await navigator.serviceWorker.register("/sw.js");
      // A fresh worker is still installing, and subscribing before it's active fails.
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(vapidKey) }));
      const result = await savePushSubscription(subscription.toJSON());
      setPushStatus(result.ok ? "This device will get reminders." : "We couldn't turn on notifications. Please try again.");
    } catch (error) {
      // The browser's own reason helps tell a blocked push service from a bad key.
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
      setPushStatus(`We couldn't turn on notifications on this device (${reason}). Please try again.`);
    }
  }

  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {state?.message && <Alert tone="info">{state.message}</Alert>}
      <input type="hidden" name="timezone" value={timezone} />
      <CheckOption name="enabled" label="Send me reminders" defaultChecked={values?.enabled} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Days</legend>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((day, index) => (
            <label key={day} className="flex min-h-11 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 text-sm">
              <input type="checkbox" name="days" value={index} defaultChecked={(values?.days ?? [1, 2, 3, 4, 5]).includes(index)} className="size-4 accent-brand" />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Time" hint={`In your time zone (${timezone})`}>
        <input name="time_of_day" type="time" required defaultValue={values?.time_of_day ?? "18:00"} className={`${inputClass} max-w-40`} />
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">How</legend>
        <CheckOption name="push" label="Phone notification" defaultChecked={values?.push ?? true} />
        <CheckOption name="email" label="Email" defaultChecked={values?.email ?? false} />
      </fieldset>
      <p className="text-xs text-muted">Reminders just say it&apos;s time for your check-in. They never mention your health.</p>
      <SubmitButton className="w-full">Save reminders</SubmitButton>
      <div className="space-y-1">
        <button type="button" onClick={() => void enablePush()} className={`${buttonClass.secondary} w-full`}>Turn on notifications on this device</button>
        <p className="text-xs text-muted" role="status">{pushStatus ?? (pushDevices > 0 ? `Notifications are on for ${pushDevices} device${pushDevices === 1 ? "" : "s"}.` : "No devices have notifications turned on yet.")}</p>
      </div>
    </form>
  );
}
