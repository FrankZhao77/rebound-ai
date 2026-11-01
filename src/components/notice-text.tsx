export function NoticeText({ reviewers }: { reviewers: string[] }) {
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      <p><strong>Rebound AI doesn&apos;t diagnose and doesn&apos;t replace a clinician.</strong> It helps you follow an exercise routine and your clinician&apos;s instructions.</p>
      <p>This is a <strong>test version</strong> built for a class project. It may make mistakes, so use your own judgment and stop if something feels wrong.</p>
      <p>
        Exercises are approved by {reviewers.length > 0 ? <strong>{reviewers.join(", ")}</strong> : "the project's assigned reviewer"}, the
        project&apos;s assigned reviewer{reviewers.length === 1 ? "" : "s"}. A reviewer may not be a licensed clinician.
      </p>
      <p>If you have an emergency, call 911 or your local emergency number.</p>
    </div>
  );
}
