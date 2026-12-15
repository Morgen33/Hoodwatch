// Buffers events per Space and flushes them to Tapped In every few seconds.
const SUPABASE_URL = "https://gyspxodpxmpzxwskrbia.supabase.co";
const SUPABASE_KEY = "sb_publishable_KNOxGoWipYH1TY31lGw9gA_76OQ3t5S"; // public key; the per-host token is what authorizes writes
const FLUSH_MS = 4000;

// ---- plan (what this key's owner gets in the panel) ----
// Free sees the live emoji counts only. The full Tapped In plan unlocks the rest. The server decides; the answer is cached here.
// If Tapped In can't be reached we keep the last good answer for a few hours (so a hiccup mid-Space doesn't lock a paying host out),
// then fall back to Free. No key, or a key we can't confirm, is Free. Counting and syncing never depend on the plan.
const PLAN_URL = "https://tappedin.fun/api/extension/plan";
const EXT_VERSION = (() => { try { return chrome.runtime.getManifest().version; } catch { return "1.25.1"; } })();
const PLAN_FRESH_MS = 5 * 60 * 1000;
const PLAN_GRACE_MS = 6 * 60 * 60 * 1000;
const FREE_PLAN = { plan: "free", features: { feed: false, leaderboard: false, giveaway: false, post: false }, upgradeUrl: "https://tappedin.fun/#pricing" };
let planInflight = null;

async function getPlan(force) {
  const { hwKey, hwPlan } = await chrome.storage.local.get(["hwKey", "hwPlan"]);
  if (!hwKey) return { ...FREE_PLAN, state: "nokey" };
  const cached = hwPlan && hwPlan.key === hwKey ? hwPlan : null;
  if (cached && !force && Date.now() - cached.at < PLAN_FRESH_MS) return { ...cached.data, state: "ok" };
  if (!planInflight) {
    planInflight = (async () => {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 8000);
        const res = await fetch(PLAN_URL, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ key: hwKey, ext: EXT_VERSION }), cache: "no-store", signal: ctl.signal });
        clearTimeout(t);
        if (!res.ok) throw new Error("plan " + res.status);
        const data = await res.json();
        if (!data || typeof data.plan !== "string" || !data.features) throw new Error("plan shape");
        await chrome.storage.local.set({ hwPlan: { key: hwKey, at: Date.now(), data } });
        return { ...data, state: data.keyValid === false ? "badkey" : "ok" };
      } catch {
        if (cached && Date.now() - cached.at < PLAN_GRACE_MS) return { ...cached.data, state: "stale" };
        return { ...FREE_PLAN, state: "offline" };
      }
    })().finally(() => { planInflight = null; });
  }
  return planInflight;
}

async function broadcastPlan(plan) {
  const tabs = await chrome.tabs.query({ url: ["https://x.com/*", "https://twitter.com/*"] }).catch(() => []);
  for (const t of tabs) chrome.tabs.sendMessage(t.id, { hw: true, type: "plan", plan }).catch(() => {});
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.hwKey) getPlan(true).then(broadcastPlan);
});

// ---------- read-only Space chat (v1.22) ----------
// x.com's page is no longer allowed to connect to X's chat servers, so the extension does it here with the chat pass
// X issued to the signed-in user. It authenticates, joins the room and only listens; frames go back to the tab.
const chats = new Map(); // tabId -> { ws, room, endpoint, token, tries, timer, stopped }
const CHAT_HOST = /^https:\/\/[a-z0-9.-]+\.pscp\.tv\/?$/i;

function chatStatus(tabId, text) { chrome.tabs.sendMessage(tabId, { hw: true, type: "chatstatus", data: text }).catch(() => {}); }

function chatOpen(tabId, { endpoint, token, room }) {
  if (!CHAT_HOST.test(endpoint || "") || !token || !room) return;
  const cur = chats.get(tabId);
  if (cur && !cur.stopped && cur.room === room) { cur.token = token; return; }
  chatClose(tabId);
  const c = { room, endpoint, token, tries: 0, timer: null, stopped: false, ws: null };
  chats.set(tabId, c);
  chatConnect(tabId, c);
}

