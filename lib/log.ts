import { createAdminClient } from "@/lib/supabase/admin";

/** Server-side event log: always console.error (shows in Vercel logs), and best-effort into public.app_events. Never put secrets in `detail`. */
export async function logEvent(kind: string, detail: Record<string, unknown> = {}) {
  const text = JSON.stringify(detail).slice(0, 800);
  console.error(`[tappedin] ${kind} ${text}`);
  try {
    const db = createAdminClient();
    if (db) await db.from("app_events").insert({ kind: kind.slice(0, 60), detail });
  } catch {
    /* logging must never break a request */
  }
}
