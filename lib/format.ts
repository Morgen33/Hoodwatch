export const fmtNum = (n: number) => new Intl.NumberFormat("en-US").format(n);

// The server runs in UTC, so anything formatted there would show UTC (an 8 PM ET Space read as 1 AM the
// next day). Prefer <LocalTime> in pages; these helpers fall back to Eastern time on the server and the
// viewer's own zone in the browser.
const zone = (): Intl.DateTimeFormatOptions => (typeof window === "undefined" ? { timeZone: "America/New_York" } : {});

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...zone() });

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", ...zone() });

export function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  // guard against spreadsheet formula injection from user-controlled names
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCSV(rows: unknown[][]) {
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}