function chatConnect(tabId, c) {
  if (c.stopped) return;
  const url = c.endpoint.replace(/^https:/i, "wss:").replace(/\/$/, "") + "/chatapi/v1/chatnow";
  let ws;
  try { ws = new WebSocket(url); } catch (e) { chatStatus(tabId, "blocked: " + String((e && e.message) || e).slice(0, 120)); return; }
  c.ws = ws;
  chatStatus(tabId, "connecting");
  ws.onopen = () => {
    ws.send(JSON.stringify({ payload: JSON.stringify({ access_token: c.token }), kind: 3 }));
    ws.send(JSON.stringify({ payload: JSON.stringify({ body: JSON.stringify({ room: c.room }), kind: 1 }), kind: 2 }));
    c.tries = 0;
    chatStatus(tabId, "listening");
  };
  ws.onmessage = async (e) => {
    let t = e.data;
    if (typeof t !== "string") { try { t = typeof t.text === "function" ? await t.text() : new TextDecoder().decode(t); } catch { return; } }
    chrome.tabs.sendMessage(tabId, { hw: true, type: "chatframe", data: t }).catch(() => chatClose(tabId));
  };
  ws.onclose = (e) => {
    if (c.ws === ws) c.ws = null;
    if (c.stopped) return;
    c.codes = (c.codes || []).concat(e.code + (e.reason ? ":" + String(e.reason).slice(0, 60) : "")).slice(-6);
    chatStatus(tabId, "closed " + e.code);
    if (c.tries < 2) { const wait = 2000 * Math.pow(2, c.tries++); c.timer = setTimeout(() => chatConnect(tabId, c), wait); }
    else chatStatus(tabId, "gave up (close codes: " + c.codes.join(", ") + ")");
  };
}

function chatClose(tabId) {
  const c = chats.get(tabId);
  if (!c) return;
  c.stopped = true; clearTimeout(c.timer);
  if (c.ws) { try { c.ws.close(1000, "done"); } catch { /* ignore */ } }
  chats.delete(tabId);
}

// Ask X's chat server for messages since the last cursor (used when the page can't read the reply itself).
async function chatPoll(tabId, { endpoint, token, cursor, since }) {
  if (!CHAT_HOST.test(endpoint || "") || !token) return;
  let out;
  try {
    const r = await fetch(endpoint.replace(/\/$/, "") + "/chatapi/v1/history", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ access_token: token, cursor: cursor || "", limit: 1000, quick_get: true, since }),
    });
    const json = await r.json().catch(() => null);
    out = { status: r.status, json: r.ok ? json : null, error: r.ok ? null : "http " + r.status };
  } catch (e) { out = { status: 0, error: String((e && e.message) || e) }; }
  chrome.tabs.sendMessage(tabId, { hw: true, type: "chathistory", data: out }).catch(() => {});
}

// Closing the tab ends the Space for the dashboard (the page can't always say goodbye on its own).
if (chrome.tabs && chrome.tabs.onRemoved) chrome.tabs.onRemoved.addListener((tabId) => {
  chatClose(tabId);
  for (const b of buffers.values()) {
    if (b.tabs.has(tabId)) { b.tabs.delete(tabId); if (!b.tabs.size && b.joined) { b.ended = true; schedule(); } }
  }
});

// room -> { title, reactions: [], occupancy: [], ended: false, tabId }
const buffers = new Map();
let timer = null;

function buf(room) {
  if (!buffers.has(room)) buffers.set(room, { title: null, reactions: [], occupancy: [], names: new Map(), participants: new Map(), ended: false, tabs: new Set(), beat: false });
  return buffers.get(room);
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && msg.hw && msg.type === "plan?") { getPlan(!!msg.force).then(reply); return true; }
  if (!msg || !msg.hw || !msg.data || !msg.data.room) return;
  if (msg.type === "chatpoll") { if (sender.tab && sender.frameId === 0) chatPoll(sender.tab.id, msg.data); return; }
  if (msg.type === "chatopen" || msg.type === "chatclose") {
    if (sender.tab && sender.frameId === 0) msg.type === "chatopen" ? chatOpen(sender.tab.id, msg.data) : chatClose(sender.tab.id);
    return;
  }
  const b = buf(msg.data.room);
  if (sender.tab) b.tabs.add(sender.tab.id);
  const { room: _room, ...d } = msg.data;
  if (msg.type === "join") { b.joined = true; b.title = d.title || b.title; b.ended = false; b.dirty = true; }
  if (msg.type === "reaction") { b.joined = true; b.reactions.push(d); }
  if (msg.type === "heartbeat") { b.beat = true; schedule(); } // keeps last activity fresh while you are in the Space
  if (msg.type === "occupancy") {
    b.joined = true;
    // keep at most one sample every 15s
    const last = b.occupancy[b.occupancy.length - 1] || b.lastOcc;
    if (!last || d.ts - last.ts > 15000) b.occupancy.push(d);
  }
  if (msg.type === "leave") b.ended = true;
  if (msg.type === "name") b.names.set(d.userId, d);
  if (msg.type === "meta" && d.meta) { b.meta = d.meta; b.metaDirty = true; if (d.meta.title) b.title = d.meta.title; }
  if (msg.type === "participants" && Array.isArray(d.list)) {
    const RANK = { listener: 1, speaker: 2, cohost: 3, host: 4 };
    for (const p of d.list.slice(0, 2000)) {
      if (!p || !p.key || b.participants.size >= 5000) continue;
      const prev = b.participants.get(p.key);
      if (prev && (RANK[prev.role] || 0) > (RANK[p.role] || 0)) p.role = prev.role;
      b.participants.set(p.key, p);
    }
  }
  if (msg.type === "names" && Array.isArray(d.names)) for (const n of d.names.slice(0, 2000)) b.names.set(n.userId, n);
  schedule();
});

