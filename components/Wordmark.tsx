/** The Tapped In wordmark: Fraunces, with a rose italic "In". */
export function Wordmark({ className = "text-xl" }: { className?: string }) {
  return (
    <span className={`font-display tracking-tight leading-none ${className}`}>
      Tapped <em className="italic" style={{ color: "var(--accent)" }}>In</em>
    </span>
  );
}
