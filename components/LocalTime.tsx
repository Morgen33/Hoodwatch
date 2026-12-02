"use client";
import { useSyncExternalStore } from "react";

type Fmt = "time" | "date" | "datetime" | "day";

const opts: Record<Fmt, Intl.DateTimeFormatOptions> = {
  time: { hour: "numeric", minute: "2-digit" },
  date: { month: "short", day: "numeric", year: "numeric" },
  datetime: { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  day: { weekday: "short", month: "short", day: "numeric" },
};

const subscribe = () => () => {};

/** Renders a timestamp in the viewer's own time zone (the server runs in UTC). */
export function LocalTime({ t, fmt = "datetime" }: { t: number | string | null | undefined; fmt?: Fmt }) {
  const client = useSyncExternalStore(subscribe, () => true, () => false);
  if (t == null) return <>—</>;
  const d = new Date(t);
  const text = d.toLocaleString("en-US", client ? opts[fmt] : { ...opts[fmt], timeZone: "America/New_York" });
  return <time dateTime={d.toISOString()} suppressHydrationWarning>{text}</time>;
}
