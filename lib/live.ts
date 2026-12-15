// A Space counts as live if it hasn't been marked ended and something happened in the last 10 minutes.
// (Closing a tab doesn't always send the "ended" signal, so quiet Spaces time out on their own.)
export const LIVE_WINDOW_MS = 10 * 60 * 1000;

// v1.25 and later send a heartbeat every minute while you're in a Space, so a Space with no end recorded
// and no heartbeat or activity for 10 minutes is treated as ended (6 hours was too long: Dec 15, 2026).
// 10 minutes tolerates short network blips (about 10 missed heartbeats). Legacy rows use the same rule.
export const STALE_MS = 10 * 60 * 1000;

export function isLive(endedAt: string | null, lastActivityAt: string | null) {
  if (endedAt) return false;
  if (!lastActivityAt) return false;
  return Date.now() - new Date(lastActivityAt).getTime() < STALE_MS;
}

/** Not ended, but nothing synced for a while: show "live" without claiming fresh data. */
export function isQuiet(endedAt: string | null, lastActivityAt: string | null) {
  if (endedAt || !lastActivityAt) return false;
  return Date.now() - new Date(lastActivityAt).getTime() >= LIVE_WINDOW_MS;
}
