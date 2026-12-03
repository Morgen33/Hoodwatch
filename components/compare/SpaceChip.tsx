/** Small "A" / "B" / "C" badge. The full title lives in the hover text. */
export function SpaceChip({ i, title, size = "md" }: { i: number; title?: string; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-6 w-6 text-xs" : "h-8 w-8 text-sm";
  return (
    <span
      title={title}
      className={`inline-flex shrink-0 items-center justify-center rounded-lg font-black ${dim}`}
      style={{ background: "color-mix(in srgb, var(--accent) 18%, var(--panel-2))", color: "var(--accent)", border: "1px solid color-mix(in srgb, var(--accent) 35%, transparent)" }}
    >
      {String.fromCharCode(65 + (i % 26))}
    </span>
  );
}