function schedule() {
  if (!timer) timer = setTimeout(flush, FLUSH_MS);
}

function tell(tabs, status) {
  for (const id of tabs) chrome.tabs.sendMessage(id, { hw: true, type: "sync", status }).catch(() => {});
}

async function flush() {
  timer = null;
  const { hwKey } = await chrome.storage.local.get("hwKey");
  for (const [room, b] of buffers) {
    const hasWork = b.reactions.length || b.occupancy.length || b.names.size || b.ended || b.dirty || b.metaDirty || b.participants.size || b.beat;
    if (!hasWork) continue;
    // only Spaces you actually joined get a row; stray meta/names for other Spaces are dropped
    if (!b.joined) continue;
    if (!hwKey) { tell(b.tabs, "nokey"); continue; }

    const reactions = b.reactions.splice(0, 1000);
    const occupancy = b.occupancy.splice(0, 200);
    const names = [...b.names.values()].slice(0, 2000);
    for (const n of names) b.names.delete(n.userId);
    const ended = b.ended;
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ingest_events`, {
        method: "POST",
        headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}` },
        body: JSON.stringify({
          p_token: hwKey, p_space_id: room, p_title: b.title,
          p_reactions: reactions, p_occupancy: occupancy, p_ended: ended, p_names: names, p_meta: b.metaDirty ? b.meta : null,
        }),
      });
      if (res.ok) {
        b.beat = false;
        b.dirty = false;
        b.metaDirty = false;
        if (occupancy.length) b.lastOcc = occupancy[occupancy.length - 1];
        await sendParticipants(hwKey, room, b);
        if (ended) { tell(b.tabs, "ok"); buffers.delete(room); continue; }
        tell(b.tabs, "ok");
      } else {
        const text = await res.text();
        if (/invalid token|bad token/.test(text)) {
          tell(b.tabs, "badkey"); b.reactions.unshift(...reactions); b.occupancy.unshift(...occupancy);
          for (const n of names) b.names.set(n.userId, n);
          continue;
        }
        throw new Error(text);
      }
    } catch {
      // put them back and retry next round
      b.reactions.unshift(...reactions);
      b.occupancy.unshift(...occupancy);
      for (const n of names) if (!b.names.has(n.userId)) b.names.set(n.userId, n);
      tell(b.tabs, "error");
    }
    if (b.reactions.length || b.occupancy.length || b.names.size || b.participants.size) schedule();
  }
}

// Who was in the Space, sent after ingest_events so the Space row exists. Needs the
// space_participants migration; until it's applied the function is missing and we quietly drop the list.
let participantsOffUntil = 0;
async function sendParticipants(hwKey, room, b) {
  if (!b.participants.size) return;
  if (Date.now() < participantsOffUntil) { b.participants.clear(); return; }
  const batch = [...b.participants.values()].slice(0, 500);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ingest_participants`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}` },
      body: JSON.stringify({ p_token: hwKey, p_space_id: room, p_participants: batch }),
    });
    if (res.ok) { for (const p of batch) b.participants.delete(p.key); return; }
    const text = await res.text();
    if (res.status === 404 || /PGRST202|does not exist|Could not find the function/i.test(text)) {
      participantsOffUntil = Date.now() + 10 * 60 * 1000; // not installed yet: check again in 10 minutes
      b.participants.clear();
      return;
    }
    if (/invalid token|bad token|token not recognized/i.test(text)) { b.participants.clear(); return; }
  } catch { /* network: keep and retry next flush */ }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg && msg.hwPopup === "plan") { getPlan(true).then(reply); return true; }
  if (msg && msg.hwPopup === "test") {
    fetch(`${SUPABASE_URL}/rest/v1/rpc/ingest_events`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${SUPABASE_KEY}` },
      // a bad space id makes the function stop right after checking the key, so nothing is written
      body: JSON.stringify({ p_token: msg.key, p_space_id: "!" }),
    })
      .then((r) => r.text())
      .then((t) => reply({ ok: /bad space id/.test(t), invalid: /invalid token|bad token/.test(t) }))
      .catch(() => reply({ ok: false }));
    return true;
  }
});
