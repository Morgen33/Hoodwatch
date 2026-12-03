/**
 * OAuth return URL for sign-in.
 *
 * If the page was loaded over HTTP on a real domain (for example a custom
 * domain whose TLS cert is not ready yet), do not use that origin: Supabase
 * will reject an unlisted http:// redirect and fall back to Site URL.
 * Send the callback to the known-good HTTPS host instead. Local http://localhost
 * is left alone.
 */
export function oauthRedirectTo(next: string, origin = typeof window !== "undefined" ? window.location.origin : ""): string {
  let resolved = origin;
  try {
    const url = new URL(origin);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (!local && url.protocol === "http:") {
      resolved = "https://tappedin-spaces.vercel.app";
    }
  } catch {
    resolved = "https://tappedin-spaces.vercel.app";
  }
  return `${resolved}/auth/callback?next=${encodeURIComponent(next)}`;
}
