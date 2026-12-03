import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SB = SupabaseClient<any, any, any>;

export type Role = "host" | "cohost" | "speaker" | "listener";
export type Participant = {
  key: string;
  x_user_id: string | null;
  handle: string | null;
  display_name: string | null;
  avatar_url: string | null;
  role: Role;
  joined_at: string | null;
  first_seen: string;
  last_seen: string;
};

export const ROLE_RANK: Record<Role, number> = { listener: 1, speaker: 2, cohost: 3, host: 4 };
export const ROLE_LABEL: Record<Role, string> = { host: "Host", cohost: "Co-host", speaker: "Speaker", listener: "Listener" };
export const MIGRATION_PATH = "supabase/migrations/20261203140000_space_participants.sql";

/**
 * Everyone the extension saw in a Space (RLS keeps it to the owner's Spaces).
 * `available` is false until the space_participants migration has been run, so pages can degrade quietly.
 */
export async function loadParticipants(sb: SB, spaceUuid: string): Promise<{ available: boolean; rows: Participant[] }> {
  const rows: Participant[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await sb
      .from("space_participants")
      .select("participant_key, x_user_id, handle, display_name, avatar_url, role, joined_at, first_seen, last_seen")
      .eq("space_uuid", spaceUuid)
      .order("first_seen")
      .range(from, from + 999);
    if (error) return { available: false, rows: [] };
    for (const r of data ?? []) rows.push({ ...(r as Omit<Participant, "key">), key: String(r.participant_key) });
    if (!data || data.length < 1000) break;
  }
  return { available: true, rows };
}

/** handle (lowercase) -> highest role seen, for joining against reactors. */
export function roleByHandle(rows: Participant[]): Map<string, Role> {
  const m = new Map<string, Role>();
  for (const p of rows) {
    if (!p.handle) continue;
    const k = p.handle.toLowerCase();
    const prev = m.get(k);
    if (!prev || ROLE_RANK[p.role] > ROLE_RANK[prev]) m.set(k, p.role);
  }
  return m;
}
