import Link from "next/link";

/** Where a reactor's name links: their Tapped In supporter profile. */
export const PROFILES = false;
export const profileHref = (user: string) => (PROFILES ? `/dashboard/supporters/${encodeURIComponent(user)}` : `https://x.com/${user}`);

export function PersonLink({ user, name, className = "hover:underline" }: { user: string; name?: string | null; className?: string }) {
  const inner = (
    <>
      <span className="font-semibold">{name || user}</span> <span className="muted">@{user}</span>
    </>
  );
  return PROFILES ? (
    <Link className={className} href={profileHref(user)}>{inner}</Link>
  ) : (
    <a className={className} href={profileHref(user)} target="_blank" rel="noreferrer">{inner}</a>
  );
}
