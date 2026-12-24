// Shared layout for the Terms and Privacy pages. These are drafts: replace every
// [placeholder] and have them reviewed before anyone else uses this instance.
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="w-full h-screen overflow-y-auto">
      <div className="max-w-3xl mx-auto px-6 py-12 text-sm leading-relaxed text-slate-300 space-y-4 [&_h2]:text-white [&_h2]:font-medium [&_h2]:text-base [&_h2]:mt-8 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mb-1 [&_a]:text-brand-400">
        <p role="note" className="border border-amber-500/30 bg-amber-500/5 text-amber-200 rounded-lg px-4 py-3">
          Draft for review — not legal advice. Last updated: 24 Dec 2026.
        </p>
        <h1 className="text-2xl text-white font-semibold">{title}</h1>
        {children}
        <p className="pt-8 text-slate-500">
          <a href="/login">Back to sign in</a> · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a>
        </p>
      </div>
    </main>
  );
}
