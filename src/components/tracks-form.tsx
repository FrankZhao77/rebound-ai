"use client";

import { useActionState } from "react";
import { saveTracks } from "@/app/actions/onboarding";
import { SubmitButton } from "./submit-button";
import { Alert } from "./ui";

const TRACKS = [
  { id: "rehab", name: "Rehab", detail: "Follow your clinician's plan after an injury or surgery. You'll add their instructions next." },
  { id: "prehab", name: "Prehab", detail: "Build strength and mobility to help you stay active." },
  { id: "weight", name: "Weight management", detail: "Build a steady movement habit." },
];

export function TracksForm({ selected }: { selected: string[] }) {
  const [state, action] = useActionState(saveTracks, null);
  return (
    <form action={action} className="space-y-3">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      {TRACKS.map((track) => (
        <label key={track.id} className="flex gap-3 rounded-xl border border-line bg-white p-4">
          <input type="checkbox" name="tracks" value={track.id} defaultChecked={selected.includes(track.id)} className="mt-0.5 size-5 shrink-0 accent-brand" />
          <span>
            <span className="block font-semibold">{track.name}</span>
            <span className="block text-sm text-muted">{track.detail}</span>
          </span>
        </label>
      ))}
      <SubmitButton className="w-full">Save goals</SubmitButton>
      <p className="text-xs text-muted">You can change this later. Your history stays when you do.</p>
    </form>
  );
}
