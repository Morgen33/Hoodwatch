import { getUser } from "@/lib/supabase/server";
import { PersonLink } from "@/components/PersonLink";
import { fmtNum } from "@/lib/format";
import { LocalTime } from "@/components/LocalTime";
import { lockedFor } from "@/components/billing/Gate";

export default async function Regulars({ searchParams }: PageProps<"/dashboard/regulars">) {
  const locked = await lockedFor("regulars");
  if (locked) return locked;
  const { supabase } = await getUser();
  const { sort, q: q0 } = await searchParams;
  const q = (Array.isArray(q0) ? q0[0] : q0 ?? "").trim().replace(/^@/, "").slice(0, 40);
  const orderCol = sort === "reactions" ? "total_reactions" : sort === "recent" ? "last_seen" : "spaces_attended";

  const term = q.replace(/[^A-Za-z0-9_ ]/g, "").trim().replace(/ +/g, "*");
  let base = supabase.from("regulars").select("x_username, x_display_name, spaces_attended, total_reactions, first_seen, last_seen");
  if (term) base = base.or(`x_username.ilike.*${term}*,x_display_name.ilike.*${term}*`);
  const [{ data: rows }, { count: spaceCount }] = await Promise.all([
    base
      .order(orderCol, { ascending: false })
      .order("total_reactions", { ascending: false })
      .limit(300),
    supabase.from("spaces").select("*", { count: "exact", head: true }),
  ]);

  const tabs: [string, string][] = [["", "Most Spaces"], ["reactions", "Most reactions"], ["recent", "Recently seen"]];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">Regulars</h1>
          <p className="muted mt-1">Everyone who&apos;s reacted across your {fmtNum(spaceCount ?? 0)} Spaces. Click anyone for their supporter profile.</p>
        </div>
        <a className="btn" href="/api/export/regulars">Export CSV</a>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map(([key, label]) => (
          <a key={key} href={key ? `?sort=${key}` : "?"} className={`btn ${((sort ?? "") === key) ? "btn-primary" : "btn-ghost"}`}>
            {label}
          </a>
        ))}
        <form className="ml-auto flex gap-2" action="/dashboard/regulars">
          {sort && <input type="hidden" name="sort" value={String(sort)} />}
          <input className="input max-w-[220px]" name="q" defaultValue={q} placeholder="Find a supporter" aria-label="Find a supporter" />
          <button className="btn">Search</button>
        </form>
      </div>

      {!rows?.length ? (
        <div className="card muted">{q ? <>No one matching “{q}”.</> : "No reactions yet. Track a Space and your regulars show up here."}</div>
      ) : (
        <div className="card p-0 overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr><th>#</th><th>Account</th><th>Spaces</th><th>Reactions</th><th>First seen</th><th>Last seen</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.x_username}>
                  <td className="muted">{i + 1}</td>
                  <td>
                    <PersonLink user={r.x_username} name={r.x_display_name} />
                    {spaceCount && spaceCount >= 3 && r.spaces_attended >= Math.max(3, Math.ceil(spaceCount * 0.5)) && (
                      <span className="pill pill-live ml-2">OG</span>
                    )}
                  </td>
                  <td>{r.spaces_attended}</td>
                  <td>{fmtNum(r.total_reactions)}</td>
                  <td className="muted"><LocalTime t={r.first_seen} /></td>
                  <td className="muted"><LocalTime t={r.last_seen} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
