import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Fixed-window rate limit backed by public.rate_limit_hit (service role only). Returns true when this request is allowed.
 * If the limiter itself can't be reached (no service key, function missing, database hiccup) it allows the request,
 * so a limiter problem never locks a real person out; the limit is a brake on guessing, not the only check.
 */
export async function allow(bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const db = createAdminClient();
  if (!db) return true;
  const { data, error } = await db.rpc("rate_limit_hit", { p_bucket: bucket, p_max: max, p_window_seconds: windowSeconds });
  if (error) {
    console.error("rate limit check failed", error.message);
    return true;
  }
  return data !== false;
}

/** The caller's IP as Vercel reports it (Vercel overwrites these headers, so clients can't spoof them). */
export function clientIp(req: Request): string {
  return (req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim();
}
