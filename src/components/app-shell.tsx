import Link from "next/link";

export function AppShell({ children, reviewer = false }: { children: React.ReactNode; reviewer?: boolean }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col">
      <nav className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-white px-4 py-2">
        <Link href="/" className="text-sm font-bold text-brand-dark">Rebound AI</Link>
        <div className="flex items-center gap-3 text-sm text-muted">
          <Link href="/today" className="py-2 hover:text-ink">Today</Link>
          <Link href="/history" className="py-2 hover:text-ink">History</Link>
          {reviewer && <Link href="/review" className="py-2 hover:text-ink">Review</Link>}
          <Link href="/settings" className="py-2 hover:text-ink">Settings</Link>
        </div>
      </nav>
      <main id="main" className="flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

export function PlainShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8">
      <p className="mb-6 text-sm font-bold text-brand-dark">Rebound AI</p>
      <main id="main">{children}</main>
    </div>
  );
}
