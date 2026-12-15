// A Space counts as live if it hasn't been marked ended and something happened in the last 10 minutes.
// (Closing a tab doesn't always send the "ended" signal, so quiet Spaces time out on their own.)
export const LIVE_WINDOW_MS = 10 * 60 * 1000;

// Only an explicit end (you left, the tab closed, or X said the Space ended) marks a Space ended.
// A pause in syncing used to flip a live Space to "ended" after 10 quiet minutes (Dec 15, 2026).
// Safety net for Spaces whose end was never reported: quiet for 6 hours counts as over.
export const STALE_MS = 6 * 60 * 60 * 1000;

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
