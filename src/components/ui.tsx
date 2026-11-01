import type { ComponentProps } from "react";

export const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

const BUTTON_BASE =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export const buttonClass = {
  primary: `${BUTTON_BASE} bg-brand text-white hover:bg-brand-dark`,
  secondary: `${BUTTON_BASE} border border-line bg-white text-ink hover:bg-page`,
};

export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`rounded-xl border border-line bg-white p-4 ${className}`} {...props} />;
}

const ALERT_TONES = {
  danger: "border-danger/30 bg-danger-soft text-danger",
  caution: "border-caution/30 bg-caution-soft text-caution",
  info: "border-brand/20 bg-brand-soft text-brand-dark",
};

export function Alert({
  tone,
  title,
  children,
}: {
  tone: keyof typeof ALERT_TONES;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`rounded-xl border p-4 text-sm ${ALERT_TONES[tone]}`}>
      {title && <p className="mb-1 text-base font-semibold">{title}</p>}
      <div className="space-y-2">{children}</div>
    </div>
  );
}

export function PageTitle({ title, intro }: { title: string; intro?: string }) {
  return (
    <header className="mb-5">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
    </header>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      <span className="mt-1.5 block">{children}</span>
    </label>
  );
}

export function CheckOption({
  name,
  value,
  label,
  defaultChecked,
}: {
  name: string;
  value?: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3 rounded-lg border border-line bg-white px-3 py-2 text-sm">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-5 shrink-0 accent-brand" />
      <span>{label}</span>
    </label>
  );
}
