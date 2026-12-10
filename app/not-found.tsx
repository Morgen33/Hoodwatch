import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

export const metadata = { title: "Page not found — Tapped In" };

export default function NotFound() {
  return (
    <main className="flex-1 flex items-center justify-center px-5 py-20 hero-wash grain">
      <div className="card max-w-md text-center space-y-4">
        <div><Wordmark className="text-2xl" /></div>
        <h1 className="font-display text-3xl tracking-tight">This page isn&apos;t here.</h1>
        <p className="text-sm muted">The link might be old or mistyped. Everything else is where you left it.</p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Link className="btn btn-primary" href="/">Go to Tapped In</Link>
          <Link className="btn" href="/support">Get help</Link>
        </div>
      </div>
    </main>
  );
}
