import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { HER_ERA, NW3WD } from "@/lib/herera/config";

export const CONTACT_EMAIL = "igottaguyoh@gmail.com";

/** The footer on every public page. */
export function SiteFooter() {
  return (
    <footer className="border-t" style={{ borderColor: "var(--line)" }}>
      <div className="mx-auto max-w-6xl px-5 py-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs muted">
        <Link href="/"><Wordmark className="text-base text-[var(--text)]" /></Link>
        <span>Presented by <a className="hover:text-white" href={NW3WD.site} target="_blank" rel="noreferrer">{NW3WD.name}</a></span>
        <a className="hover:text-white" href={NW3WD.x} target="_blank" rel="noreferrer">{NW3WD.handle} on X</a>
        <a className="hover:text-white" href={HER_ERA.mintUrl} target="_blank" rel="noreferrer">HER ERA</a>
        <Link className="hover:text-white" href="/support">Support</Link>
        <Link className="hover:text-white" href="/terms">Terms</Link>
        <Link className="hover:text-white" href="/privacy">Privacy</Link>
        <span className="sm:ml-auto">Not affiliated with X Corp.</span>
      </div>
    </footer>
  );
}

/** A plain page (Terms, Privacy, Support): small header back home, readable column, footer. */
export function PlainPage({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b" style={{ borderColor: "var(--line)" }}>
        <div className="mx-auto max-w-3xl px-5 h-14 flex items-center">
          <Link href="/"><Wordmark className="text-xl" /></Link>
          <Link className="ml-auto text-sm muted hover:text-white" href="/">← Back to Tapped In</Link>
        </div>
      </header>
      <main className="flex-1 mx-auto max-w-2xl w-full px-5 py-14 space-y-5 text-sm leading-relaxed">{children}</main>
      <SiteFooter />
    </>
  );
}
