"use client";

import { buttonClass } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">Your saved history is safe. Please try again.</p>
      <button type="button" onClick={reset} className={`${buttonClass.primary} mt-4`}>Try again</button>
    </div>
  );
}
