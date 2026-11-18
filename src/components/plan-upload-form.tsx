"use client";

import { startTransition, useActionState, useState } from "react";
import { extractUpload } from "@/app/actions/plan";
import { createClient } from "@/lib/supabase/browser";
import { Alert, buttonClass } from "./ui";

const ACCEPTED = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string>;
const MAX_BYTES = 10 * 1024 * 1024;

// Uploads go from the phone straight to the user's private folder, then the server reads them.
export function PlanUploadForm({ userId }: { userId: string }) {
  const [state, action, pending] = useActionState(extractUpload, null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  async function upload(file: File) {
    setUploadError(null);
    const extension = ACCEPTED[file.type];
    if (!extension) return setUploadError("Upload a PDF, or a photo as JPEG, PNG or WebP.");
    if (file.size > MAX_BYTES) return setUploadError("That file is over 10 MB. Try a smaller photo or PDF.");
    setUploading(true);
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await createClient().storage.from("plan-uploads").upload(path, file, { contentType: file.type });
    setUploading(false);
    if (error) return setUploadError("We couldn't upload that file. Please try again.");
    const formData = new FormData();
    formData.set("path", path);
    startTransition(() => action(formData));
  }

  const busy = uploading || pending;
  return (
    <div className="space-y-3">
      {(uploadError || state?.error) && <Alert tone="danger">{uploadError ?? state?.error}</Alert>}
      <label className={`${buttonClass.secondary} w-full cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {uploading ? "Uploading…" : pending ? "Reading your instructions…" : "Upload a PDF or photo"}
        <input
          type="file"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </label>
      {busy && <p role="status" className="text-sm text-muted">This can take a few seconds.</p>}
      <p className="text-xs text-muted">Photos should show one page, flat and well lit. Scanned PDFs need to be uploaded as photos.</p>
    </div>
  );
}
