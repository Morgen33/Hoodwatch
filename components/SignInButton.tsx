"use client";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/** Shown under every sign-in button. Matches the X OAuth 2.0 scopes we actually request (users.read, users.email, tweet.read, offline.access). */
export const SIGNIN_NOTE =
  "We use your X name, handle, photo and email. Sign-in also asks to read public posts, which we don't. Tapped In never posts or DMs for you.";

/** `note` shows the X-permissions line under the button. Show it once per page, under the main call to action. */
export function SignInButton({
  next = "/dashboard",
  label = "Sign in with X",
  note = false,
  primary = true,
  className = "",
}: {
  next?: string;
  label?: string;
  note?: boolean;
  primary?: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <div className={`inline-flex w-full flex-col items-center gap-1.5 ${className}`}>
      <button
        className={`btn ${primary ? "btn-primary" : "btn-outline"} w-full justify-center whitespace-nowrap`}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await createClient().auth.signInWithOAuth({
            provider: "x",
            options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
          });
        }}
      >
        <XLogo /> {busy ? "Opening X…" : label}
      </button>
      {note && <p className="text-xs muted text-center max-w-[17rem] leading-snug">{SIGNIN_NOTE}</p>}
    </div>
  );
}

export function XLogo() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function SignOutButton() {
  return (
    <button
      className="btn btn-ghost"
      onClick={async () => {
        await createClient().auth.signOut();
        window.location.href = "/";
      }}
    >
      Sign out
    </button>
  );
}
