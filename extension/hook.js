// Runs in the page (MAIN world) so it can see the Space's chat websocket.
// Read-only: it never sends anything into the Space. Events are handed to bridge.js via postMessage.
(function () {
  "use strict";
  console.log("[TappedIn] loaded v1.25.4");
  if (window.__hoodwatch) { console.log("[TappedIn] already running — refresh the tab if you just updated the extension"); return; }

  const TAG = "__hoodwatch__";
  const VERSION = "tappedin-1.25.4";

  // ---------- debug (toggle in the panel, or __hoodwatch.debug(true) in the console) ----------
  const DEBUG_KEY = "tappedin-debug";
  let debug = false;
  try { debug = localStorage.getItem(DEBUG_KEY) === "1"; } catch { /* storage blocked */ }
  const diag = { sockets: [], unparsed: [], fetches: [], reqs: [], workers: [], rtc: { pcs: 0, channels: [] }, sse: [], ops: {}, health: { repairs: 0, promotes: 0, renderError: null }, fiber: { runs: 0, nodes: 0, fibers: 0, strong: [], weak: [], propKeys: [] }, clip: 0, dom: [], domStats: { counted: 0, lastCounted: null, rejects: {}, bulkSkipped: 0 }, domLog: [], panelLog: [], chat: null, own: { status: "idle", opens: 0, frames: 0 }, poll: { via: null, http: null, keys: null, total: 0, kept: 0, old: 0, rounds: 0, lastError: null, since: null, samples: [] } }; // small ring buffers, included in "copy debug"
  const ring = (arr, item, max) => { arr.push(item); if (arr.length > max) arr.shift(); };
  const dlog = (...a) => { if (debug) console.log("%c[TappedIn]", "color:#c6ff3d;background:#0b0b0d;padding:1px 4px", ...a); };
  const state = { room: null, connected: false, count: 0, listeners: null, feed: [], board: new Map(), emojiTotals: new Map(), sync: "idle", min: false, tab: "feed", tabPicked: false,
    // What this key's owner gets. Starts on the Free view (live emoji counts only) until Tapped In answers; the background fills it in.
    plan: { plan: "free", state: "pending", features: { feed: false, leaderboard: false, giveaway: false, post: false }, upgradeUrl: "https://tappedin.fun/dashboard/billing" } };
  const can = (f) => !!(state.plan && state.plan.features && state.plan.features[f] === true);
  const give = { mode: "all", emoji: "👏", excludeMe: true, excludeCohosts: true, extra: "", busy: false, rolling: false, rollHandle: null, winner: null, history: [], error: "", copied: false };

  const safe = (t) => { if (t && typeof t === "object") return t; try { return JSON.parse(t); } catch { return null; } };
  const post = (type, data) => window.postMessage({ [TAG]: true, dir: "out", type, data }, "*");

  // ---------- id -> @handle directory ----------
  // Some reactions arrive with only an account id. We learn id->handle pairs from chat frames that do carry a
  // handle and from the Space participant list X loads on the page, then fill the gaps (here and on the dashboard).
  const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
  const ids = new Map();
  const unresolvedSamples = []; // raw frames for reactions we couldn't name (for the debug button)

  function remember(id, username, displayName) {
    if (id == null || !username || !HANDLE.test(username)) return;
    const k = String(id);
    const prev = ids.get(k);
    if (prev && prev.username === username) return;
    if (ids.size > 20000) ids.clear();
    ids.set(k, { username, displayName: displayName || null });
    if (state.room) post("name", { room: state.room, userId: k, username, displayName: displayName || null });
    backfillLocal(k, username, displayName);
  }

  function lookup(...keys) {
    for (const k of keys) if (k != null && ids.has(String(k))) return ids.get(String(k));
    return null;
  }

  function backfillLocal(id, username, displayName) {
    let changed = false;
    for (const r of state.feed) {
      if (!r.username && r.userId === id) { r.username = username; r.displayName = r.displayName || displayName || null; changed = true; }
    }
    const old = state.board.get("id:" + id);
    if (old) {
      state.board.delete("id:" + id);
      const cur = state.board.get(username.toLowerCase());
      if (cur) { cur.total += old.total; for (const [e, n] of Object.entries(old.emojis || {})) cur.emojis[e] = (cur.emojis[e] || 0) + n; }
      else state.board.set(username.toLowerCase(), { ...old, username, displayName: old.displayName || displayName || null });
      changed = true;
    }
    if (changed) render();
  }

  // Walk JSON the page fetched about the Space and pick out every participant we can.
  function learn(json) {
    let budget = 20000;
    (function walk(o, depth) {
      if (!o || typeof o !== "object" || depth > 14 || --budget < 0) return;
      if (Array.isArray(o)) { for (const x of o) walk(x, depth + 1); return; }
      if (o.metadata && typeof o.metadata === "object" && o.metadata.rest_id && typeof o.metadata.title === "string") spaceMeta(o);
      else if (typeof o.rest_id === "string" && /^[0-9][A-Za-z0-9]{12}$/.test(o.rest_id) && typeof o.title === "string" && (o.state || o.is_space_available_for_replay != null || o.started_at != null)) noteCandidate(o.rest_id, "space-shaped response", { title: String(o.title).slice(0, 200), state: o.state || null });
      if (o.twitter_screen_name) {
        const rest = o.user_results && o.user_results.rest_id;
        remember(rest, o.twitter_screen_name, o.display_name);
        remember(o.periscope_user_id, o.twitter_screen_name, o.display_name);
        remember(o.user_id, o.twitter_screen_name, o.display_name);
      }
      if (o.rest_id) {
        const sn = (o.core && o.core.screen_name) || (o.legacy && o.legacy.screen_name);
        const nm = (o.core && o.core.name) || (o.legacy && o.legacy.name);
        if (sn) remember(o.rest_id, sn, nm);
      }
      if (o.twitter_id && o.username) remember(o.twitter_id, o.username, o.display_name || o.displayName);
      // newer/flatter user shapes: {rest_id|id_str|user_id_str, screen_name, name}
      if (o.screen_name && typeof o.screen_name === "string") remember(o.id_str || o.user_id_str || o.rest_id, o.screen_name, o.name);
      for (const k in o) walk(o[k], depth + 1);
    })(json, 0);
  }

  // X's Space info (AudioSpaceById): the real title, who's hosting, and whether it has ended.
  const metas = new Map();
  function spaceMeta(space) {
    const m = space.metadata;
    const person = (x) => {
      if (!x) return null;
      const r = x.user_results && x.user_results.result;
      const handle = x.twitter_screen_name || (r && ((r.core && r.core.screen_name) || (r.legacy && r.legacy.screen_name))) || null;
      if (!handle) return null;
      return {
        handle,
        name: x.display_name || (r && ((r.core && r.core.name) || (r.legacy && r.legacy.name))) || null,
        avatar: x.avatar_url || (r && ((r.avatar && r.avatar.image_url) || (r.legacy && r.legacy.profile_image_url_https))) || null,
      };
    };
    const c = m.creator_results && m.creator_results.result;
    const creator = c ? person({ user_results: { result: c } }) : null;
    const parts = space.participants || {};
    const admins = (parts.admins || []).map(person).filter(Boolean);
    const speakers = (parts.speakers || []).map(person).filter(Boolean);
    const host = creator || admins[0] || null;
    const cohosts = admins.filter((a) => !host || a.handle.toLowerCase() !== host.handle.toLowerCase());
    const num = (v) => (typeof v === "number" ? v : v != null && /^\d+$/.test(String(v)) ? Number(v) : null);
    const meta = {
      title: String(m.title || "").slice(0, 200) || null,
      host_handle: host && host.handle, host_name: host && host.name, host_avatar: host && host.avatar,
      state: m.state || null,
      cohosts: cohosts.slice(0, 20),
      speakers: speakers.slice(0, 40),
      total_live_listeners: num(m.total_live_listeners),
      total_replay_watched: num(m.total_replay_watched),
      replay_available: m.is_space_available_for_replay ?? null,
      x_started_at: num(m.started_at),
      x_ended_at: num(m.ended_at),
      participants_total: num(parts.total),
    };
    const key = String(m.rest_id);
    noteCandidate(key, "AudioSpaceById", { title: meta.title, state: meta.state, host: meta.host_handle });
    noteParticipants(key, creator, admins, speakers, parts, (x) => x && x.user_results);
    const prev = metas.get(key);
    // keep the richest speaker/co-host lists we've seen (people drop off stage over time)
    if (prev) {
      const merge = (a, b) => { const seen = new Map(); for (const x of [...(a || []), ...(b || [])]) seen.set(x.handle.toLowerCase(), x); return [...seen.values()].slice(0, 60); };
      meta.cohosts = merge(prev.cohosts, meta.cohosts).filter((x) => !meta.host_handle || x.handle.toLowerCase() !== meta.host_handle.toLowerCase());
      meta.speakers = merge(prev.speakers, meta.speakers);
      for (const k of Object.keys(meta)) if (meta[k] == null && prev[k] != null) meta[k] = prev[k];
    }
    if (prev && JSON.stringify(prev) === JSON.stringify(meta)) return;
    metas.set(key, meta);
    // X fetches AudioSpaceById for every Space card in the timeline, not just the one you're in.
    // Only the Space we're actually in goes to the dashboard; posting the rest created phantom Spaces
    // (someone else's title and host) and let a previewed Space's info land on the wrong row.
    const target = currentMetaRoom(key);
    if (target) { post("meta", { room: target, meta }); state.title = meta.title; state.host = meta.host_handle; render(); }
  }

  // ---------- who was in the Space (passive: only what X's own page already loaded) ----------
  // X returns participants.admins / speakers / listeners in AudioSpaceById. The listener list is a sample
  // (X caps it), so this is "people we saw", never a full audience list. Nothing extra is requested.
  const ROLE_RANK = { listener: 1, speaker: 2, cohost: 3, host: 4 };
  const roster = new Map(); // space id -> Map(key -> participant)
  const rosterSent = new Map(); // space id -> Map(key -> signature last posted)
  function noteParticipants(key, creator, admins, speakers, parts) {
    const list = roster.get(key) || new Map();
    const hostHandle = creator && creator.handle ? creator.handle.toLowerCase() : null;
    const add = (x, role) => {
      if (!x || typeof x !== "object") return;
      const r = x.user_results && x.user_results.result;
      const handle = x.twitter_screen_name || (r && ((r.core && r.core.screen_name) || (r.legacy && r.legacy.screen_name))) || null;
      if (handle && !HANDLE.test(handle)) return;
      const xid = (x.user_results && (x.user_results.rest_id || (r && r.rest_id))) || x.user_id || null;
      const pid = x.periscope_user_id || null;
      const k = xid ? "x:" + xid : pid ? "p:" + pid : handle ? "h:" + handle.toLowerCase() : null;
      if (!k) return;
      if (role === "cohost" && hostHandle && handle && handle.toLowerCase() === hostHandle) role = "host";
      const start = typeof x.start === "number" ? x.start : x.start != null && /^\d+$/.test(String(x.start)) ? Number(x.start) : null;
      const prev = list.get(k);
      const next = {
        key: k, id: xid ? String(xid) : null, pid: pid ? String(pid) : null,
        handle: handle || (prev && prev.handle) || null,
        name: x.display_name || (r && ((r.core && r.core.name) || (r.legacy && r.legacy.name))) || (prev && prev.name) || null,
        avatar: x.avatar_url || (prev && prev.avatar) || null,
        role: prev && ROLE_RANK[prev.role] > ROLE_RANK[role] ? prev.role : role,
        joined: prev && prev.joined != null && (start == null || prev.joined < start) ? prev.joined : start,
        seen: Date.now(),
      };
      list.set(k, next);
    };
    for (const a of (parts.admins || [])) add(a, "cohost");
    for (const sp of (parts.speakers || [])) add(sp, "speaker");
    for (const l of (parts.listeners || [])) add(l, "listener");
    if (creator && creator.handle) {
      const k = [...list.values()].find((p) => p.handle && p.handle.toLowerCase() === hostHandle);
      if (k) k.role = "host";
    }
    if (list.size > 5000) return; // something odd; don't grow without bound
    roster.set(key, list);
    const target = currentMetaRoom(key);
    if (target) sendRoster(key, target);
  }
  function sendRoster(key, room) {
    const list = roster.get(key);
    if (!list || !list.size) return;
    const sent = rosterSent.get(room) || new Map();
    const fresh = [];
    for (const p of list.values()) {
      const sig = p.role + "|" + (p.handle || "") + "|" + (p.joined || "");
      if (sent.get(p.key) === sig) continue;
      sent.set(p.key, sig);
      fresh.push({ key: p.key, id: p.id, pid: p.pid, handle: p.handle, name: p.name, avatar: p.avatar, role: p.role, joined: p.joined });
    }
    rosterSent.set(room, sent);
    if (fresh.length) post("participants", { room, list: fresh.slice(0, 2000) });
  }
  // The room this meta belongs to, or null if it's some other Space. The chat room id is normally the
  // Space id; if X ever uses a different one, the Space page you're on (/i/spaces/<id>) links them.
  function currentMetaRoom(key) {
    if (!state.room) return null;
    if (key === state.room) return state.room;
    if (key === urlRoom() && !metas.has(state.room)) return state.room;
    return null;
  }

  // Anything that can tell us who is in a Space: AudioSpaceById / AudioSpaceByRestId GraphQL, the Periscope-side
  // proxsee/pscp APIs (accessChat, live_video_stream), participant lists, and user lookups by id.
  const SPACE_API = /AudioSpace|audiospace|Broadcast|live_video_stream|accessChat|proxsee|pscp\.tv|periscope\.tv|\/spaces?\b|chatnow|Participants|UserByRestId|UsersByRestIds/i;
  const urlOf = (input) => {
    try {
      if (typeof input === "string") return input;
      if (input && typeof input.url === "string") return input.url;   // Request
      if (input && typeof input.href === "string") return input.href; // URL object
      return input != null ? String(input) : "";
    } catch { return ""; }
  };

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === "function") {
    window.fetch = function (input) {
      const p = nativeFetch.apply(this, arguments);
      try {
        const url = urlOf(input);
        noteRequest(url, "fetch");
        if (url && (SPACE_API.test(url) || spaceOpUrl(url))) {
          dlog("fetch hit", url.slice(0, 160));
          ring(diag.fetches, shortUrl(url), 20);
          const isAccess = /accessChat/i.test(url);
          p.then((r) => r.clone().json()).then((j) => { if (isAccess) onAccessChat(j); learn(j); }).catch(() => {});
        }
      } catch { /* never break the page */ }
      return p;
    };
  }

  const xOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      const u = urlOf(url);
      noteRequest(u, "xhr");
      if (u && (SPACE_API.test(u) || spaceOpUrl(u))) {
        dlog("xhr hit", u.slice(0, 160));
        ring(diag.fetches, "xhr " + shortUrl(u), 20);
        this.addEventListener("load", () => {
          try {
            const body = this.responseType === "json" ? this.response : (this.responseType === "" || this.responseType === "text") ? safe(this.responseText) : null;
            if (body) { if (/accessChat/i.test(u)) onAccessChat(body); learn(body); }
          } catch { /* ignore */ }
        });
      }
    } catch { /* ignore */ }
    return xOpen.apply(this, arguments);
  };

  // ---------- chat frame parsing ----------
  // Wire format (Periscope chatman, still what X Spaces speaks as far as public clients show):
  //   {"kind":1,"payload":"{\"room\":..,\"sender\":{..},\"body\":\"{\\\"type\\\":2,\\\"body\\\":\\\"🔥\\\",..}\"}"}
  // i.e. JSON in JSON in JSON. We unwrap defensively: any layer may arrive as a string or an already-parsed object,
  // and a frame may carry several messages.
  // ---------- emoji identity ----------
  // Bare U+2764 ❤ is a text-default character: without U+FE0F it often renders as a white/outlined "text"
  // heart. We normalize every reaction to its fully-qualified form at ingest so ❤ and ❤️ are one key (❤️),
  // while 🤍 🧡 💛 and every skin tone stay distinct.
  const FE0F = 0xFE0F, FE0E = 0xFE0E, ZWJ = 0x200D, KEYCAP = 0x20E3;
  const SKIN = new Set([0x1F3FB, 0x1F3FC, 0x1F3FD, 0x1F3FE, 0x1F3FF]);
  // Emoji=Yes but Emoji_Presentation=No (Unicode 18.0 emoji-data.txt). These need FE0F for color,
  // except when a skin-tone modifier already follows the base.
  const TEXT_DEFAULT_RANGES = [
    [0x23, 0x23],
    [0x2a, 0x2a],
    [0x30, 0x39],
    [0xa9, 0xa9],
    [0xae, 0xae],
    [0x203c, 0x203c],
    [0x2049, 0x2049],
    [0x2122, 0x2122],
    [0x2139, 0x2139],
    [0x2194, 0x2199],
    [0x21a9, 0x21aa],
    [0x2328, 0x2328],
    [0x23cf, 0x23cf],
    [0x23ed, 0x23ef],
    [0x23f1, 0x23f2],
    [0x23f8, 0x23fa],
    [0x24c2, 0x24c2],
    [0x25aa, 0x25ab],
    [0x25b6, 0x25b6],
    [0x25c0, 0x25c0],
    [0x25fb, 0x25fc],
    [0x2600, 0x2604],
    [0x260e, 0x260e],
    [0x2611, 0x2611],
    [0x2618, 0x2618],
    [0x261d, 0x261d],
    [0x2620, 0x2620],
    [0x2622, 0x2623],
    [0x2626, 0x2626],
    [0x262a, 0x262a],
    [0x262e, 0x262f],
    [0x2638, 0x263a],
    [0x2640, 0x2640],
    [0x2642, 0x2642],
    [0x265f, 0x2660],
    [0x2663, 0x2663],
    [0x2665, 0x2666],
    [0x2668, 0x2668],
    [0x267b, 0x267b],
    [0x267e, 0x267e],
    [0x2692, 0x2692],
    [0x2694, 0x2697],
    [0x2699, 0x2699],
    [0x269b, 0x269c],
    [0x26a0, 0x26a0],
    [0x26a7, 0x26a7],
    [0x26b0, 0x26b1],
    [0x26c8, 0x26c8],
    [0x26cf, 0x26cf],
    [0x26d1, 0x26d1],
    [0x26d3, 0x26d3],
    [0x26e9, 0x26e9],
    [0x26f0, 0x26f1],
    [0x26f4, 0x26f4],
    [0x26f7, 0x26f9],
    [0x2702, 0x2702],
    [0x2708, 0x2709],
    [0x270c, 0x270d],
    [0x270f, 0x270f],
    [0x2712, 0x2712],
    [0x2714, 0x2714],
    [0x2716, 0x2716],
    [0x271d, 0x271d],
    [0x2721, 0x2721],
    [0x2733, 0x2734],
    [0x2744, 0x2744],
    [0x2747, 0x2747],
    [0x2763, 0x2764],
    [0x27a1, 0x27a1],
    [0x2934, 0x2935],
    [0x2b05, 0x2b07],
    [0x3030, 0x3030],
    [0x303d, 0x303d],
    [0x3297, 0x3297],
    [0x3299, 0x3299],
    [0x1f170, 0x1f171],
    [0x1f17e, 0x1f17f],
    [0x1f202, 0x1f202],
    [0x1f237, 0x1f237],
    [0x1f321, 0x1f321],
    [0x1f324, 0x1f32c],
    [0x1f336, 0x1f336],
    [0x1f37d, 0x1f37d],
    [0x1f396, 0x1f397],
    [0x1f399, 0x1f39b],
    [0x1f39e, 0x1f39f],
    [0x1f3cb, 0x1f3ce],
    [0x1f3d4, 0x1f3df],
    [0x1f3f3, 0x1f3f3],
    [0x1f3f5, 0x1f3f5],
    [0x1f3f7, 0x1f3f7],
    [0x1f43f, 0x1f43f],
    [0x1f441, 0x1f441],
    [0x1f4fd, 0x1f4fd],
    [0x1f549, 0x1f54a],
    [0x1f56f, 0x1f570],
    [0x1f573, 0x1f579],
    [0x1f587, 0x1f587],
    [0x1f58a, 0x1f58d],
    [0x1f590, 0x1f590],
    [0x1f5a5, 0x1f5a5],
    [0x1f5a8, 0x1f5a8],
    [0x1f5b1, 0x1f5b2],
    [0x1f5bc, 0x1f5bc],
    [0x1f5c2, 0x1f5c4],
    [0x1f5d1, 0x1f5d3],
    [0x1f5dc, 0x1f5de],
    [0x1f5e1, 0x1f5e1],
    [0x1f5e3, 0x1f5e3],
    [0x1f5e8, 0x1f5e8],
    [0x1f5ef, 0x1f5ef],
    [0x1f5f3, 0x1f5f3],
    [0x1f5fa, 0x1f5fa],
    [0x1f6cb, 0x1f6cb],
    [0x1f6cd, 0x1f6cf],
    [0x1f6e0, 0x1f6e5],
    [0x1f6e9, 0x1f6e9],
    [0x1f6f0, 0x1f6f0],
    [0x1f6f3, 0x1f6f3]
  ];
  function isTextDefault(cp) {
    let lo = 0, hi = TEXT_DEFAULT_RANGES.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1, r = TEXT_DEFAULT_RANGES[mid];
      if (cp < r[0]) hi = mid - 1;
      else if (cp > r[1]) lo = mid + 1;
      else return true;
    }
    return false;
  }
  const SKIP_BARE_FE0F = new Set([0x23, 0x2A, 0x30, 0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0xA9, 0xAE, 0x2122]);

  const cpsOf = (s) => [...String(s)].map((ch) => ch.codePointAt(0));
  function graphemes(s) {
    s = String(s);
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      try { return [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].map((x) => x.segment); } catch { /* fall through */ }
    }
    // Fallback: the emoji regex below keeps ZWJ / flags / keycaps together.
    const re = EMOJI_RE; const out = []; let m;
    re.lastIndex = 0;
    while ((m = re.exec(s))) out.push(m[0]);
    return out.length ? out : (s ? [s] : []);
  }

  function qualify(s) {
    const cps = cpsOf(s);
    const out = [];
    for (let i = 0; i < cps.length; i++) {
      const cp = cps[i];
      if (cp === FE0E || cp === FE0F) continue; // drop both; we re-insert FE0F where required
      out.push(cp);
      let j = i + 1;
      while (j < cps.length && (cps[j] === FE0F || cps[j] === FE0E)) j++;
      const next = j < cps.length ? cps[j] : 0;
      const wants = isTextDefault(cp) && !SKIN.has(next);
      const skipBare = SKIP_BARE_FE0F.has(cp) && next !== KEYCAP;
      if (wants && !skipBare) out.push(FE0F);
    }
    return String.fromCodePoint(...out);
  }

  // Common reaction shortcodes (Slack/GitHub/Twemoji names) and a few aliases.
  const SHORTCODES = {
    heart: "❤️", red_heart: "❤️", heavy_black_heart: "❤️",
    orange_heart: "🧡", yellow_heart: "💛", green_heart: "💚", blue_heart: "💙",
    purple_heart: "💜", brown_heart: "🤎", black_heart: "🖤", white_heart: "🤍",
    pink_heart: "🩷", light_blue_heart: "🩵", grey_heart: "🩶", gray_heart: "🩶",
    sparkling_heart: "💖", heartpulse: "💗", growing_heart: "💗", two_hearts: "💕",
    heartbeat: "💓", revolving_hearts: "💞", cupid: "💘", gift_heart: "💝",
    heart_on_fire: "❤️‍🔥", heartfire: "❤️‍🔥", mending_heart: "❤️‍🩹",
    heart_exclamation: "❣️", exclamation_heart: "❣️",
    joy: "😂", fire: "🔥", "+100": "💯", 100: "💯", clap: "👏", clapping_hands: "👏",
    raised_hands: "🙌", pray: "🙏", thumbs_up: "👍", "+1": "👍", thumbsup: "👍",
    thumbs_down: "👎", "-1": "👎", laugh: "😂", rofl: "🤣", skull: "💀",
    thinking: "🤔", sob: "😭", scream: "😱", eyes: "👀", wave: "👋",
    ok_hand: "👌", v: "✌️", victory_hand: "✌️", raised_hand: "✋",
    girl: "👧", boy: "👦", woman: "👩", man: "👨",
  };
  function fromFilename(t) {
    const s = String(t).trim();
    const withExt = s.match(/(?:^|\/)([0-9a-f]{2,}(?:-[0-9a-f]{1,6})*)\.(?:png|svg|webp)(?:[?#].*)?$/i);
    const bareHex = s.match(/^([0-9a-f]{4,}(?:-[0-9a-f]{1,6})*)$/i);
    const m = withExt || bareHex;
    if (!m) return null;
    const parts = (withExt ? withExt[1] : bareHex[1]).split("-");
    if (parts.some((p) => !p || /[^0-9a-f]/i.test(p))) return null;
    try {
      const raw = String.fromCodePoint(...parts.map((h) => parseInt(h, 16)));
      return isLikelyEmoji(qualify(raw)) ? raw : null;
    } catch { return null; }
  }
  function mapAlias(raw) {
    const t = String(raw).trim();
    if (!t) return null;
    const colon = /^:([a-z0-9_+-]+):$/i.exec(t);
    if (colon && SHORTCODES[colon[1].toLowerCase()]) return SHORTCODES[colon[1].toLowerCase()];
    if (SHORTCODES[t.toLowerCase()]) return SHORTCODES[t.toLowerCase()];
    const fromFile = fromFilename(t);
    if (fromFile) return fromFile;
    return null;
  }

  const EMOJI_RE = /(?:\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\p{Emoji_Modifier})?)*)/gu;
  const hasEmoji = (t) => { EMOJI_RE.lastIndex = 0; return EMOJI_RE.test(String(t)); };

  function isLikelyEmoji(s) {
    if (!s) return false;
    if ([...s].every((ch) => { const c = ch.codePointAt(0); return c === FE0F || c === FE0E || c === ZWJ || c === KEYCAP || SKIN.has(c); })) return false;
    return hasEmoji(s);
  }

  function normalizeEmoji(input) {
    if (input == null) return null;
    let t = String(input).trim();
    if (!t) return null;
    const aliased = mapAlias(t);
    if (aliased) t = aliased;
    t = t.replace(/\s+/g, "");
    t = t.replace(/\u2665\uFE0E?/g, "\u2764\uFE0F"); // ♥ / ♥︎ / ♥️ -> ❤️
    if (!t) return null;
    const segs = graphemes(t).map(qualify);
    const good = segs.filter(isLikelyEmoji);
    // A reaction body must be only emoji (1–3 graphemes). Mixed text like "nice 🔥 space" is not a reaction.
    if (!good.length || good.length !== segs.length || segs.length > 3) return null;
    // Bare © ® ™ are emoji characters but not reactions unless they already carried FE0F in the source.
    if (good.length === 1 && /^[\u00A9\u00AE\u2122]$/.test(good[0])) return null;
    return good[0];
  }

  const wholeEmoji = (text) => normalizeEmoji(text);

  const asObj = (v) => (v && typeof v === "object" ? v : typeof v === "string" ? safe(v) : null);
  const isReactionBody = (b) => {
    if (!b || typeof b !== "object") return false;
    if (!(b.type === 2 || b.type === "2")) return false;
    if (b.body == null || typeof b.body === "object") return false;
    const t = String(b.body).trim();
    if (!t || t.length > 400) return false;
    if (normalizeEmoji(t)) return true;
    return t.length <= 32 && hasEmoji(t);
  };

  function unwrapFrames(raw) {
    const m = asObj(raw);
    if (!m) return [];
    if (Array.isArray(m)) return m.filter((x) => x && typeof x === "object");
    for (const k of ["messages", "events", "payloads"]) if (Array.isArray(m[k])) return m[k].filter((x) => x && typeof x === "object");
    return [m];
  }

  function frameRoom(msg) {
    const p = asObj(msg && msg.payload) || msg || {};
    const b = asObj(p.body);
    return (b && b.room) || p.room || (msg && msg.room) || null;
  }

  // returns [{kind:"reaction", r} | {kind:"occupancy", o}]
  function parseAll(raw) {
    const out = [];
    for (const msg of unwrapFrames(raw)) {
      const payload = asObj(msg.payload) || (msg.body != null ? msg : null);
      if (!payload) continue;
      const s = asObj(payload.sender) || asObj(msg.sender) || {};
      // X handle: Periscope's own "username" can differ from the X handle, twitter_username is the real one when present
      const handleOf = (x) => { const c = [x.twitter_username, x.username, x.screen_name].find((v) => typeof v === "string" && HANDLE.test(v)); return c || null; };
      const sHandle = handleOf(s);
      if (sHandle) { remember(s.twitter_id, sHandle, s.display_name); remember(s.user_id, sHandle, s.display_name); }
      if (payload.body == null) continue;
      const body = asObj(payload.body);
      if (!body) continue;
      if (body.username && body.remoteID) remember(body.remoteID, body.username, body.displayName);
      if (body.guestUsername && body.guestRemoteID) remember(body.guestRemoteID, body.guestUsername);

      if (isReactionBody(body)) {
        const known = lookup(s.twitter_id, s.user_id, body.remoteID, body.twitter_id, body.user_id);
        const username = sHandle || (typeof body.username === "string" && HANDLE.test(body.username) ? body.username : null) || (known && known.username) || null;
        const r = {
          ts: Date.now(),
          emoji: normalizeEmoji(body.body) || String(body.body).slice(0, 32),
          username,
          displayName: s.display_name || body.displayName || (known && known.displayName) || null,
          userId: String(s.twitter_id || s.user_id || body.remoteID || body.twitter_id || body.user_id || "") || null,
        };
        if (!r.username && unresolvedSamples.length < 5) unresolvedSamples.push(String(typeof raw === "string" ? raw : JSON.stringify(raw)).slice(0, 2000));
        out.push({ kind: "reaction", r });
      } else if (typeof body.occupancy === "number") {
        out.push({ kind: "occupancy", o: { ts: Date.now(), listeners: body.occupancy, total: body.total_participants || null } });
      }
    }
    return out;
  }
  const parse = (raw) => parseAll(raw)[0] || null; // kept for older callers / tests

  function roomFrom(data) {
    for (const msg of unwrapFrames(data)) { const r = frameRoom(msg); if (r) return String(r); }
    return null;
  }
  const peekRoom = () => { const m = /\/i\/(?:spaces|broadcasts)\/([A-Za-z0-9]+)\/peek\/?$/.exec(location.pathname); return m ? m[1] : null; };
  const urlRoom = () => { if (peekRoom()) return null; const m = /\/i\/(?:spaces|broadcasts)\/([A-Za-z0-9]+)/.exec(location.pathname); return m ? m[1] : null; };
  // v1.25.3: X's Space preview (/i/spaces/<id>/peek, a dialog with "Start listening") is not being in the Space.
  const preview = { id: null, at: 0, active: false };
  function startListeningVisible() {
    try {
      for (const b of document.querySelectorAll("button, [role=\"button\"]")) {
        if (b.closest("[data-tappedin]")) continue;
        if (/^start listening$/i.test(labelOf(b)) && visible(b)) return true;
      }
    } catch { /* ignore */ }
    return false;
  }
  function leaveButtonVisible() {
    try {
      for (const b of document.querySelectorAll("button, [role=\"button\"]")) {
        if (b.closest("[data-tappedin]")) continue;
        if (LEAVE_RE.test(labelOf(b)) && visible(b)) return true;
      }
    } catch { /* ignore */ }
    return false;
  }
  function previewActive() {
    const id = peekRoom();
    if (id) { preview.id = id; preview.at = Date.now(); preview.active = true; return true; }
    if (startListeningVisible() && !leaveButtonVisible()) { preview.active = true; return true; }
    preview.active = false;
    return false;
  }
  const carriedPeekId = () => (preview.id && Date.now() - preview.at < 30 * 60000 ? preview.id : null);

  function spaceTitle() {
    const t = document.title || "";
    const m = t.match(/^(?:\(\d+\)\s*)?(.+?)\s*(?:\/\s*X|on X)?$/);
    const guess = m ? m[1].trim() : "";
    return guess && !/^(X|Home|Twitter)$/i.test(guess) ? guess.slice(0, 200) : null;
  }

  // ---------- websocket hook ----------
  // We run at document_start in the MAIN world so this replaces WebSocket before X's code captures it.
  // Every socket is observed (read-only); the chat one is recognised by URL, but if X moves the chat to a new host
  // we still pick up chat-shaped frames once a room is known, and debug mode lists every socket URL we see.
  const CHAT_URL = /\/chatapi\/|chatnow|chatman|pscp\.tv|periscope\.tv|proxsee/i;
  const Native = window.WebSocket;
  function Patched(url, protocols) {
    const ws = protocols !== undefined ? new Native(url, protocols) : new Native(url);
    try { hook(ws, String(url)); } catch (e) { dlog("hook error", e); }
    return ws;
  }
  Patched.prototype = Native.prototype;
  ["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach((k) => (Patched[k] = Native[k]));
  window.WebSocket = Patched;

  // v1.23: X's new Spaces panel opened no WebSocket we could see. Watch (read-only) the other ways a page can
  // talk to a server so the debug dump shows where the Space traffic went: workers, WebRTC data channels, SSE.
  const shortUrl = (u) => {
    try {
      const x = new URL(String(u), location.href);
      const path = x.pathname.split("/").map((seg) => (seg.length > 48 ? seg.slice(0, 8) + "…" : seg)).join("/");
      return (x.origin === location.origin ? "" : x.protocol + "//" + x.host) + path;
    } catch { return String(u || "").split(/[?#]/)[0].slice(0, 120); }
  };
  function wrapCtor(name, onMake) {
    const N = window[name];
    if (typeof N !== "function") return;
    const W = function (a, b) {
      const obj = arguments.length > 1 ? new N(a, b) : new N(a);
      try { onMake(obj, a); } catch { /* never break the page */ }
      return obj;
    };
    W.prototype = N.prototype;
    try { Object.setPrototypeOf(W, N); } catch { /* ignore */ }
    window[name] = W;
  }
  const workerNote = (kind) => (w, url) => {
    const rec = { kind, url: shortUrl(url && url.href ? url.href : url), msgs: 0, shape: null, t: new Date().toISOString() };
    ring(diag.workers, rec, 15);
    const port = kind === "SharedWorker" ? w.port : w;
    if (port && port.addEventListener) port.addEventListener("message", (e) => {
      rec.msgs++;
      const d = e.data;
      if (rec.msgs <= 3 || rec.msgs % 50 === 0) rec.shape = briefShape(d);
      if (typeof d === "string" && state.room) handleFrame(d, false, "worker:" + rec.url);
    });
  };
  wrapCtor("Worker", workerNote("Worker"));
  wrapCtor("SharedWorker", workerNote("SharedWorker"));
  wrapCtor("EventSource", (es, url) => {
    const rec = { url: shortUrl(url), msgs: 0 }; ring(diag.sse, rec, 10);
    es.addEventListener("message", (e) => { rec.msgs++; if (typeof e.data === "string") handleFrame(e.data, false, "sse:" + rec.url); });
  });
  wrapCtor("RTCPeerConnection", (pc) => {
    diag.rtc.pcs++;
    const watchChannel = (ch) => {
      if (!ch) return;
      const rec = { label: String(ch.label || "").slice(0, 60), msgs: 0 }; ring(diag.rtc.channels, rec, 10);
      ch.addEventListener("message", (e) => {
        rec.msgs++;
        const d = e.data;
        if (typeof d === "string") handleFrame(d, false, "rtc:" + rec.label);
        else if (d && d.byteLength != null && typeof TextDecoder !== "undefined") {
          try { const t = new TextDecoder().decode(d); if (/^\s*[{[]/.test(t)) handleFrame(t, false, "rtc:" + rec.label); } catch { /* binary */ }
        }
      });
    };
    pc.addEventListener("datachannel", (e) => watchChannel(e.channel));
    const orig = pc.createDataChannel;
    if (typeof orig === "function") pc.createDataChannel = function () { const ch = orig.apply(this, arguments); try { watchChannel(ch); } catch { /* ignore */ } return ch; };
  });
  // "Copy link" from the Space's share menu hands us its id.
  try {
    const cb = navigator.clipboard;
    if (cb && typeof cb.writeText === "function") {
      const origWrite = cb.writeText.bind(cb);
      cb.writeText = function (text) {
        try { const m = SPACE_LINK.exec(String(text || "")); if (m) { diag.clip++; noteCandidate(m[1], "copied link", { strong: true }); } } catch { /* ignore */ }
        return origWrite.apply(null, arguments);
      };
    }
  } catch { /* ignore */ }

  function joinRoom(r, why, domTitle) {
    if (!r || r === state.room) return;
    dlog("room =", r, "(" + why + ")");
    // moving to another Space: close out the old one so it doesn't stay "live" forever on the dashboard
    if (state.room) post("leave", { room: state.room });
    if (ownChat.cfg && ownChat.cfg.room !== r) ownChat.stop("moved to another Space");
    state.title = null; state.host = null; // never carry the previous Space's title over
    state.room = r; state.count = 0; state.feed = []; state.board = new Map(); state.emojiTotals = new Map(); state.listeners = null;
    give.winner = null; give.history = []; give.error = ""; give.rolling = false; give.rollHandle = null; give.busy = false;
    recentSocket.length = 0; domCounted.length = 0;
    // The tab title is only trusted on that Space's own page; elsewhere it's the profile/post/home you
    // were looking at (or the previous Space, since X updates it late), which was showing up as the title.
    post("join", { room: r, title: urlRoom() === r ? spaceTitle() : (domTitle || null) });
    panel.roomVia = why; panel.joinedRoom = panel.el ? r : null;
    const known = metas.get(r) || (urlRoom() && urlRoom() !== r && metas.get(urlRoom())) || null;
    if (known) { post("meta", { room: r, meta: known }); state.title = known.title; state.host = known.host_handle; }
    else if (domTitle) { state.title = domTitle; state.host = panel.hostHandle || null; }
    if (roster.has(r)) sendRoster(r, r);
    else if (urlRoom() && urlRoom() !== r && roster.has(urlRoom()) && !metas.has(r)) sendRoster(urlRoom(), r);
    // hand over everything we learned before the chat connected
    const names = [...ids].map(([userId, v]) => ({ userId, username: v.username, displayName: v.displayName }));
    if (names.length) post("names", { room: r, names: names.slice(-2000) });
    render();
  }

  function hook(ws, url) {
    const matched = CHAT_URL.test(url);
    dlog("WebSocket opened:", url.slice(0, 200), matched ? "(chat)" : "(other, watching passively)");
    ring(diag.sockets, { url: url.slice(0, 200), chat: matched, t: new Date().toISOString() }, 20);
    const origSend = ws.send;
    ws.send = function (data) {
      try {
        const r = typeof data === "string" && roomFrom(data);
        if (r && (matched || r === urlRoom())) joinRoom(r, "outgoing frame");
        const emoji = typeof data === "string" && state.room && outgoingReaction(data);
        if (emoji) {
          const me = self();
          selfSent.push({ emoji, ts: Date.now() }); if (selfSent.length > 50) selfSent.shift();
          addReaction({ ts: Date.now(), emoji, username: me.username, displayName: me.displayName, userId: me.id }, "self");
          render();
        }
      } catch { /* never break sending */ }
      return origSend.apply(this, arguments);
    };
    if (matched) {
      diag.pageChat = (diag.pageChat || 0) + 1;
      ws.addEventListener("open", () => { state.connected = true; if (ownChat.cfg) ownChat.stop("X opened the chat itself"); ui(); render(); });
      ws.addEventListener("close", () => {
        state.connected = false;
        if (state.room) post("leave", { room: state.room });
        render();
      });
    }
    const onData = (text) => {
      try { handleFrame(text, matched, url); } catch (e) { dlog("frame handler error", e); }
    };
    ws.addEventListener("message", (e) => {
      const d = e.data;
      if (typeof d === "string") return onData(d);
      // binary frames: only worth a look if they decode to JSON
      if (d && typeof Blob !== "undefined" && d instanceof Blob) { d.text().then(onData, () => {}); return; }
      if (d && d.byteLength != null && typeof TextDecoder !== "undefined") {
        try { const t = new TextDecoder().decode(d); if (/^\s*[{[]/.test(t)) onData(t); } catch { /* not text */ }
      }
    });
  }

  function handleFrame(text, matched, url) {
    if (!matched && !state.room) return;                     // some other socket and we aren't in a Space yet
    if (!/^\s*[{[]/.test(text)) return;                       // not JSON
    if (!state.room) {                                       // the join frame was missed: learn the room from the traffic
      const r = roomFrom(text) || urlRoom();
      if (r) joinRoom(r, "incoming frame / url");
    }
    if (!state.room) { noteUnparsed(text, "no room yet", url); return; }
    let events = parseAll(text);
    if (!events.length) events = parseDeepAll(text);
    if (!events.length) { noteUnparsed(text, "no reaction/occupancy in frame", url); return; }
    for (const ev of events) {
      if (ev.kind === "reaction") {
        // if X ever echoes our own reaction back, don't count it twice
        const me = self();
        if (me.id && (ev.r.userId === me.id || (me.username && ev.r.username && ev.r.username.toLowerCase() === me.username.toLowerCase()))) {
          const i = selfSent.findIndex((x) => x.emoji === ev.r.emoji && Date.now() - x.ts < 8000); // both sides already normalized
          if (i >= 0) { selfSent.splice(i, 1); continue; }
        }
        addReaction(ev.r, "socket");
      } else {
        post("occupancy", { room: state.room, ...ev.o });
        state.listeners = ev.o.listeners;
      }
    }
    render();
  }

  // Debug aid: remember frames that produced nothing, so we can see what X actually sends.
  function noteUnparsed(text, why, url) {
    const m = safe(text);
    const p = m && asObj(m.payload);
    const b = p && asObj(p.body);
    const brief = { why, t: new Date().toISOString(), kind: m && m.kind, bodyType: b && b.type, bodyKeys: b ? Object.keys(b).slice(0, 12) : null, raw: text.slice(0, 600) };
    ring(diag.unparsed, brief, 40);
    if (debug) console.log("%c[TappedIn] unparsed frame", "color:#ff4d6d", brief);
  }

  // ---------- X's chat pass: read-only chat from the extension (v1.22) ----------
  // Since October x.com's page no longer opens the Space chat itself, and its security rules block the page from
  // connecting to X's chat servers. X still hands the browser a chat pass (the accessChat reply). The extension's
  // background opens the same read-only chat connection with it and, in parallel, asks X's chat server for new
  // messages every few seconds. Nothing is ever sent into the Space; tokens are never logged or stored.
  const CHAT_ENDPOINT = /^https:\/\/[a-z0-9.-]+\.pscp\.tv\/?$/i;
  function briefShape(v) {
    if (v == null) return v;
    if (typeof v === "string") return /^(https?|wss?):\/\//i.test(v) ? v.split("?")[0].slice(0, 200) : "str(" + v.length + ")";
    if (typeof v !== "object") return v;
    return Array.isArray(v) ? "array(" + v.length + ")" : "{" + Object.keys(v).slice(0, 12).join(",") + "}";
  }
  function onAccessChat(j) {
    try {
      if (!j || typeof j !== "object") return;
      const pick = {};
      for (const [k, v] of Object.entries(j)) if (!/token|key|signature/i.test(k)) pick[k] = briefShape(v);
      diag.chat = { keys: Object.keys(j).slice(0, 20), ...pick };
      const rid = j.room_id || j.roomId || j.room;
      const room = (typeof rid === "string" && /^[A-Za-z0-9_-]{6,40}$/.test(rid)) ? rid : (urlRoom() || state.room);
      if (!room) return;
      // v1.25.4: X also asks for chat passes for other Spaces (sidebar live Spaces, previews). A chat pass for a
      // different Space than the one on screen created phantom rows that were ended a moment later.
      if (previewActive() && !state.room) { dlog("chat pass ignored: still on the Space preview", room); return; }
      if (state.room && room !== state.room && !chatPassIsCurrentSpace(room)) {
        dlog("chat pass ignored: for another Space", room, "current", state.room);
        ring(diag.panelLog, { t: hhmmss(), ev: "ignored chat pass for another Space", room }, 30);
        return;
      }
      if (!state.room && panel.el && !chatPassIsCurrentSpace(room) && chatPassOtherSpace(room)) {
        dlog("chat pass ignored: title belongs to another Space", room);
        return;
      }
      joinRoom(room, "chat pass");
      if (typeof j.access_token === "string" && typeof j.endpoint === "string") ownChat.start(j.endpoint, j.access_token, room);
    } catch { /* ignore */ }
  }

  function chatPassIsCurrentSpace(room) {
    if (urlRoom() === room || carriedPeekId() === room) return true;
    if (panel.hrefRoom === room || panel.fiberRoom === room) return true;
    const m = metas.get(room);
    if (m && m.title && panel.title && titlesMatch(m.title, panel.title)) return true;
    return false;
  }
  function chatPassOtherSpace(room) {
    const m = metas.get(room);
    return !!(m && m.title && panel.title && !titlesMatch(m.title, panel.title));
  }
  function titlesMatch(a, b) {
    const x = norm(a), y = norm(b);
    if (!x || !y) return false;
    return x === y || (Math.min(x.length, y.length) >= 8 && (x.startsWith(y) || y.startsWith(x)));
  }

  const ownChat = {
    cfg: null, timer: null, pollTimer: null, joinedAt: 0, cursor: "", via: "page", fails: 0, rounds: 0, sinceMode: "ms",
    start(endpoint, token, room) {
      if (!CHAT_ENDPOINT.test(endpoint) || !room) { diag.own.status = "skipped: unexpected endpoint"; return; }
      if (this.cfg && this.cfg.room === room) { this.cfg.token = token; post("chatopen", this.cfg); return; }
      this.stop();
      this.cfg = { endpoint, token, room };
      diag.own.status = "asking extension to connect"; diag.own.opens++;
      post("chatopen", this.cfg);
      clearInterval(this.timer);
      this.timer = setInterval(() => { if (this.cfg) post("chatopen", this.cfg); }, 20000); // keeps the background awake
      this.joinedAt = Date.now(); this.cursor = ""; this.via = "page"; this.fails = 0; this.rounds = 0; this.sinceMode = "ms"; diag.poll.since = "ms";
      clearTimeout(this.pollTimer); this.pollTimer = setTimeout(() => this.poll(), 1500);
    },
    async poll() {
      const cfg = this.cfg;
      if (!cfg) return;
      if (diag.own.frames > 0 && /listening/.test(diag.own.status)) { diag.poll.status = "not needed: live connection works"; return; }
      const sinceMs = this.joinedAt - 30000;
      const since = this.sinceMode === "ns" ? sinceMs * 1e6 : this.sinceMode === "s" ? Math.floor(sinceMs / 1000) : sinceMs;
      if (this.via === "background") { post("chatpoll", { ...cfg, cursor: this.cursor, since }); this.pollTimer = setTimeout(() => this.poll(), 3000); return; }
      let delay = 3000;
      try {
        const r = await nativeFetch.call(window, cfg.endpoint.replace(/\/$/, "") + "/chatapi/v1/history", {
          method: "POST", headers: { "content-type": "application/json" }, credentials: "omit",
          body: JSON.stringify({ access_token: cfg.token, cursor: this.cursor, limit: 1000, quick_get: true, since }),
        });
        diag.poll.http = r.status; diag.poll.via = "page";
        const j = await r.json().catch(() => null);
        if (!r.ok || !j) throw new Error("http " + r.status);
        this.fails = 0;
        delay = this.afterPage(j);
      } catch (e) {
        diag.poll.lastError = String((e && e.message) || e).slice(0, 120);
        if (++this.fails >= 2 && this.via === "page") { this.via = "background"; diag.poll.via = "background"; } // blocked cross-site read
      }
      if (this.cfg === cfg) this.pollTimer = setTimeout(() => this.poll(), delay);
    },
    afterPage(j) {
      const info = takeHistory(j);
      const oldCursor = this.cursor;
      if (typeof j.cursor === "string") this.cursor = j.cursor;
      const behind = info.newest && info.newest < this.joinedAt - 60000;
      if (behind && this.rounds === 1 && this.sinceMode !== "none") {
        // the server ignored "since" in this unit: try the next unit, then give up on it and fast-forward
        this.sinceMode = this.sinceMode === "ms" ? "ns" : this.sinceMode === "ns" ? "s" : "none";
        diag.poll.since = this.sinceMode; this.rounds = 0; this.cursor = this.sinceMode === "none" ? this.cursor : "";
        return 100;
      }
      if (behind && this.cursor && this.cursor !== oldCursor && info.count > 0) return 60;
      return 3000;
    },
    stop(why) {
      clearInterval(this.timer); this.timer = null;
      clearTimeout(this.pollTimer); this.pollTimer = null;
      if (this.cfg) post("chatclose", { room: this.cfg.room });
      this.cfg = null;
      if (why) diag.own.status = "stopped: " + why;
    },
  };

  const seenMsgs = new Set();
  function msgKey(m) { try { return typeof m === "string" ? m : (typeof m.payload === "string" ? m.payload : JSON.stringify(m)); } catch { return null; } }
  function firstTime(k) {
    if (!k) return true;
    if (seenMsgs.has(k)) return false;
    seenMsgs.add(k); if (seenMsgs.size > 20000) seenMsgs.clear();
    return true;
  }
  function msgTime(m) { // ms, or null
    try {
      const p = asObj(m.payload) || m; const b = asObj(p && p.body) || {};
      const t = Number(b.timestamp || p.timestamp || m.timestamp || 0);
      return !t ? null : t > 1e14 ? Math.round(t / 1e6) : t > 1e11 ? t : t * 1000;
    } catch { return null; }
  }
  // Count only what happened after you joined; report how far along the history we are.
  function takeHistory(j) {
    const list = Array.isArray(j) ? j : (j && (j.messages || j.Messages || j.events)) || [];
    if (!diag.poll.keys && j) diag.poll.keys = Array.isArray(j) ? ["(array)"] : Object.keys(j).slice(0, 12);
    diag.poll.total += list.length;
    ownChat.rounds++; diag.poll.rounds++;
    const cutoff = (ownChat.joinedAt || 0) - 30000;
    let newest = 0;
    for (const m of list) {
      if (!m) continue;
      const t = msgTime(m);
      if (t && t > newest) newest = t;
      if (!firstTime(msgKey(m))) continue;
      if (t && t < cutoff) { diag.poll.old++; continue; }
      diag.poll.kept++;
      if (!state.connected) { state.connected = true; render(); }
      handleFrame(typeof m === "string" ? m : JSON.stringify(m), true, "chat history");
    }
    return { newest, count: list.length };
  }
  function onChatMessage(type, data) {
    if (type === "chatstatus") { diag.own.status = String(data || "").slice(0, 160); return; }
    if (!ownChat.cfg) return;
    if (type === "chatframe") {
      const t = String(data || ""); const m = safe(t);
      if (!firstTime(m ? msgKey(m) : t)) return;
      diag.own.frames++;
      if (!state.connected) { state.connected = true; render(); }
      handleFrame(t, true, "own chat");
      return;
    }
    if (type === "chathistory") {
      const d = data || {};
      diag.poll.http = d.status; if (d.error) diag.poll.lastError = String(d.error).slice(0, 120);
      if (d.json) { const wait = ownChat.afterPage(d.json); if (wait < 3000) { clearTimeout(ownChat.pollTimer); ownChat.pollTimer = setTimeout(() => ownChat.poll(), wait); } }
    }
  }

  // Fallback parser: dig through nested JSON for a reaction-shaped object, including X's newer live chat shape
  // ({ chat_type: 2, message: "🔥" } with nested user info). Only used when the normal parser finds nothing.
  const EMOJI_ISH = /[^\x00-\x7F]/;
  function personOf(x) {
    if (!x || typeof x !== "object") return null;
    const r = (x.user_results && x.user_results.result) || (x.user && x.user.user_results && x.user.user_results.result) || null;
    const cand = [x.twitter_username, x.username, x.screen_name, x.handle, x.twitter_screen_name, r && r.core && r.core.screen_name, r && r.legacy && r.legacy.screen_name];
    const username = cand.find((v) => typeof v === "string" && HANDLE.test(v)) || null;
    const displayName = x.display_name || x.displayName || (typeof x.name === "string" ? x.name : null) || (r && ((r.core && r.core.name) || (r.legacy && r.legacy.name))) || null;
    const id = x.twitter_id || x.rest_id || x.user_id || x.userId || x.id_str || (r && r.rest_id) || null;
    return (username || id) ? { username, displayName, id: id != null ? String(id) : null } : null;
  }
  function parseDeepAll(raw) {
    let found = null, emoji = null, sender = null, occ = null, budget = 600;
    (function walk(o, depth, from) {
      if (found || depth > 8 || --budget < 0) return;
      if (typeof o === "string") { if (o.length > 1 && (o[0] === "{" || o[0] === "[")) walk(safe(o), depth + 1, from); return; }
      if (!o || typeof o !== "object") return;
      const here = personOf(o.sender) || personOf(o.user) || personOf(o.author) || personOf(o.from) || (o.user_results ? personOf(o) : null);
      const snd = here || from;
      if (!occ && typeof o.occupancy === "number") occ = o;
      if ((o.type === 2 || o.type === "2") && typeof o.body === "string" && o.body.length <= 32 && EMOJI_ISH.test(o.body)) { found = o; emoji = o.body; sender = snd || personOf(o); return; }
      const ct = o.chat_type != null ? o.chat_type : o.chatType;
      const text = typeof o.message === "string" ? o.message : typeof o.text === "string" ? o.text : typeof o.body === "string" ? o.body : null;
      if ((ct === 2 || ct === "2" || ct === "Reaction" || ct === "REACTION") && text && text.length <= 32 && EMOJI_ISH.test(text)) { found = o; emoji = text; sender = snd || personOf(o); return; }
      for (const k in o) walk(o[k], depth + 1, snd);
    })(safe(raw) || raw, 0, null);
    if (found) {
      const norm = normalizeEmoji(String(emoji).trim());
      if (!norm && !hasEmoji(String(emoji))) return [];
      const s = sender || {};
      if (s.username && s.id) remember(s.id, s.username, s.displayName);
      const known = lookup(s.id, found.remoteID, found.twitter_id, found.user_id);
      return [{ kind: "reaction", r: {
        ts: Date.now(),
        emoji: norm || String(emoji).slice(0, 32),
        username: s.username || (typeof found.username === "string" && HANDLE.test(found.username) ? found.username : null) || (known && known.username) || null,
        displayName: s.displayName || found.displayName || (known && known.displayName) || null,
        userId: String(s.id || found.remoteID || found.twitter_id || found.user_id || "") || null,
      } }];
    }
    if (occ) return [{ kind: "occupancy", o: { ts: Date.now(), listeners: occ.occupancy, total: occ.total_participants || null } }];
    return [];
  }

  // ---------- adding / removing reactions (panel state + dashboard sync) ----------
  const recentSocket = [];  // last socket reactions, used to de-duplicate the DOM fallback
  const domCounted = [];    // reactions the DOM fallback counted, in case the socket one shows up late
  let lastSocketReaction = 0;
  const keyOf = (r) => (r.username ? r.username.toLowerCase() : r.userId ? "id:" + r.userId : "unknown");
  const sameWho = (a, b) => {
    if (a.username && b.username) return a.username.toLowerCase() === b.username.toLowerCase();
    if (a.userId && b.userId) return a.userId === b.userId;
    return true; // one side doesn't know who: don't let that stop a match
  };

  function removeReaction(r) {
    const i = state.feed.indexOf(r);
    if (i >= 0) state.feed.splice(i, 1);
    const b = state.board.get(keyOf(r));
    if (b) { b.total--; b.emojis[r.emoji] = (b.emojis[r.emoji] || 1) - 1; if (!b.emojis[r.emoji]) delete b.emojis[r.emoji]; if (b.total <= 0) state.board.delete(keyOf(r)); }
    const n = (state.emojiTotals.get(r.emoji) || 1) - 1;
    if (n > 0) state.emojiTotals.set(r.emoji, n); else state.emojiTotals.delete(r.emoji);
    state.count = Math.max(0, state.count - 1);
  }

  function mergeEmojiKeys() {
    const foldObj = (dict) => {
      const next = {};
      for (const [k, n] of Object.entries(dict || {})) {
        const c = normalizeEmoji(k) || k;
        next[c] = (next[c] || 0) + n;
      }
      return next;
    };
    const nextMap = new Map();
    for (const [k, n] of state.emojiTotals) {
      const c = normalizeEmoji(k) || k;
      nextMap.set(c, (nextMap.get(c) || 0) + n);
    }
    state.emojiTotals = nextMap;
    for (const u of state.board.values()) u.emojis = foldObj(u.emojis);
    for (const row of state.feed) { const c = normalizeEmoji(row.emoji); if (c) row.emoji = c; }
  }

  function addReaction(r, src) {
    src = src || "socket";
    r.emoji = normalizeEmoji(r.emoji) || r.emoji;
    mergeEmojiKeys();
    const now = Date.now();
    if (src === "socket" || src === "self") {
      if (src === "socket") lastSocketReaction = now;
      ring(recentSocket, { r, t: now }, 60);
      // a DOM-detected copy of this same reaction may already be counted: the socket one wins
      for (let i = domCounted.length - 1; i >= 0; i--) {
        const d = domCounted[i];
        if (now - d.t > 6000) { domCounted.splice(i, 1); continue; }
        if (d.r.emoji === r.emoji && sameWho(d.r, r)) { removeReaction(d.r); domCounted.splice(i, 1); dlog("replaced DOM-detected copy with socket event", r.emoji); break; }
      }
      post("reaction", { room: state.room, ...r });
    } else {
      r.dom = true;
      domCounted.push({ r, t: now });
      // v1.25: on-screen reactions now sync too. In the new Spaces UI they are the only reactions we see.
      // Wait out the window in which a chat event for the same reaction could replace this one, so it isn't saved twice.
      setTimeout(() => {
        try {
          if (!domCounted.some((d) => d.r === r)) return; // replaced by the chat event, which was sent instead
          const room = state.room || urlRoom();
          if (!room) { ring(diag.domLog, { t: hhmmss(), emoji: r.emoji, why: "not synced: Space id unknown" }, 40); return; }
          post("reaction", { room, ts: r.ts, emoji: r.emoji, username: r.username || null, displayName: r.displayName || null, userId: r.userId || null, src: "screen" });
          diag.domStats.synced = (diag.domStats.synced || 0) + 1;
        } catch { /* ignore */ }
      }, 6500);
    }
    state.count++;
    state.feed.unshift(r); if (state.feed.length > 150) state.feed.pop();
    const key = keyOf(r);
    const b = state.board.get(key) || { ...r, total: 0, emojis: {} }; b.total++; b.emojis[r.emoji] = (b.emojis[r.emoji] || 0) + 1; state.board.set(key, b);
    state.emojiTotals.set(r.emoji, (state.emojiTotals.get(r.emoji) || 0) + 1);
  }

  // ---------- DOM fallback ----------
  // If the socket parse yields nothing (X changed the frames, moved the transport, or runs chat in a worker we can't
  // see), watch the page for the floating reaction emoji instead. Panel-only, de-duplicated against socket events.
  const DOM_EXCLUDE = "article, [data-testid=\"tweet\"], [data-testid=\"tweetText\"], [data-testid=\"UserName\"], [data-testid=\"User-Name\"], [data-testid=\"UserDescription\"], textarea, input, [contenteditable=\"true\"], [role=\"textbox\"], h1, h2, h3, nav, [data-tappedin]";
  const DOM_RESERVED = new Set(["i", "home", "explore", "notifications", "messages", "search", "settings", "compose", "intent", "share", "hashtag", "login", "logout", "signup", "tos", "privacy", "about", "jobs", "download", "account", "lists", "bookmarks", "communities", "premium", "verified"]);
  const domSeen = new WeakMap();
  const domRecent = {};
  const DOM_WAIT_MS = 1800;   // wait for the socket event of the same reaction before trusting the DOM one
  const socketHealthy = () => Date.now() - lastSocketReaction < 30000;

  // URL may stay on /home: Spaces often open as a dock overlay without navigating to /i/spaces/<id>.
  const SPACE_UI_SEL = [
    '[data-testid="SpaceDock"]',
    '[data-testid*="SpaceDock" i]',
    '[data-testid*="spaceDock"]',
    '[data-testid="space"]',
    '[data-testid^="SpaceParticipant"]',
    '[data-testid*="AudioSpace"]',
    '[data-testid="audioSpaceDock"]',
    '[data-testid="VoiceNavBar"]',
  ].join(",");
  function spaceUiPresent() {
    try { return !!(document.body && document.querySelector(SPACE_UI_SEL)); } catch { return false; }
  }
  // ---------- v1.23: X's new Spaces panel (rolled out Dec 2026) ----------
  // The Space now opens as a floating panel on top of x.com/home: the address never changes, there are no
  // Space test ids, and the page opens no chat socket we can see. So we recognise the panel by what a person
  // sees (a "Leave"/"End" button next to "Request to speak" / "N listening" / Host labels), and learn the
  // Space id from X's own Space lookups, links inside the panel, or a copied Space link.
  const SPACE_LINK = /\/i\/(?:spaces|broadcasts)\/([A-Za-z0-9]{8,20})/;
  const LEAVE_RE = /^(leave|leave space|leave quietly|end|end space|end this space)$/i;
  const PANEL_TEXT_RE = /request to speak|[\d.,]+\s*[KkMm]?\s+listening\b|\bco-?host\b|\bspeakers?\b|\blistening\b/i;
  const LISTEN_RE = /([\d][\d.,]*)\s*([KkMm])?\s+(?:(?:others?|other)\s+)?listening\b|([\d][\d.,]*)\s*([KkMm])?\s+(?:others?\s+)?listeners\b/i;
  const panel = { el: null, at: 0, seenAt: 0, goneAt: 0, reasons: [], title: null, hostName: null, hostHandle: null, listeners: null, hrefRoom: null,
    leaveClicked: 0, fiberRoom: null, roomVia: null, joinedRoom: null, lastOcc: null, ended: [] };
  const candidates = new Map(); // id -> { id, src: [..], t, title, state, strong }
  function noteCandidate(id, src, extra) {
    if (!id || !/^[A-Za-z0-9]{8,20}$/.test(String(id))) return;
    id = String(id);
    const c = candidates.get(id) || { id, src: [], t: Date.now(), first: Date.now(), title: null, state: null, strong: false };
    if (!c.src.includes(src)) c.src.push(src);
    c.t = Date.now();
    if (extra) { if (extra.title) c.title = extra.title; if (extra.state) c.state = extra.state; if (extra.host) c.host = extra.host; if (extra.strong) c.strong = true; }
    candidates.delete(id); candidates.set(id, c);
    panelCheckedAt = 0; // look again on the next check
    if (candidates.size > 60) candidates.delete(candidates.keys().next().value);
  }
  const GQL_OP = /\/graphql\/[^/?#]+\/([A-Za-z0-9_]+)/;
  const spaceOpUrl = (url) => { const m = GQL_OP.exec(url || ""); return !!m && /space|broadcast|audio|periscope|live/i.test(m[1]); };
  const PSCP_URL = /live_video_stream|proxsee|pscp\.tv|periscope|accessChat|\/broadcasts?\b|\/spaces?\b/i;
  function noteRequest(url, how) {
    if (!url) return;
    try {
      ring(diag.reqs, (how === "xhr" ? "xhr " : "") + shortUrl(url), 60);
      const op = GQL_OP.exec(url);
      if (op && Object.keys(diag.ops).length < 150) diag.ops[op[1]] = (diag.ops[op[1]] || 0) + 1; // GraphQL operation names only
      if (PSCP_URL.test(url) && !/AudioSpace/i.test(url)) {
        const q = /[?&](?:broadcast_id|space_id|room_id|room|media_key|id)=([A-Za-z0-9]{8,20})(?:&|$)/.exec(url) || /\/(?:broadcasts?|spaces?|rooms?)\/([A-Za-z0-9]{8,20})(?:[/?#]|$)/.exec(url);
        if (q) noteCandidate(q[1], "pscp request");
      }
      if (/AudioSpace|Broadcast|\/spaces?\b/i.test(url)) {
        let q = url; try { q = decodeURIComponent(url); } catch { /* keep raw */ }
        const m = /"(?:id|space_id|rest_id|broadcast_id)"\s*:\s*"([A-Za-z0-9]{8,20})"/.exec(q) || SPACE_LINK.exec(q);
        if (m) noteCandidate(m[1], "request");
      }
    } catch { /* ignore */ }
  }
  // Visible words with a space between elements (textContent glues "Speaker" and "542 listening" together).
  function spacedText(el, cap) {
    let out = "", n;
    const w = document.createTreeWalker(el, 4, null);
    while ((n = w.nextNode())) { out += n.nodeValue + " "; if (out.length > (cap || 12000)) break; }
    return out.replace(/\s+/g, " ");
  }
  const noLayout = () => { try { return !document.documentElement.getClientRects().length; } catch { return true; } };
  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest("[hidden],[aria-hidden=\"true\"],[data-tappedin]")) return false;
    if (noLayout()) return true; // test DOMs have no layout
    try { if (!el.getClientRects().length) return false; const cs = getComputedStyle(el); return cs.visibility !== "hidden" && cs.display !== "none"; } catch { return true; }
  }
  const labelOf = (el) => ((el.getAttribute && el.getAttribute("aria-label")) || el.textContent || "").replace(/\s+/g, " ").trim();
  function findPanel() {
    const reasons = [];
    if (!document.body) return { el: null, reasons };
    const buttons = document.body.querySelectorAll("button, [role=\"button\"], a[role=\"link\"]");
    const tryClimb = (start, why, need) => {
      let el = start.parentElement;
      for (let i = 0; el && i < 14 && el !== document.body; i++, el = el.parentElement) {
        if ((el.textContent || "").length > 12000) break; // walked out into the page
        const t = spacedText(el);
        if (need.test(t)) { reasons.push(why); return el; }
      }
      return null;
    };
    let found = null;
    for (const b of buttons) {
      if (b.closest("[data-tappedin]")) continue;
      const txt = (b.textContent || "").replace(/\s+/g, " ").trim(), aria = (b.getAttribute("aria-label") || "").trim();
      if (LEAVE_RE.test(txt) || LEAVE_RE.test(aria)) {
        if (!visible(b)) continue;
        found = tryClimb(b, "leave button + space text", PANEL_TEXT_RE);
        if (found) break;
      }
    }
    if (!found) {
      for (const b of buttons) {
        if (b.closest("[data-tappedin]")) continue;
        if (/^request to speak$/i.test(labelOf(b)) && visible(b)) { found = tryClimb(b, "request to speak + listening", /listening|\blive\b/i); if (found) break; }
      }
    }
    if (!found && spaceUiPresent()) { found = document.querySelector(SPACE_UI_SEL); reasons.push("space test id"); }
    return { el: found, reasons };
  }
  function leafTexts(root, max) {
    const out = [];
    const w = document.createTreeWalker(root, 4, null);
    let n;
    while ((n = w.nextNode()) && out.length < (max || 250)) {
      const t = n.nodeValue.replace(/\s+/g, " ").trim();
      if (t && n.parentElement && !n.parentElement.closest("button, [role=\"button\"]")) out.push({ t, el: n.parentElement });
      else if (t && n.parentElement) out.push({ t, el: n.parentElement, inButton: true });
    }
    return out;
  }
  const SKIP_TITLE = /^(live|leave|end|request to speak|host|co-?host|speaker|speakers|listening|shared by.*|\d[\d.,]*\s*[KkMm]?(\s+listening)?|·|•)$/i;
  function readPanel(el) {
    const leaves = leafTexts(el);
    let title = null;
    const head = el.querySelector("h1, h2, h3, [role=\"heading\"]");
    if (head && head.textContent.trim() && !SKIP_TITLE.test(head.textContent.trim())) title = head.textContent.replace(/\s+/g, " ").trim();
    if (!title) {
      const li = leaves.findIndex((x) => /^live$/i.test(x.t));
      const from = li >= 0 ? li + 1 : 0;
      const hit = leaves.slice(from).find((x) => !x.inButton && x.t.length >= 2 && !SKIP_TITLE.test(x.t));
      if (hit) title = hit.t;
    }
    let hostName = null, hostHandle = null;
    const hostLeaf = leaves.find((x) => /^host$/i.test(x.t));
    if (hostLeaf) {
      let box = hostLeaf.el;
      for (let i = 0; box && i < 5 && box !== el; i++, box = box.parentElement) {
        const names = leafTexts(box, 10).filter((x) => !/^host$/i.test(x.t) && !SKIP_TITLE.test(x.t));
        if (names.length) {
          hostName = names[0].t.slice(0, 80);
          const a = box.querySelector("a[href]");
          hostHandle = a ? handleFromHref(a.getAttribute("href")) : null;
          if (!hostHandle) { const img = box.querySelector("img[alt]"); const alt = img && img.getAttribute("alt"); if (alt && /^@?[A-Za-z0-9_]{1,15}$/.test(alt)) hostHandle = alt.replace(/^@/, ""); }
          break;
        }
      }
    }
    let listeners = null;
    let lm = LISTEN_RE.exec(spacedText(el));
    if (!lm) { const rootEl = panelRootOf(el); if (rootEl && rootEl !== el) lm = LISTEN_RE.exec(spacedText(rootEl)); }
    if (lm) {
      const num1 = lm[1] != null ? lm[1] : lm[3], suf = lm[1] != null ? lm[2] : lm[4];
      let n = Number(String(num1).replace(/,/g, ""));
      if (suf) n = Math.round(n * (/k/i.test(suf) ? 1e3 : 1e6));
      if (isFinite(n)) listeners = n;
    }
    let hrefRoom = null;
    for (const a of el.querySelectorAll("[href], [data-href], [data-url]")) {
      const v = a.getAttribute("href") || a.getAttribute("data-href") || a.getAttribute("data-url") || "";
      const m = SPACE_LINK.exec(v); if (m) { hrefRoom = m[1]; break; }
    }
    if (!hrefRoom) { const m = SPACE_LINK.exec(el.innerHTML || ""); if (m) hrefRoom = m[1]; }
    return { title: title ? title.slice(0, 200) : null, hostName, hostHandle, listeners, hrefRoom };
  }
  const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").replace(/[…\.]+$/, "").trim();
  function pickRoom() {
    if (panel.hrefRoom) return { id: panel.hrefRoom, why: "link in the Space panel" };
    if (panel.fiberRoom) return { id: panel.fiberRoom, why: "React data in the Space panel" };
    const now = Date.now();
    const strong = [...candidates.values()].filter((c) => c.strong && now - c.t < 120000 && c.t >= panel.seenAt - 30000);
    if (strong.length) return { id: strong[strong.length - 1].id, why: "copied Space link" };
    if (panel.title) {
      const want = norm(panel.title);
      const hits = [...new Set([...candidates.values()].filter((c) => c.title && (norm(c.title) === want || (want.length >= 8 && norm(c.title).startsWith(want)))).map((c) => c.id))];
      if (hits.length === 1) return { id: hits[0], why: "title matched X's Space info" };
    }
    // Only Space looked up right when the panel opened (X looks up the Space you join). Weaker, so it needs to be the only one.
    const near = [...candidates.values()].filter((c) => c.first >= panel.seenAt - 15000 && c.first <= panel.seenAt + 20000 && (!c.state || /running|live/i.test(c.state)));
    if (near.length === 1 && !(panel.title && near[0].title && norm(near[0].title) !== norm(panel.title))) return { id: near[0].id, why: "only Space looked up when the panel opened" };
    return null;
  }
  let panelCheckedAt = 0;
  function panelTick(force) {
    const now = Date.now();
    if (!force && now - panelCheckedAt < 400) return;
    panelCheckedAt = now;
    const { el, reasons } = findPanel();
    panel.reasons = reasons;
    if (el) {
      if (!panel.el) { panel.seenAt = now; dlog("Space panel found:", reasons.join(", ")); ring(diag.panelLog, { t: hhmmss(), ev: "panel found", why: reasons.join(", ") }, 30); }
      else if (panel.goneAt) ring(diag.panelLog, { t: hhmmss(), ev: "panel back" }, 30);
      panel.minimized = false;
      if (state.room && !panel.joinedRoom) panel.joinedRoom = state.room;
      panel.el = el; panel.at = now; panel.goneAt = 0;
      const info = readPanel(el);
      Object.assign(panel, info);
      if (!state.room && !urlRoom() && !panel.hrefRoom && !panel.fiberRoom && now - fiberAt > 2500) { fiberAt = now; try { fiberScan(); } catch (e) { dlog("fiber scan error", e); } }
      if (!state.room && !urlRoom() && !previewActive()) {
        let pick = (carriedPeekId() ? { id: carriedPeekId(), why: "Space id from the preview link" } : null) || pickRoom();
        if (pick && pick.why !== "Space id from the preview link" && chatPassOtherSpace(pick.id) && panel.hrefRoom !== pick.id) {
          dlog("Space id skipped: its title is a different Space", pick.id, pick.why); pick = null;
        }
        if (pick) { joinRoom(pick.id, pick.why, panel.title); preview.id = null; }
      } else if (state.room && !state.title && panel.title && !metas.has(state.room)) { state.title = panel.title; state.host = panel.hostHandle || state.host; render(); }
      // v1.25.4: the panel's "N listening" is saved even while our own chat connection delivers reactions
      // (that connection doesn't carry listener counts, so occupancy stayed empty and peak stayed 0).
      if (state.room && panel.listeners != null && !state.connected && !previewActive()
          && (panel.listeners !== panel.lastOcc || now - (panel.lastOccAt || 0) > 60000)) {
        panel.lastOcc = panel.listeners; panel.lastOccAt = now; state.listeners = panel.listeners;
        post("occupancy", { room: state.room, ts: now, listeners: panel.listeners, total: null });
        render();
      }
      return;
    }
    if (!panel.el) return;
    // the panel is gone: you left (or X swapped it out). Give X a moment to re-render before calling it ended.
    if (!panel.goneAt) { panel.goneAt = now; ring(diag.panelLog, { t: hhmmss(), ev: "panel gone" }, 30); }
    const grace = panel.leaveClicked && now - panel.leaveClicked < 15000 ? 1200 : 8000;
    if (now - panel.goneAt < grace) return;
    if (minimizedDockPresent()) { panel.minimized = true; return; }
    const room = state.room;
    panel.el = null; panel.goneAt = 0; panel.hrefRoom = null; panel.fiberRoom = null; diag.fiber.runs = 0; panel.lastOcc = null; panel.leaveClicked = 0;
    if (room && room === panel.joinedRoom && !urlRoom()) {
      dlog("Space panel closed, ending", room);
      ring(panel.ended, { room, t: new Date().toISOString() }, 5);
      ring(diag.panelLog, { t: hhmmss(), ev: "Space ended: panel gone" }, 30);
      post("leave", { room });
      if (ownChat.cfg) ownChat.stop("left the Space");
      state.room = null; state.connected = false; state.title = null; state.host = null; state.listeners = null; panel.joinedRoom = null;
    }
    render();
  }
  // Minimising the panel leaves a small bar with the Space's title; that is not leaving.
  function audioPlaying() {
    try { return [...document.querySelectorAll("audio, video")].some((m) => !m.paused && !m.ended && m.readyState > 0); } catch { return false; }
  }
  function minimizedDockPresent() {
    if (audioPlaying()) return true; // X's Space audio is still playing: you haven't left
    const want = norm(panel.title);
    if (!want || want.length < 3 || !document.body) return false;
    const els = document.body.querySelectorAll("div, span");
    let k = 0;
    for (const el of els) {
      if (++k > 6000) break;
      if (el.childElementCount > 2 || el.closest("article, [data-tappedin], nav, [data-testid=\"primaryColumn\"]")) continue;
      if (norm(el.textContent) === want && visible(el)) return true;
    }
    return false;
  }
  // ---------- v1.24: where is the Space id? Read-only look at the data React gave the panel ----------
  const FIBER_SKIP = new Set(["stateNode", "_owner", "return", "child", "sibling", "alternate", "ref", "_debugOwner", "_debugSource", "_store", "updateQueue", "dependencies", "_reactInternals", "__proto__"]);
  const SECRETISH = /token|secret|auth|cookie|csrf|password|bearer|signature/i;
  const SPACE_ID = /^[0-9][A-Za-z0-9]{12}$/;
  const STRONG_KEY = /broadcast|space|audio|media_?key|room/i;
  function fiberKey(el, prefix) { try { for (const k of Object.keys(el)) if (k.startsWith(prefix)) return k; } catch { /* ignore */ } return null; }
  function scanProps(root, label, ctx) {
    const stack = [[root, label, 0]];
    while (stack.length && ctx.nodes < ctx.max) {
      const [o, path, depth] = stack.pop();
      ctx.nodes++;
      if (!o || typeof o !== "object" || ctx.seen.has(o)) continue;
      ctx.seen.add(o);
      if (typeof o.nodeType === "number" || (typeof Window !== "undefined" && o instanceof Window)) continue;
      const isArr = Array.isArray(o);
      let keys; try { keys = Object.keys(o); } catch { continue; }
      if (!isArr && ctx.title && typeof o.title === "string" && norm(o.title) === ctx.title) {
        for (const k of ["rest_id", "id", "broadcast_id", "broadcastId", "space_id", "spaceId"]) if (typeof o[k] === "string" && SPACE_ID.test(o[k])) ctx.found.push({ id: o[k], path: path + "." + k, strong: true, how: "title" });
      }
      for (const k of keys.slice(0, 60)) {
        if (FIBER_SKIP.has(k) || (!isArr && SECRETISH.test(k))) continue;
        let v; try { v = o[k]; } catch { continue; }
        if (typeof v === "string") {
          if (v.length > 400) continue;
          const m = SPACE_LINK.exec(v);
          if (m) { ctx.found.push({ id: m[1], path: path + "." + k, strong: true, how: "link" }); continue; }
          if (SPACE_ID.test(v) && /[A-Za-z]/.test(v) && (/^(?:id|rest_id|restId|key)$/i.test(k) || STRONG_KEY.test(k))) ctx.found.push({ id: v, path: path + "." + k, strong: STRONG_KEY.test(k) && !/^(?:id|rest_id|restId)$/i.test(k), how: "key" });
        } else if (v && typeof v === "object" && depth < 6 && typeof v.nodeType !== "number") stack.push([v, path + "." + (isArr ? "[]" : k), depth + 1]);
      }
    }
  }
  let fiberAt = 0;
  function fiberScan() {
    const f = diag.fiber;
    if (!panel.el || f.runs >= 60) return;
    f.runs++;
    const ctx = { nodes: 0, max: 6000, seen: new WeakSet(), found: [], title: panel.title ? norm(panel.title) : null };
    const els = [];
    let a = panel.el;
    for (let i = 0; a && a !== document.documentElement && i < 9; i++, a = a.parentElement) els.push(a);
    try { els.push(...[...panel.el.querySelectorAll("button, [role=\"button\"], a")].slice(0, 16)); } catch { /* ignore */ }
    const keys = new Set();
    for (const el of els) {
      const fk = fiberKey(el, "__reactFiber$"), pk = fiberKey(el, "__reactProps$");
      if (pk) { try { scanProps(el[pk], "props", ctx); if (el === panel.el) Object.keys(el[pk]).slice(0, 30).forEach((k) => keys.add(k)); } catch { /* ignore */ } }
      if (!fk) continue;
      f.fibers++;
      let fib = el[fk];
      for (let i = 0; fib && i < 10 && ctx.nodes < ctx.max; i++, fib = fib.return) {
        try {
          if (fib.memoizedProps) { scanProps(fib.memoizedProps, "fiber" + i, ctx); if (i < 3) Object.keys(fib.memoizedProps).slice(0, 20).forEach((k) => keys.add(k)); }
          let st = fib.memoizedState;
          for (let j = 0; st && typeof st === "object" && j < 8; j++, st = st.next) if (st.memoizedState && typeof st.memoizedState === "object") scanProps(st.memoizedState, "hook" + i + "." + j, ctx);
        } catch { /* ignore */ }
      }
    }
    f.nodes += ctx.nodes;
    f.propKeys = [...new Set([...f.propKeys, ...keys])].filter((k) => !SECRETISH.test(k)).slice(0, 60);
    for (const hit of ctx.found) {
      const item = { id: hit.id, path: hit.path.slice(0, 80), how: hit.how };
      const list = hit.strong ? f.strong : f.weak;
      if (!list.some((x) => x.id === item.id)) { list.push(item); if (list.length > 12) list.shift(); }
      if (hit.strong) { noteCandidate(hit.id, "react data", { strong: false }); if (!panel.fiberRoom) panel.fiberRoom = hit.id; }
    }
  }

  // ---------- v1.24: keep our own panel on screen ----------
  let lastDialogs = -1;
  function promoteToTop() {
    try {
      if (!root || typeof root.showPopover !== "function") return;
      try { root.hidePopover(); } catch { /* not open */ }
      root.showPopover();
      diag.health.promotes++;
    } catch { /* ignore */ }
  }
  function panelHealth() {
    if (!root || !root.isConnected) return;
    try {
      const dialogs = document.querySelectorAll("dialog[open], [aria-modal=\"true\"]").length;
      if (dialogs !== lastDialogs) { if (lastDialogs !== -1 && dialogs > lastDialogs) promoteToTop(); lastDialogs = dialogs; } // a dialog opened after us would cover us
      if (noLayout()) return;
      const cs = getComputedStyle(root);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.1) {
        root.style.setProperty("display", "flex", "important"); root.style.setProperty("visibility", "visible", "important"); root.style.setProperty("opacity", "1", "important");
        diag.health.repairs++;
      }
      const r = root.getBoundingClientRect();
      const off = r.width < 2 || r.height < 2 || r.right < 12 || r.bottom < 12 || r.left > vw() - 12 || r.top > vh() - 12;
      if (off && diag.health.repairs < 30) { pos = null; size = null; savePos(); saveSize(); applyPos(); diag.health.repairs++; }
    } catch { /* ignore */ }
  }
  function panelPresent() { panelTick(!!(panel.el && !panel.el.isConnected)); return !!panel.el && !panel.goneAt; }
  function spaceDetected() {
    if (previewActive() && !state.room && !state.connected) return false;
    return !!(state.connected || state.room || urlRoom() || panelPresent());
  }
  function detectInfo() {
    panelTick(true);
    const testids = new Set();
    try { for (const el of document.querySelectorAll("[data-testid]")) { const t = el.getAttribute("data-testid"); if (/space|audio|dock|broadcast|live|listen|speak/i.test(t)) testids.add(t); if (testids.size >= 40) break; } } catch { /* ignore */ }
    const leaveAreas = [];
    try {
      for (const b of document.querySelectorAll("button, [role=\"button\"]")) {
        if (b.closest("[data-tappedin]") || !LEAVE_RE.test(labelOf(b))) continue;
        let box = b; for (let i = 0; i < 6 && box.parentElement && box.parentElement !== document.body; i++) box = box.parentElement;
        const labels = [...box.querySelectorAll("[aria-label], [role], [data-testid]")].slice(0, 60).map((e) => [e.tagName.toLowerCase(), e.getAttribute("role"), e.getAttribute("data-testid"), (e.getAttribute("aria-label") || "").slice(0, 60)].filter(Boolean).join(":"));
        leaveAreas.push({ visible: visible(b), text: labelOf(b).slice(0, 30), labels: [...new Set(labels)].slice(0, 40) });
        if (leaveAreas.length >= 3) break;
      }
    } catch { /* ignore */ }
    const iframes = [];
    try { for (const f of document.querySelectorAll("iframe")) iframes.push(shortUrl(f.getAttribute("src") || "about:blank")); } catch { /* ignore */ }
    return {
      panel: !!panel.el, reasons: panel.reasons, roomVia: panel.roomVia, title: panel.title, hostName: panel.hostName, hostHandle: panel.hostHandle,
      listeners: panel.listeners, hrefRoom: panel.hrefRoom, ended: panel.ended,
      candidates: [...candidates.values()].slice(-15).map((c) => ({ id: c.id, src: c.src, title: c.title, state: c.state, agoS: Math.round((Date.now() - c.t) / 1000) })),
      testids: [...testids], leaveAreas, iframes: iframes.slice(0, 10),
    };
  }
  // A click on the panel's Leave / End button: end the Space as soon as the panel goes away.
  try {
    document.addEventListener("click", (e) => {
      try {
        const b = e.target && e.target.closest && e.target.closest("button, [role=\"button\"]");
        if (b && panel.el && panel.el.contains(b) && LEAVE_RE.test(labelOf(b))) { panel.leaveClicked = Date.now(); setTimeout(() => panelTick(true), 1500); }
      } catch { /* ignore */ }
    }, true);
  } catch { /* ignore */ }
  function inSpaceContext() { return spaceDetected() && !previewActive(); }
  function handleFromHref(href) {
    const m = /^(?:https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com)?\/([A-Za-z0-9_]{1,15})\/?(?:[?#].*)?$/.exec(href || "");
    return m && !DOM_RESERVED.has(m[1].toLowerCase()) ? m[1] : null;
  }
  function handlesIn(node) {
    const out = new Set();
    const t = node.getAttribute && node.getAttribute("data-testid");
    if (t && t.indexOf("UserAvatar-Container-") === 0) out.add(t.slice(21));
    if (node.tagName === "A") { const h = handleFromHref(node.getAttribute("href")); if (h) out.add(h); }
    node.querySelectorAll("[data-testid^=\"UserAvatar-Container-\"]").forEach((e) => out.add(e.getAttribute("data-testid").slice(21)));
    node.querySelectorAll("a[href]").forEach((a) => { const h = handleFromHref(a.getAttribute("href")); if (h) out.add(h); });
    return [...out].filter((h) => HANDLE.test(h));
  }
  function domWho(el) {
    let n = el;
    for (let i = 0; n && n !== document.documentElement && i <= 12; i++, n = n.parentElement) {
      const hs = handlesIn(n);
      if (hs.length === 1) return hs[0];
      if (hs.length > 1) return null; // several people under one ancestor: can't tell who without geometry
    }
    return null;
  }
  function domCandidates(root) {
    const out = [];
    if (root.nodeType === 3) root = root.parentElement;
    if (!root || root.nodeType !== 1 || (root.closest && root.closest("[data-tappedin]"))) return out;
    const add = (el, emoji) => { if (emoji && !out.some((c) => c.el === el)) out.push({ el, emoji }); };
    const isAvatarPhoto = (img) => /profile_images/.test(img.getAttribute("src") || "");
    const fromImg = (img) => normalizeEmoji(img.getAttribute("alt")) || normalizeEmoji(img.getAttribute("src")) || normalizeEmoji(img.getAttribute("data-src"));
    if (root.tagName === "IMG" && !isAvatarPhoto(root)) add(root, fromImg(root));
    root.querySelectorAll("img[alt], img[src]").forEach((img) => { if (!isAvatarPhoto(img)) add(img, fromImg(img)); });
    const w = document.createTreeWalker(root, 4, null);
    let n, k = 0;
    while ((n = w.nextNode()) && k++ < 60) if (n.parentElement) add(n.parentElement, wholeEmoji(n.nodeValue));
    return out;
  }
  function inlineInName(el) {
    const p = el.parentElement;
    if (!p) return false;
    // names: letters/digits next to it, as text or in a sibling element (X draws emoji inside names as images)
    for (let n = p.firstChild; n; n = n.nextSibling) {
      if (n === el) continue;
      if (n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.nodeValue)) return true;
      if (n.nodeType === 1 && /[\p{L}\p{N}]/u.test(n.textContent || "")) return true;
    }
    return false;
  }
  // v1.24: the on-screen fallback only trusts the Space panel itself. The "Live on X" sidebar, the timeline and other
  // people's names (flags, hearts) were being counted as reactions.
  // v1.25: the detected node can be a small inner box (the header with Leave, say) that doesn't hold the reaction
  // animations, and X can swap the panel's DOM. Use the whole dialog around it, and while we're still in the Space
  // but the panel node isn't found, accept official reactions anywhere except the sidebar and timeline.
  function panelRootOf(el) {
    try {
      const dlg = el.closest('[role="dialog"], [aria-modal="true"], dialog');
      if (dlg && !dlg.closest("[data-tappedin]") && (dlg.textContent || "").length <= 12000) return dlg;
    } catch { /* ignore */ }
    return el;
  }
  function panelRoot() {
    let el = panel.el;
    if (!el || !el.isConnected) return null;
    const dlg = el.closest("[role=\"dialog\"], [aria-modal=\"true\"], dialog");
    if (dlg && !dlg.closest("[data-tappedin]") && (dlg.textContent || "").length <= 12000) return dlg;
    return el;
  }
  const NOT_SPACE_AREA = "aside, [role=\"complementary\"], [data-testid=\"sidebarColumn\"], article, [data-testid=\"tweet\"], [data-testid=\"primaryColumn\"], nav, header[role=\"banner\"]";
  function inPanelScope(el) {
    const rootEl = panelRoot();
    if (rootEl) return rootEl.contains(el) || (!!panel.goneAt && !el.closest(NOT_SPACE_AREA));
    if (state.room && !urlRoom()) return !el.closest(NOT_SPACE_AREA); // still in the Space, panel node lost (minimised / re-rendered)
    return !!urlRoom() && !el.closest("aside, [role=\"complementary\"], [data-testid=\"sidebarColumn\"]");
  }
  const NOT_ANIMATION = "a, button, [role=\"button\"], [role=\"link\"], [role=\"menu\"], [role=\"menuitem\"], [role=\"listbox\"], [role=\"option\"], [role=\"tooltip\"], [role=\"tab\"], label";
  function domProcess(root) {
    const cands = domCandidates(root);
    if (!cands.length) return;
    if (cands.length > 3) { dlog("DOM: skipped bulk render of", cands.length, "emoji"); diag.domStats.bulkSkipped++; return; }
    for (const c of cands) {
      const el = c.el;
      let why = null;
      if (el.closest && el.closest(DOM_EXCLUDE)) why = "excluded container";
      else if (inlineInName(el)) why = "inline in a name";
      else if (!inSpaceContext()) why = "not in a Space";
      else if (!inPanelScope(el)) why = "outside the Space panel";
      else if (el.closest && el.closest(NOT_ANIMATION)) why = "inside a button, link or menu";
      if (why) { dlog("DOM reject:", why, c.emoji); diag.domStats.rejects[why] = (diag.domStats.rejects[why] || 0) + 1; ring(diag.domLog, { t: hhmmss(), emoji: String(c.emoji).slice(0, 8), why }, 40); continue; }
      const now = Date.now();
      // only X's Space reactions (the old 10 plus the heart colours); skin tones fold into the base. 🤍 🩵 🩶 are dropped.
      const e = baseEmoji(normalizeEmoji(c.emoji) || c.emoji);
      if (!SPACE_REACTIONS.includes(e)) { dlog("DOM reject: not one of X's Space reactions", c.emoji); diag.domStats.rejects["not an official reaction"] = (diag.domStats.rejects["not an official reaction"] || 0) + 1; ring(diag.domLog, { t: hhmmss(), emoji: String(c.emoji).slice(0, 8), why: "not an official reaction" }, 40); continue; }
      const prev = domSeen.get(el);
      if (prev && prev.e === e && now - prev.t < 1500) continue;
      domSeen.set(el, { e, t: now });
      const who = domWho(el);
      const k = (who || "?").toLowerCase() + "|" + e;
      if (domRecent[k] && now - domRecent[k] < 500) continue;
      domRecent[k] = now;
      const info = { emoji: e, who, t: new Date().toISOString(), html: (el.outerHTML || "").slice(0, 200) };
      ring(diag.dom, info, 20);
      if (socketHealthy()) { dlog("DOM saw", e, who, "- socket is delivering, not counting twice"); continue; }
      dlog("DOM candidate", e, who, "- waiting for a socket event to match");
      setTimeout(() => domResolve({ ts: now, emoji: e, username: who, displayName: null, userId: null }), DOM_WAIT_MS);
    }
  }
  const hhmmss = () => new Date().toLocaleTimeString("en-US", { hour12: false });
  function domResolve(r) {
    if (socketHealthy()) return;
    const dup = recentSocket.some((x) => x.r.emoji === r.emoji && Math.abs(x.t - r.ts) < 4000 && sameWho(x.r, r));
    if (dup) { dlog("DOM event matched a socket event, dropped", r.emoji); return; }
    dlog("DOM fallback COUNT", r.emoji, r.username || "(unknown)");
    diag.domStats.counted++; diag.domStats.lastCounted = hhmmss();
    ring(diag.domLog, { t: hhmmss(), emoji: r.emoji, why: "counted" }, 40);
    addReaction(r, "dom");
    render();
  }
  function startDomObserver() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", startDomObserver, { once: true }); return; }
    new MutationObserver((records) => {
      if (!inSpaceContext()) return;
      const roots = new Set();
      for (const rec of records) {
        if (rec.type === "childList") rec.addedNodes.forEach((n) => { if (n.nodeType === 1 || n.nodeType === 3) roots.add(n); });
        else if (rec.type === "characterData") { if (rec.target.parentElement) roots.add(rec.target.parentElement); }
        else if (rec.type === "attributes") roots.add(rec.target);
      }
      roots.forEach((r) => { try { domProcess(r); } catch (e) { dlog("DOM error", e); } });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["alt"] });
  }

  // ---------- the host's own reactions ----------
  // X doesn't echo your own reactions back over the socket, so catch them on the way out.
  const selfSent = [];
  function self() {
    let cookie = "";
    try { cookie = document.cookie || ""; } catch { /* no cookie access: treat as unknown */ }
    const m = cookie.match(/(?:^|;\s*)twid=("?)u(?:%3D|=)(\d+)\1/);
    const id = m ? m[2] : null;
    const known = id ? ids.get(id) : null;
    return { id, username: known ? known.username : null, displayName: known ? known.displayName : null };
  }
  function outgoingReaction(data) {
    const m = safe(data);
    if (!m) return null;
    for (const cand of [m.payload, m.body]) {
      const p = safe(cand);
      if (!p) continue;
      const b = safe(p.body);
      if (b && b.type === 2 && b.body) return normalizeEmoji(b.body) || String(b.body).slice(0, 32);
      if (p.type === 2 && p.body && typeof p.body === "string" && p.body.length <= 80 && !safe(p.body)) return normalizeEmoji(p.body) || p.body;
    }
    return null;
  }


  // X's Space reactions: the old ten plus the heart colours X's new Spaces tray offers (Dec 2026). Morgen confirmed the tray
  // has no 🤍 🩵 🩶. Only counted inside the Space panel, so hearts in names or the sidebar are still ignored.
  const SPACE_REACTIONS = ["😂", "😲", "😢", "💜", "💯", "👏", "✊", "👍", "👎", "👋", "❤️", "🧡", "💛", "💚", "💙", "🤎", "🖤", "🩷"];

  /** Fold skin-tone modifiers for giveaway scoring only. 👏🏽 and 👏 both become 👏. Board keys stay distinct. */
  function baseEmoji(input) {
    const canon = normalizeEmoji(input) || String(input || "");
    if (!canon) return "";
    const stripped = String.fromCodePoint(...cpsOf(canon).filter((cp) => !SKIN.has(cp)));
    return normalizeEmoji(stripped) || stripped;
  }
  function countToward(emojis, base) {
    const b = baseEmoji(base);
    let n = 0;
    for (const [k, c] of Object.entries(emojis || {})) if (baseEmoji(k) === b) n += Number(c) || 0;
    return n;
  }
  function giveawayChoices() {
    const official = new Set(SPACE_REACTIONS);
    const extra = [];
    const seen = new Set();
    for (const [e] of state.emojiTotals) {
      const b = baseEmoji(e);
      if (b && !official.has(b) && !seen.has(b)) { seen.add(b); extra.push(b); }
    }
    return SPACE_REACTIONS.concat(extra.sort());
  }
  function parseGiveHandles(text) {
    const out = []; const seen = new Set();
    for (const raw of String(text || "").split(/[,;\s]+/)) {
      const h = raw.replace(/^@/, "").trim().toLowerCase();
      if (!/^[a-z0-9_]{1,15}$/.test(h) || seen.has(h)) continue;
      seen.add(h); out.push(h);
    }
    return out;
  }
  function giveExcluded() {
    const set = new Set();
    if (give.excludeMe) {
      const me = self();
      if (me.username) set.add(me.username.toLowerCase());
    }
    if (give.excludeCohosts) {
      const meta = state.room ? metas.get(state.room) : null;
      for (const c of (meta && meta.cohosts) || []) {
        const h = (c && c.handle) || (typeof c === "string" ? c : "");
        if (h) set.add(String(h).replace(/^@/, "").toLowerCase());
      }
    }
    for (const h of parseGiveHandles(give.extra)) set.add(h);
    return set;
  }
  function namedPeople() {
    const out = []; const seen = new Set();
    const add = (handle, label, emojis) => {
      const h = (handle || "").replace(/^@/, "").toLowerCase();
      if (!h || seen.has(h)) return;
      seen.add(h);
      out.push({ handle: h, label: label || handle, emojis: emojis || {} });
    };
    for (const u of state.board.values()) if (u.username) add(u.username, u.displayName || u.username, u.emojis);
    if (state.host) add(state.host, state.host, {});
    const meta = state.room ? metas.get(state.room) : null;
    if (meta) {
      for (const c of meta.cohosts || []) add(c && c.handle, c && (c.name || c.handle), {});
      for (const s of meta.speakers || []) add(s && s.handle, s && (s.name || s.handle), {});
    }
    return out;
  }
  function givePool() {
    const excluded = giveExcluded();
    const people = namedPeople().filter((p) => !excluded.has(p.handle));
    if (give.mode === "all") return { pool: people, max: 0 };
    const scored = people.map((p) => Object.assign({}, p, { score: countToward(p.emojis, give.emoji) })).filter((p) => p.score > 0);
    const max = scored.reduce((m, p) => Math.max(m, p.score), 0);
    return { pool: scored.filter((p) => p.score === max && max > 0), max };
  }
  async function drawFair(handles) {
    const entrants = [...new Set(handles.map((h) => h.replace(/^@/, "").toLowerCase()).filter(Boolean))].sort();
    if (!entrants.length) throw new Error("no eligible");
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    const seed = [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(seed + ":" + entrants.join(",")));
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const index = parseInt(hex.slice(0, 12), 16) % entrants.length;
    return { winner: entrants[index], seed, index, entrants };
  }
  async function startGiveaway() {
    if (!can("giveaway")) { pick("give"); return; }
    if (give.busy) return;
    give.error = ""; give.copied = false;
    const { pool, max } = givePool();
    if (!pool.length) {
      give.error = give.mode === "all" ? "Nobody eligible — loosen the exclusions, or wait for reactions." : "Nobody eligible has sent that emoji yet.";
      give.winner = null; render(); return;
    }
    give.busy = true; give.rolling = true; give.winner = null; render();
    try {
      const fair = await drawFair(pool.map((p) => p.handle));
      const frames = Math.min(18, Math.max(8, pool.length * 2));
      for (let i = 0; i < frames; i++) {
        const shown = pool[Math.floor(Math.random() * pool.length)];
        give.rollHandle = "@" + (shown.label || shown.handle);
        render();
        await new Promise((r) => setTimeout(r, 70));
      }
      const winner = pool.find((p) => p.handle === fair.winner) || { handle: fair.winner };
      give.winner = {
        handle: winner.handle, label: winner.label, mode: give.mode,
        emoji: give.mode === "top" ? give.emoji : null,
        score: winner.score != null ? winner.score : (give.mode === "top" ? max : null),
        tied: give.mode === "top" && pool.length > 1 ? pool.length : 0,
        pool: pool.length, seed: fair.seed,
      };
      give.history.unshift(give.winner);
      if (give.history.length > 20) give.history.pop();
    } catch (err) { give.error = (err && err.message) || "Draw failed"; }
    give.rolling = false; give.rollHandle = null; give.busy = false; render();
  }
  function copyWinner(handle) {
    const text = "@" + String(handle).replace(/^@/, "");
    const done = () => { give.copied = handle; render(); setTimeout(() => { if (give.copied === handle) { give.copied = false; render(); } }, 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.left = "-9999px";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); } catch { /* ignore */ }
    ta.remove(); done();
  }

  // ---------- Post to Jumbotron ----------
  // Builds a short results post, copies it and opens X's compose window with it filled in. It never posts for you:
  // you press Post on X, then pin it to the Space's Jumbotron. No X internal APIs involved.
  const SITE = "https://tappedin.fun";
  const POST_MAX = 279; // raw length (URL at full length, emoji as 2) is always >= what X counts
  // The ten official reactions only (skin tones folded in), most used first.
  const officialTotals = () => {
    const sums = new Map();
    for (const [e, n] of state.emojiTotals) { const b = baseEmoji(e); if (SPACE_REACTIONS.includes(b)) sums.set(b, (sums.get(b) || 0) + n); }
    return [...sums].sort((a, b) => b[1] - a[1]);
  };
  const postData = () => {
    const emojis = officialTotals().slice(0, 3);
    const reactors = [...state.board.values()].filter((u) => u.username && HANDLE.test(u.username)).sort((a, b) => b.total - a.total).slice(0, 5);
    const w = (give.winner && give.winner.handle) || (give.history[0] && give.history[0].handle) || null;
    const winner = w && HANDLE.test(String(w).replace(/^@/, "")) ? String(w).replace(/^@/, "") : null;
    return { title: (state.title || "").replace(/\s+/g, " ").trim(), total: state.count || 0, emojis, reactors, winner };
  };
  // The panel can't know whether this Space is shared on the dashboard, so it only ever links the site, never a Space page.
  function buildPost(d) {
    d = d || postData();
    const names = d.reactors.slice(0, 3).map((u) => u.username);
    const make = (title, nNames) => {
      const lines = [(title || "Space recap") + ": " + d.total.toLocaleString("en-US") + " reaction" + (d.total === 1 ? "" : "s")];
      if (d.emojis.length) lines.push("Top emojis: " + d.emojis.map(([e, n]) => e + " " + n.toLocaleString("en-US")).join("  "));
      if (nNames) lines.push("Top reactors: " + names.slice(0, nNames).map((n) => "@" + n).join(" "));
      if (d.winner) lines.push("Giveaway winner: @" + d.winner);
      lines.push("Counted with Tapped In: " + SITE);
      return lines.join("\n");
    };
    for (let n = names.length; n >= 0; n--) {
      let text = make(d.title, n);
      if (text.length <= POST_MAX) return text;
      const room = d.title.length - (text.length - POST_MAX) - 1;
      if (room >= 24) { text = make(d.title.slice(0, room).trimEnd() + "…", n); if (text.length <= POST_MAX) return text; }
    }
    return make("Space recap", 0).slice(0, POST_MAX);
  }
  // The PNG card is drawn here in the page (the dashboard's card needs your dashboard login, which this tab doesn't have).
  function drawCard() {
    const d = postData();
    const W = 1200, H = 675;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const EMO = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    const SANS = 'system-ui,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif';
    const fit = (t, font, max) => { g.font = font; if (g.measureText(t).width <= max) return t; while (t.length > 1 && g.measureText(t + "…").width > max) t = t.slice(0, -1); return t.trimEnd() + "…"; };
    g.fillStyle = "#160509"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#f8f2ef"; g.font = "900 30px " + SANS; g.textBaseline = "alphabetic";
    g.fillText("Tapped ", 60, 80);
    const tw = g.measureText("Tapped ").width;
    g.fillStyle = "#f2a39a"; g.font = "italic 900 30px " + SANS; g.fillText("In", 60 + tw, 80);
    g.fillStyle = "#c3a9a6"; g.font = "22px " + SANS; g.textAlign = "right";
    g.fillText(new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }), W - 60, 78);
    g.textAlign = "left";
    g.fillStyle = "#f8f2ef";
    const tsz = (d.title || "").length > 60 ? 40 : (d.title || "").length > 34 ? 46 : 54;
    const ttl = fit(d.title || "Space recap", "900 " + tsz + "px " + SANS, W - 120);
    g.font = "900 " + tsz + "px " + SANS;
    g.fillText(ttl, 60, 160);
    g.fillStyle = "#c3a9a6"; g.font = "22px " + SANS;
    g.fillText(d.total.toLocaleString("en-US") + " reactions · " + state.board.size + " reactors", 60, 205);
    const col = (x, label) => { g.fillStyle = "#f2a39a"; g.font = "700 18px " + SANS; g.fillText(label, x, 270); };
    col(60, "EMOJI MIX"); col(660, "TOP REACTORS");
    const all = officialTotals().slice(0, 6);
    const max = Math.max(1, all.length ? all[0][1] : 1);
    all.forEach(([e, n], i) => {
      const y = 320 + i * 50;
      g.font = "30px " + EMO; g.fillStyle = "#f8f2ef"; g.fillText(e, 60, y);
      g.fillStyle = "#43202a"; g.fillRect(115, y - 24, 330, 22);
      g.fillStyle = "#a3213a"; g.fillRect(115, y - 24, Math.max(6, 330 * n / max), 22);
      g.fillStyle = "#f8f2ef"; g.font = "700 24px " + SANS; g.fillText(n.toLocaleString("en-US"), 462, y - 3);
    });
    d.reactors.forEach((u, i) => {
      const y = 320 + i * 50;
      g.fillStyle = "#c3a9a6"; g.font = "700 24px " + SANS; g.fillText("#" + (i + 1), 660, y);
      g.fillStyle = "#f8f2ef"; g.fillText(fit("@" + u.username, "700 26px " + SANS, 360), 710, y);
      g.textAlign = "right"; g.fillStyle = "#f2a39a"; g.font = "800 26px " + SANS; g.fillText(String(u.total), W - 60, y); g.textAlign = "left";
    });
    if (!all.length) { g.fillStyle = "#c3a9a6"; g.font = "26px " + SANS; g.fillText("No reactions yet", 60, 330); }
    if (d.winner) { g.fillStyle = "#c3a9a6"; g.font = "22px " + SANS; g.fillText("Giveaway winner: @" + d.winner, 60, 625); }
    g.fillStyle = "#c3a9a6"; g.font = "22px " + SANS; g.textAlign = "right"; g.fillText("tappedin.fun", W - 60, 625); g.textAlign = "left";
    return c;
  }
  const cardBlob = () => new Promise((res) => drawCard().toBlob(res, "image/png"));
  const postUi = { note: "" };
  const postNote = (t) => { postUi.note = t; render(); };
  function postToJumbotron() {
    if (!can("post")) { pick("post"); return; }
    const text = buildPost();
    state.tab = "post"; state.tabPicked = true;
    // open synchronously so the browser counts it as part of the click
    try { window.open("https://x.com/intent/post?text=" + encodeURIComponent(text), "_blank", "noopener,noreferrer"); } catch { /* popup blocked */ }
    const ok = () => postNote("Copied the text and opened X.");
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok).catch(() => fallbackCopy(text, ok));
    else fallbackCopy(text, ok);
  }
  async function downloadCard() {
    if (!can("post")) return pick("post");
    const blob = await cardBlob();
    if (!blob) return postNote("Couldn't draw the card.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "tapped-in-results.png";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    postNote("Card downloaded.");
  }
  async function copyCard() {
    if (!can("post")) return pick("post");
    try {
      const blob = await cardBlob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      postNote("Card image copied. Paste it into the post.");
    } catch { postNote("Couldn't copy the image here. Use Download card."); }
  }
  function renderPost(into) {
    const muted = { color: "#8b8b96", fontSize: "11px", lineHeight: "1.4" };
    const text = buildPost();
    into.append(h("div", { style: { whiteSpace: "pre-wrap", wordBreak: "break-word", padding: "8px", border: "1px solid #26262e", borderRadius: "8px", fontSize: "12px", lineHeight: "1.45" } }, text));
    into.append(h("div", { style: Object.assign({}, muted, { marginTop: "4px" }) }, text.length + " characters"));
    into.append(h("div", { style: { marginTop: "8px", display: "flex", flexWrap: "wrap", rowGap: "4px" } },
      btn("Open X again", postToJumbotron, true), btn("Download card", downloadCard), btn("Copy card", copyCard)));
    into.append(h("div", { style: Object.assign({}, muted, { marginTop: "8px" }) }, "Post it, then pin it to the Space's Jumbotron."));
    if (postUi.note) into.append(h("div", { style: { marginTop: "4px", fontSize: "12px", color: "#c6ff3d" } }, postUi.note));
  }

  function renderGiveaway(into) {
    const me = self();
    const choices = giveawayChoices();
    const muted = { color: "#8b8b96", fontSize: "11px", lineHeight: "1.4" };
    const labelRow = (kids) => h("label", { style: { display: "flex", alignItems: "center", gap: "6px", marginTop: "6px", fontSize: "12px", cursor: "pointer" } }, kids);
    into.append(h("div", { style: muted }, "Pick a random person we can name in this Space, or whoever sent a chosen emoji the most. Ties break at random. Skin-tone variants count as the same reaction. Silent listeners are not included — X does not share a full audience list."));
    const radio = (mode, label) => {
      const inp = h("input", { type: "radio", name: "ti-give-mode", onchange: () => { give.mode = mode; render(); } });
      inp.checked = give.mode === mode;
      return labelRow([inp, label]);
    };
    into.append(radio("all", "Anyone we can name in the Space"));
    into.append(radio("top", "Whoever sent this emoji the most"));
    if (give.mode === "top") {
      into.append(h("div", { style: Object.assign({}, muted, { marginTop: "8px" }) }, "X Spaces reactions"));
      const wrap = h("div", { style: { display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "4px" } });
      for (const e of choices) { const b = btn(e, () => { give.emoji = e; render(); }, give.emoji === e); b.style.fontVariantEmoji = "emoji"; wrap.append(b); }
      into.append(wrap);
    }
    const meBox = h("input", { type: "checkbox", onchange: (ev) => { give.excludeMe = ev.target.checked; render(); } });
    meBox.checked = give.excludeMe;
    into.append(labelRow([meBox, "Leave me out" + (me.username ? " (@" + me.username + ")" : "")]));
    const coBox = h("input", { type: "checkbox", onchange: (ev) => { give.excludeCohosts = ev.target.checked; render(); } });
    coBox.checked = give.excludeCohosts;
    into.append(labelRow([coBox, "Leave out co-hosts"]));
    into.append(h("div", { style: Object.assign({}, muted, { marginTop: "8px" }) }, "Also leave out"));
    const inp = h("input", {
      type: "text", placeholder: "@alice @bob",
      oninput: (ev) => { give.extra = ev.target.value; },
      style: { width: "100%", marginTop: "4px", boxSizing: "border-box", background: "#1b1b21", color: "#ededf0", border: "1px solid #26262e", borderRadius: "7px", padding: "5px 8px", fontSize: "12px" },
    });
    inp.value = give.extra;
    into.append(inp);
    into.append(h("div", { style: { marginTop: "10px" } }, btn(give.busy ? "Drawing…" : (give.winner ? "Reroll" : "Draw a winner"), () => { if (!give.busy) startGiveaway(); })));
    if (give.error) into.append(h("div", { style: { color: "#ff4d6d", fontSize: "12px", marginTop: "8px" } }, give.error));
    if (give.rolling && give.rollHandle) {
      into.append(h("div", { style: { marginTop: "10px", padding: "10px", border: "1px solid #26262e", borderRadius: "8px", textAlign: "center", fontSize: "16px", fontWeight: "700" } }, give.rollHandle));
    } else if (give.winner) {
      const w = give.winner;
      const box = h("div", { style: { marginTop: "10px", padding: "10px", border: "1px solid #26262e", borderRadius: "8px", textAlign: "center" } });
      box.append(h("div", { style: muted }, "Winner"));
      box.append(h("div", { style: { fontSize: "18px", fontWeight: "800", margin: "4px 0" } }, "@" + w.handle));
      if (w.mode === "top" && w.emoji) {
        let line = w.emoji + " × " + w.score;
        if (w.tied > 1) line += " · tied with " + (w.tied - 1) + " other" + (w.tied - 1 === 1 ? "" : "s");
        box.append(h("div", { style: Object.assign({}, muted, { marginBottom: "6px" }) }, line));
      }
      box.append(btn(give.copied === w.handle ? "Copied" : "Copy @handle", () => copyWinner(w.handle)));
      box.append(h("div", { style: Object.assign({}, muted, { marginTop: "6px", wordBreak: "break-all" }) }, "Drawn from " + w.pool + (w.pool === 1 ? " person" : " people") + ". Seed " + w.seed));
      into.append(box);
    }
    if (give.history.length) {
      into.append(h("div", { style: Object.assign({}, muted, { marginTop: "10px" }) }, "This session"));
      give.history.forEach((g) => {
        into.append(h("div", { style: { display: "flex", alignItems: "center", gap: "6px", padding: "3px 0", borderBottom: "1px solid #1b1b21", fontSize: "12px" } },
          "@" + g.handle, g.emoji ? h("span", { style: { fontVariantEmoji: "emoji" } }, g.emoji) : null, h("span", { style: { marginLeft: "auto" } }, btn(give.copied === g.handle ? "Copied" : "Copy", () => copyWinner(g.handle)))));
      });
    }
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data[TAG] || e.data.dir !== "in") return;
    if (e.data.type === "sync") { state.sync = e.data.data; render(); }
    if (e.data.type === "plan") { setPlan(e.data.data); render(); panelHealth(); }
    if (e.data.type === "chatframe" || e.data.type === "chathistory" || e.data.type === "chatstatus") onChatMessage(e.data.type, e.data.data);
  });

  // ---------- plan gating ----------
  // Free: live emoji counts, reaction and room counts, and syncing to the dashboard. The full plan: who reacted (feed + leaderboard),
  // the giveaway picker and Post to Jumbotron. The server decides the plan; this is only the panel's view of it, so it is not a lock
  // against someone editing their own copy of the extension. Counting and syncing never depend on the plan.
  const TAB_FEATURE = { feed: "feed", top: "leaderboard", give: "giveaway", post: "post" };
  const TAB_NAME = { feed: "The reaction feed", top: "The leaderboard", give: "The giveaway picker", post: "Post to Jumbotron" };
  const isLocked = (tab) => !!TAB_FEATURE[tab] && !can(TAB_FEATURE[tab]);
  function setPlan(p) {
    if (!p || typeof p !== "object" || !p.features || typeof p.features !== "object") return;
    const f = {};
    for (const k of ["feed", "leaderboard", "giveaway", "post"]) f[k] = p.features[k] === true;
    state.plan = { plan: String(p.plan || "free").slice(0, 12), state: String(p.state || "ok").slice(0, 12), features: f,
      upgradeUrl: /^https:\/\/(tappedin\.fun|tappedin-spaces\.vercel\.app)\//.test(p.upgradeUrl || "") ? p.upgradeUrl : "https://tappedin.fun/dashboard/billing" };
  }
  function pick(tab) { state.tab = tab; state.tabPicked = true; render(); }
  function recheckPlan() { state.plan.state = "checking"; render(); post("plan?", { force: true }); }
  function planNote() {
    const s = state.plan.state;
    if (s === "nokey") return "Add your Tapped In key (click the extension icon) so we can check your plan.";
    if (s === "badkey") return "That key isn't recognized. Generate a new one on your dashboard.";
    if (s === "offline") return "Couldn't reach Tapped In to check your plan, so this is the free view. It tries again every few minutes.";
    if (s === "pending" || s === "checking") return "Checking your plan…";
    return "";
  }
  function renderLocked(into, tab) {
    const muted = { color: "#8b8b96", fontSize: "11px", lineHeight: "1.4" };
    const note = planNote();
    into.append(h("div", { style: { padding: "10px", border: "1px dashed #26262e", borderRadius: "8px" } },
      h("div", { style: { fontWeight: "700", marginBottom: "4px" } }, TAB_NAME[tab] + " is part of the full Tapped In plan"),
      // Digits inherit font-variant-emoji: emoji from the panel (so reactions stay in color). That pulls 7 and 1 from the emoji font, which has padded advance widths, and it reads as "$ 7 /mo or hold  1  HER ERA". Force text presentation on this line.
      h("div", { style: Object.assign({}, muted, { fontSize: "12px", fontFamily: "system-ui, sans-serif", fontVariantEmoji: "text" }) }, "Free shows the live emoji counts. Unlock everything with Tapped In — $10/mo, 14 days free, or hold 1 HER ERA."),
      h("div", { style: Object.assign({}, muted, { marginTop: "6px", fontSize: "12px" }) }, "Have a code? Enter it on your Plan & billing page."),
      note ? h("div", { style: Object.assign({}, muted, { marginTop: "6px" }) }, note) : null,
      h("div", { style: { marginTop: "8px", display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: "4px" } },
        h("a", { href: "https://tappedin.fun/dashboard/billing", target: "_blank", rel: "noopener noreferrer", "data-tiupgrade": "1",
          style: { background: "#c6ff3d", color: "#0b0b0d", borderRadius: "7px", padding: "3px 9px", fontSize: "11px", fontWeight: "700", textDecoration: "none", marginRight: "6px" } }, "Upgrade or use a code"),
        btn("Already upgraded? Check again", recheckPlan))));
  }

  // ---------- panel (plain DOM; x.com enforces Trusted Types so no innerHTML) ----------
  // Always mounts on x.com as a small pill. Expands once a Space is detected (URL, dock overlay, or chat socket).
  // Default corner is top-right so the Space dock at the bottom of the screen cannot cover it.
  // If the browser supports the Popover API, the panel is promoted to the top layer (above X's dialogs).
  let root, bodyEl, statusEl, syncEl, detailEl, resizeEl;
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (k === "style") {
        try { Object.assign(el.style, v); } catch { /* ignore a bad style key */ }
      } else if (k.startsWith("on") && typeof v === "function") {
        el.addEventListener(k.slice(2), v);
      } else if (v != null && v !== false) {
        el.setAttribute(k, String(v));
      }
    }
    for (const k of kids.flat()) if (k != null) el.append(k.nodeType ? k : document.createTextNode(String(k)));
    return el;
  }
  const btn = (label, onclick, active) => h("button", { onclick, style: {
    background: active ? "#c6ff3d" : "#1b1b21", color: active ? "#0b0b0d" : "#ededf0", border: "1px solid #26262e",
    borderRadius: "7px", padding: "3px 9px", fontSize: "11px", fontWeight: "600", cursor: "pointer", marginRight: "4px",
  } }, label);

  function isPill() { return !spaceDetected() || state.min; }
  function statusText() {
    const s = state.sync;
    if (s === "nokey") return "add your Tapped In key — click the extension icon";
    if (s === "badkey") return "key rejected — generate a new one in your dashboard";
    if (s === "error") return "sync hiccup — retrying";
    if (s === "ok") return "synced";
    if (previewActive() && !state.room && !state.connected) return "Space found, press Start listening";
    if (state.connected) return "socket connected";
    if (spaceDetected()) return "listening";
    return "no Space detected";
  }
  function statusTone() {
    const s = state.sync;
    if (s === "nokey" || s === "badkey" || s === "error") return "#ff4d6d";
    if (s === "ok" || state.connected) return "#c6ff3d";
    if (spaceDetected()) return "#c6ff3d";
    return "#8b8b96";
  }

  function ui() {
    if (root) { attachPanel(); return; }
    if (!document.body) return; // bootUi() retries until body exists
    try {
      statusEl = h("div", { "data-tistatus": "1", style: { color: "#8b8b96", fontSize: "11px", marginTop: "2px" } });
      syncEl = h("div", { style: { fontSize: "11px", marginTop: "4px" } }); // kept for older layout; statusEl is the visible line
      detailEl = h("div", { style: { fontSize: "11px", color: "#8b8b96", marginTop: "2px" } });
      bodyEl = h("div", { "data-tibody": "1", style: { maxHeight: "300px", overflowY: "auto", marginTop: "6px", flex: "1 1 auto", minHeight: "0" } });
      resizeEl = h("div", { "data-tiresize": "1", title: "Drag to resize", style: {
        position: "absolute", right: "0", bottom: "0", width: "18px", height: "18px",
        cursor: "nwse-resize", touchAction: "none", zIndex: "2",
        background: "linear-gradient(135deg, transparent 0 55%, #8b8b96 55% 68%, transparent 68% 78%, #8b8b96 78% 90%, transparent 90%)",
      } });
      root = h("div", { "data-tappedin": "1", style: {
        position: "fixed", top: "16px", left: "auto", right: "auto", bottom: "auto",
        margin: "0", zIndex: "2147483647",
        width: "310px", maxWidth: "calc(100vw - 24px)", boxSizing: "border-box",
        display: "flex", flexDirection: "column",
        background: "rgba(11,11,13,.96)", color: "#ededf0", font: '12px/1.4 system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"', fontVariantEmoji: "text",
        border: "1px solid #26262e", borderRadius: "12px", padding: "10px 12px",
        boxShadow: "0 10px 40px rgba(0,0,0,.6)",
        pointerEvents: "auto", isolation: "isolate",
      } });
      // Top layer so a Space dialog / dock overlay cannot cover the panel. manual = no light-dismiss.
      try { root.setAttribute("popover", "manual"); } catch { /* old engine */ }
      try { root.style.setProperty("font-variant-emoji", "text"); } catch { /* ignore */ }
      attachPanel();
      makeDraggable();
      render();
      watchDetach();
      watchSpace();
    } catch (err) {
      console.error("[TappedIn] failed to mount the panel", err);
    }
  }

  function attachPanel() {
    if (!root) return;
    // Prefer <html> over <body>: X often puts a transform / filter on body, which would
    // make position:fixed stick to the page and scroll away if we are not in the top layer.
    const parent = document.documentElement || document.body;
    if (!parent) return;
    const wasDetached = !root.isConnected;
    try {
      if (wasDetached) parent.appendChild(root);
    } catch (err) {
      try { (document.body || document.documentElement).appendChild(root); } catch { console.error("[TappedIn] could not attach panel", err); return; }
    }
    // Do not rewrite top/left here. pinChrome() used to set inset:auto on every 800ms
    // check, which wiped the saved position and made the box bounce to the corner and back.
    if (typeof root.showPopover === "function") {
      try { if (!root.matches || !root.matches(":popover-open")) root.showPopover(); } catch { try { root.showPopover(); } catch { /* already open */ } }
    }
    if (wasDetached) applyPos();
  }

  function watchDetach() {
    const kick = () => { if (root && !root.isConnected) attachPanel(); };
    try {
      new MutationObserver(kick).observe(document.documentElement, { childList: true, subtree: true });
    } catch { /* ignore */ }
    setInterval(kick, 1000);
  }

  let lastBeat = 0;
  function checkSpace() {
    attachPanel();
    try { panelTick(!!(panel.el && !panel.el.isConnected)); } catch (e) { dlog("panel tick error", e); }
    // v1.25: heartbeat while we're in the Space, so the dashboard doesn't call a quiet Space "ended".
    try {
      const room = state.room || urlRoom();
      if (room && spaceDetected() && Date.now() - lastBeat > 60000) { lastBeat = Date.now(); post("heartbeat", { room }); }
    } catch { /* ignore */ }
    panelHealth();
    const now = spaceDetected();
    try { const pv = previewActive() && !state.room && !state.connected; if (pv !== lastPreviewSeen) { lastPreviewSeen = pv; render(); } } catch { /* ignore */ }
    if (now !== lastSpaceSeen) {
      lastSpaceSeen = now;
      if (now) state.min = false;
      render();
    }
  }
  let lastSpaceSeen = false;
  let lastPreviewSeen = false;
  function watchSpace() {
    lastSpaceSeen = spaceDetected();
    const tick = checkSpace;
    setInterval(tick, 800);
    try {
      new MutationObserver(tick).observe(document.body || document.documentElement, { childList: true, subtree: true });
    } catch { /* ignore */ }
    try {
      const wrap = (name) => {
        const orig = history[name];
        if (typeof orig !== "function") return;
        history[name] = function () {
          const ret = orig.apply(this, arguments);
          setTimeout(tick, 0);
          return ret;
        };
      };
      wrap("pushState"); wrap("replaceState");
    } catch { /* ignore */ }
    window.addEventListener("popstate", tick);
  }

  function bootUi() {
    const go = () => { if (document.body) ui(); };
    go();
    if (root) return;
    document.addEventListener("DOMContentLoaded", go, { once: true });
    document.addEventListener("readystatechange", go);
    try {
      new MutationObserver(() => { if (document.body) go(); })
        .observe(document.documentElement || document, { childList: true, subtree: true });
    } catch { /* ignore */ }
    setTimeout(go, 0);
    setTimeout(go, 250);
    setTimeout(go, 1000);
    setTimeout(go, 3000);
  }

  // ---------- pin, drag, resize; remembers spot and size ----------
  const POS_KEY = "tappedin-panel-pos";
  const SIZE_KEY = "tappedin-panel-size";
  const DEFAULT_W = 310, DEFAULT_BODY_MAX = 300, MIN_W = 260, MIN_H = 180, MARGIN = 16;
  let pos = null; // {x, y} = top-left in viewport px, or null for the default corner (top-right)
  let size = null; // {w, h} in px, or null for the default width and a content-sized height
  let prevBox = null; // last size/pos, so "grow" can toggle back
  try {
    const raw = JSON.parse(localStorage.getItem(POS_KEY) || "null");
    if (raw && typeof raw.x === "number" && typeof raw.y === "number" && isFinite(raw.x) && isFinite(raw.y)) pos = raw;
  } catch { pos = null; }
  try {
    const raw = JSON.parse(localStorage.getItem(SIZE_KEY) || "null");
    if (raw && typeof raw.w === "number" && typeof raw.h === "number" && isFinite(raw.w) && isFinite(raw.h)) size = raw;
  } catch { size = null; }
  function savePos() { try { pos ? localStorage.setItem(POS_KEY, JSON.stringify(pos)) : localStorage.removeItem(POS_KEY); } catch { /* storage blocked */ } }
  function saveSize() { try { size ? localStorage.setItem(SIZE_KEY, JSON.stringify(size)) : localStorage.removeItem(SIZE_KEY); } catch { /* storage blocked */ } }
  function vw() { return (window.visualViewport && window.visualViewport.width) || window.innerWidth || 800; }
  function vh() { return (window.visualViewport && window.visualViewport.height) || window.innerHeight || 600; }
  function sizeLimits() {
    return { minW: MIN_W, minH: MIN_H, maxW: Math.max(MIN_W, vw() - MARGIN * 2), maxH: Math.max(MIN_H, vh() - MARGIN * 2) };
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(lo, n), hi); }
  function measuredBox() {
    const lim = sizeLimits();
    const fallbackW = size ? size.w : (isPill() ? 220 : DEFAULT_W);
    const fallbackH = size ? size.h : 48;
    const w = root.offsetWidth || fallbackW;
    const h = root.offsetHeight || fallbackH;
    return { w: w || fallbackW, h: h || fallbackH, maxW: lim.maxW, maxH: lim.maxH, minW: lim.minW, minH: lim.minH };
  }
  function pinChrome() {
    if (!root) return;
    // Never set the `inset` shorthand: it clears top/left and was snapping the panel
    // back to the default corner whenever attachPanel ran.
    try {
      root.style.setProperty("position", "fixed", "important");
      root.style.setProperty("margin", "0", "important");
      root.style.setProperty("transform", "none", "important");
      root.style.setProperty("translate", "none", "important");
      root.style.setProperty("z-index", "2147483647", "important");
    } catch { /* ignore */ }
  }
  // Position is stored and applied as left/top only. right/bottom stay auto.
  function setBox(left, top) {
    pinChrome();
    const l = left + "px", t = top + "px";
    try {
      root.style.setProperty("top", t, "important");
      root.style.setProperty("left", l, "important");
      root.style.setProperty("right", "auto", "important");
      root.style.setProperty("bottom", "auto", "important");
    } catch {
      Object.assign(root.style, { top: t, left: l, right: "auto", bottom: "auto" });
    }
  }
  function applySize() {
    if (!root) return;
    const pill = isPill();
    const lim = sizeLimits();
    try { root.style.setProperty("box-sizing", "border-box"); } catch { /* ignore */ }
    root.style.display = "flex";
    root.style.flexDirection = "column";
    if (pill) {
      root.style.width = "auto";
      root.style.height = "auto";
      root.style.maxWidth = lim.maxW + "px";
      root.style.maxHeight = "none";
      bodyEl.style.maxHeight = DEFAULT_BODY_MAX + "px";
      bodyEl.style.flex = "0 1 auto";
      bodyEl.style.minHeight = "0";
      bodyEl.style.overflowY = "auto";
      if (resizeEl) resizeEl.style.display = "none";
      return;
    }
    if (size) {
      size.w = clamp(size.w, lim.minW, lim.maxW);
      size.h = clamp(size.h, lim.minH, lim.maxH);
    }
    const w = size ? size.w : clamp(DEFAULT_W, lim.minW, lim.maxW);
    root.style.width = w + "px";
    root.style.maxWidth = lim.maxW + "px";
    if (size) {
      root.style.height = size.h + "px";
      root.style.maxHeight = lim.maxH + "px";
      bodyEl.style.maxHeight = "none";
    } else {
      root.style.height = "auto";
      root.style.maxHeight = lim.maxH + "px";
      bodyEl.style.maxHeight = DEFAULT_BODY_MAX + "px";
    }
    bodyEl.style.flex = "1 1 auto";
    bodyEl.style.minHeight = "0";
    bodyEl.style.overflowY = "auto";
    if (resizeEl) resizeEl.style.display = "";
    root.setAttribute("data-tisize", (size ? size.w : w) + "x" + (size ? size.h : "auto"));
  }
  function defaultLeft(w) { return Math.max(0, vw() - MARGIN - w); }
  // Only shift the box if it actually crosses a viewport edge. Never snap to the default corner.
  function clampPosIfNeeded(x, y, w, h) {
    const maxX = Math.max(0, vw() - w), maxY = Math.max(0, vh() - h);
    let nx = x, ny = y;
    if (x < 0) nx = 0;
    else if (x > maxX) nx = maxX;
    if (y < 0) ny = 0;
    else if (y > maxY) ny = maxY;
    return { x: nx, y: ny };
  }
  function applyPos() {
    if (!root) return;
    applySize();
    const box = measuredBox();
    let x, y;
    if (pos) {
      const c = clampPosIfNeeded(pos.x, pos.y, box.w, box.h);
      if (c.x !== pos.x || c.y !== pos.y) { pos.x = c.x; pos.y = c.y; savePos(); }
      x = pos.x;
      y = pos.y;
    } else {
      x = defaultLeft(box.w);
      y = MARGIN;
    }
    setBox(x, y);
  }
  function resetLayout() {
    pos = null;
    size = null;
    prevBox = null;
    savePos();
    saveSize();
    applyPos();
    render();
  }
  function isGrown() {
    if (!size) return false;
    const lim = sizeLimits();
    return size.w >= lim.maxW - 8 && size.h >= lim.maxH - 8;
  }
  function toggleGrow() {
    if (isGrown() && prevBox) {
      pos = prevBox.pos;
      size = prevBox.size;
      prevBox = null;
    } else {
      prevBox = { pos: pos ? { x: pos.x, y: pos.y } : null, size: size ? { w: size.w, h: size.h } : null };
      const lim = sizeLimits();
      size = { w: lim.maxW, h: lim.maxH };
      pos = { x: MARGIN, y: MARGIN };
    }
    savePos();
    saveSize();
    applyPos();
    render();
  }
  // Window resize only: a position:fixed panel must not be re-applied on scroll, or
  // it will fight the user's spot. Re-clamp only when the box no longer fits.
  function onViewportResize() {
    if (!root) return;
    applyPos();
  }
  function makeDraggable() {
    applyPos();
    let drag = null, lastDown = 0, resizing = null;
    root.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("[data-tiresize]")) {
        if (isPill()) return;
        const r = root.getBoundingClientRect();
        const w0 = r.width || size?.w || DEFAULT_W;
        const h0 = r.height || size?.h || Math.max(MIN_H, r.height);
        // Grow from the bottom-right corner, so pin the current top-left (even from the default corner).
        if (!pos) { pos = { x: r.left, y: r.top }; savePos(); }
        resizing = { w0, h0, x: e.clientX, y: e.clientY, id: e.pointerId };
        try { root.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (!e.target.closest("[data-tidrag]") || e.target.closest("button,a,input,textarea,[data-tiresize]")) return;
      const now = Date.now();
      if (now - lastDown < 350) { lastDown = 0; resetLayout(); e.preventDefault(); return; } // double-click: default corner and size
      lastDown = now;
      const r = root.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
      try { root.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault();
    });
    root.addEventListener("pointermove", (e) => {
      if (resizing && e.pointerId === resizing.id) {
        const lim = sizeLimits();
        size = {
          w: clamp(resizing.w0 + (e.clientX - resizing.x), lim.minW, lim.maxW),
          h: clamp(resizing.h0 + (e.clientY - resizing.y), lim.minH, lim.maxH),
        };
        applyPos();
        return;
      }
      if (!drag || e.pointerId !== drag.id) return;
      lastDown = 0; // it's a drag, not half of a double-click
      pos = { x: e.clientX - drag.dx, y: e.clientY - drag.dy };
      applyPos();
    });
    const end = (e) => {
      if (resizing && e.pointerId === resizing.id) { resizing = null; savePos(); saveSize(); }
      if (drag && e.pointerId === drag.id) { drag = null; savePos(); }
    };
    root.addEventListener("pointerup", end);
    root.addEventListener("pointercancel", end);
    window.addEventListener("resize", onViewportResize);
    try { window.visualViewport && window.visualViewport.addEventListener("resize", onViewportResize); } catch { /* ignore */ }
  }

  function setDebug(on) {
    debug = !!on;
    try { localStorage.setItem(DEBUG_KEY, debug ? "1" : "0"); } catch { /* storage blocked */ }
    console.log("[TappedIn] debug " + (debug ? "ON: opened sockets, unparsed frames and DOM candidates are logged here" : "OFF"));
    render();
  }
  function debugDump() {
    let detect = null;
    try { detect = detectInfo(); } catch (e) { detect = { error: String(e && e.message || e).slice(0, 120) }; }
    return {
      v: VERSION, url: location.origin + location.pathname, plan: state.plan.plan + "/" + state.plan.state, room: state.room, urlRoom: urlRoom(), connected: state.connected, space: spaceDetected(),
      detect, knownIds: ids.size, sockets: diag.sockets, fetches: diag.fetches, requests: diag.reqs, domStats: diag.domStats, domLog: diag.domLog, panelLog: diag.panelLog, audioPlaying: audioPlaying(), graphqlOps: diag.ops, fiber: diag.fiber, health: diag.health, workers: diag.workers, rtc: diag.rtc, sse: diag.sse, clipboardLinks: diag.clip,
      own: diag.own, poll: { via: diag.poll.via, http: diag.poll.http, keys: diag.poll.keys, total: diag.poll.total, kept: diag.poll.kept, rounds: diag.poll.rounds, lastError: diag.poll.lastError, status: diag.poll.status },
      chatPass: diag.chat, unparsedFrames: diag.unparsed.slice(-10), domCandidates: diag.dom, samples: unresolvedSamples,
    };
  }
  function copyDebug() {
    const text = JSON.stringify(debugDump(), null, 1);
    navigator.clipboard.writeText(text).then(() => alert("Debug info copied — paste it to whoever's helping you fix this."), () => prompt("Copy this:", text));
  }

  // Wipes the panel only. Anything already synced stays on the dashboard.
  function clearPanel() {
    if (state.count && !confirm("Clear the panel and start counting from zero?\n\nYour dashboard keeps everything already synced.")) return;
    state.count = 0; state.feed = []; state.board = new Map(); state.emojiTotals = new Map();
    unresolvedSamples.length = 0;
    render();
  }

  function render() {
    if (!root) return;
    try { renderInner(); diag.health.renderError = null; } catch (err) {
      console.error("[TappedIn] render error", err);
      diag.health.renderError = String((err && err.message) || err).slice(0, 160);
      // never leave a half-drawn or blank panel: show a minimal one with the debug button
      try {
        root.replaceChildren(h("strong", { style: { fontSize: "13px" } }, "⠿ tapped", h("span", { style: { color: "#c6ff3d" } }, "in")),
          h("div", { style: { fontSize: "11px", color: "#ff4d6d", marginTop: "4px" } }, "display hiccup — click copy debug"), h("div", { style: { marginTop: "6px" } }, btn("copy debug", copyDebug)));
      } catch { /* ignore */ }
    }
  }
  // v1.25.1: a link to the dashboard, styled like the pill buttons. It's a link, so dragging (which ignores
  // clicks on links) and double-click reset keep working.
  const siteLink = () => h("a", { href: "https://tappedin.fun/dashboard", target: "_blank", rel: "noopener noreferrer", "data-tisite": "1",
    title: "Open your Tapped In dashboard in a new tab", draggable: "false",
    onpointerdown: (e) => e.stopPropagation(), onmousedown: (e) => e.stopPropagation(),
    style: { display: "inline-block", background: "#1b1b21", color: "#ededf0", border: "1px solid #26262e", textDecoration: "none",
      borderRadius: "7px", padding: "3px 9px", fontSize: "11px", fontWeight: "600", cursor: "pointer", marginRight: "4px", whiteSpace: "nowrap" } }, "open dashboard ↗");

  function renderInner() {
    const pill = isPill();
    root.setAttribute("data-mode", pill ? "pill" : "open");
    root.setAttribute("data-status", statusText());
    root.style.padding = pill ? "8px 10px" : "10px 12px";
    applySize();
    statusEl.textContent = statusText();
    statusEl.style.color = statusTone();
    const extra = [];
    if (spaceDetected() && state.count) extra.push(state.count + " reaction" + (state.count === 1 ? "" : "s"));
    if (state.listeners != null) extra.push(state.listeners + " in the room");
    if (panelPresent() && !state.room && !urlRoom()) extra.push("finding this Space's ID…");
    detailEl.textContent = extra.join(" · ");
    detailEl.style.display = extra.length ? "" : "none";

    root.replaceChildren(...[
      h("div", { "data-tidrag": "1", title: "Drag to move · double-click to reset size and position", style: { display: "flex", alignItems: "center", gap: "8px", cursor: "move", userSelect: "none", touchAction: "none", flexShrink: "0" } },
        h("strong", { style: { fontSize: "13px" } }, "⠿ tapped", h("span", { style: { color: "#c6ff3d" } }, "in")),
        h("span", { style: { marginLeft: "auto", display: "flex", flexShrink: "0", flexWrap: "wrap", justifyContent: "flex-end" } },
          spaceDetected() && !pill ? btn(isGrown() ? "shrink" : "grow", toggleGrow) : null,
          spaceDetected() || pos || size ? btn("reset", resetLayout) : null,
          spaceDetected() ? btn(state.min ? "+" : "–", () => { state.min = !state.min; render(); }) : null,
          !spaceDetected() || (panelPresent() && !state.room) ? btn("copy debug", copyDebug) : null,
          siteLink())),
      statusEl,
      detailEl,
    ].filter(Boolean));
    if (pill) { applyPos(); return; }

    root.append(syncEl);
    syncEl.textContent = "";
    if (state.title) root.append(h("div", { style: { marginTop: "4px", fontSize: "12px", fontWeight: "700", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } },
      state.title, state.host ? h("span", { style: { color: "#8b8b96", fontWeight: "400" } }, ` · @${state.host}`) : null));

    const topE = [...state.emojiTotals].sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (topE.length) root.append(h("div", { style: { marginTop: "6px", display: "flex", flexWrap: "wrap", gap: "8px", fontSize: "13px" } },
      topE.map(([e, n]) => h("span", null, h("span", { style: { fontVariantEmoji: "emoji" } }, e), h("span", { style: { color: "#8b8b96", fontSize: "11px", marginLeft: "2px" } }, n)))));
    const unnamed = can("feed") ? state.feed.filter((r) => !r.username).length : 0;
    // On Free, land on the emoji counts. A locked tab only opens when someone clicks it.
    const tab = isLocked(state.tab) && !state.tabPicked ? "emojis" : state.tab;
    // Locked features stay visible but dimmed, so it's clear what the full plan adds.
    const tb = (label, t) => {
      const el = btn(label, () => pick(t), tab === t);
      if (isLocked(t)) { el.style.opacity = "0.55"; el.title = TAB_NAME[t] + " is part of the full Tapped In plan"; el.setAttribute("data-tilocked", "1"); }
      return el;
    };
    if (spaceDetected()) {
      const jb = btn("Post to Jumbotron", postToJumbotron, tab === "post");
      if (isLocked("post")) { jb.style.opacity = "0.55"; jb.title = "Post to Jumbotron is part of the full Tapped In plan"; jb.setAttribute("data-tilocked", "1"); }
      root.append(h("div", { style: { marginTop: "8px" } }, jb));
    }
    root.append(h("div", { style: { marginTop: "8px", display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: "4px" } },
      tb("Feed", "feed"),
      tb("Leaderboard", "top"),
      tb("Emojis", "emojis"),
      tb("Giveaway", "give"),
      btn(debug ? "debug on" : "debug", () => setDebug(!debug), debug),
      btn("Clear", clearPanel),
      unnamed || debug ? h("span", { style: { marginLeft: "auto" } }, btn(unnamed ? `${unnamed} unnamed · copy debug` : "copy debug", copyDebug)) : null), bodyEl);
    bodyEl.replaceChildren();
    const row = (kids) => h("div", { style: { padding: "3px 0", borderBottom: "1px solid #1b1b21", display: "flex", gap: "6px", alignItems: "center" } }, kids);
    const who = (u) => u.username
      ? h("a", { href: `https://x.com/${u.username}`, target: "_blank", style: { color: "#ededf0", textDecoration: "none" } },
          u.displayName || u.username, h("span", { style: { color: "#8b8b96" } }, ` @${u.username}`))
      : u.userId && /^\d+$/.test(u.userId)
        ? h("a", { href: `https://x.com/i/user/${u.userId}`, target: "_blank", title: "Name not sent by X yet — click to open their profile", style: { color: "#8b8b96", textDecoration: "none" } },
            u.displayName || "unknown", ` · #${u.userId.slice(-5)} ↗`)
        : h("span", { style: { color: "#8b8b96" } }, u.displayName || "unknown");
    if (isLocked(tab)) {
      renderLocked(bodyEl, tab);
    } else if (tab === "post") {
      renderPost(bodyEl);
    } else if (tab === "give") {
      renderGiveaway(bodyEl);
    } else if (tab === "feed") {
      if (!state.feed.length) bodyEl.append(h("div", { style: { color: "#8b8b96" } }, state.room || spaceDetected() ? "Waiting for reactions…" : "Join a Space to start."));
      state.feed.forEach((r) => bodyEl.append(row([h("span", { style: { fontSize: "15px", fontVariantEmoji: "emoji" } }, r.emoji), who(r), r.dom ? h("span", { title: "Seen on screen (not from the chat feed): panel only, not synced", style: { color: "#8b8b96", fontSize: "10px", marginLeft: "auto" } }, "screen") : null])));
    } else if (tab === "emojis") {
      const all = [...state.emojiTotals].sort((a, b) => b[1] - a[1]);
      if (!all.length) bodyEl.append(h("div", { style: { color: "#8b8b96" } }, "No reactions yet."));
      const max = all.length ? all[0][1] : 1;
      const people = (e) => [...state.board.values()].filter((u) => u.emojis && u.emojis[e]).length;
      all.forEach(([e, n]) => bodyEl.append(row([
        h("span", { style: { fontSize: "16px", width: "22px", fontVariantEmoji: "emoji" } }, e),
        h("div", { style: { flex: "1", height: "8px", background: "#1b1b21", borderRadius: "4px", overflow: "hidden" } },
          h("div", { style: { width: `${Math.max(4, (n / max) * 100)}%`, height: "100%", background: "#c6ff3d", borderRadius: "4px" } })),
        h("span", { style: { fontWeight: "700", minWidth: "28px", textAlign: "right" } }, n),
        h("span", { style: { color: "#8b8b96", fontSize: "11px", minWidth: "54px", textAlign: "right" } }, `${people(e)} ppl`),
      ])));
    } else {
      // one line per person: #rank  name ........ total  🔥12 💯3 😂1  (wraps if long)
      [...state.board.values()].sort((a, b) => b.total - a.total).slice(0, 100).forEach((u, i) =>
        bodyEl.append(h("div", { "data-tileader": "1", style: { padding: "5px 0", borderBottom: "1px solid #1b1b21", display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "6px", rowGap: "2px" } },
          h("span", { style: { color: "#8b8b96", minWidth: "24px" } }, `#${i + 1}`),
          h("span", { style: { flex: "1 1 auto", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "150px" } }, who(u)),
          h("span", { style: { whiteSpace: "nowrap" } }, h("span", { style: { color: "#8b8b96" } }, "\u00b7 "), h("span", { style: { fontWeight: "800" } }, String(u.total)), " total"),
          h("span", { "data-tibreak": "1", style: { flexBasis: "100%", display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "4px 12px", paddingLeft: "30px" } },
            Object.entries(u.emojis || {}).sort((a, b) => b[1] - a[1]).map(([e, n]) =>
              h("span", { style: { whiteSpace: "nowrap" } }, h("span", { style: { fontVariantEmoji: "emoji" } }, e), " ", h("span", { style: { fontSize: "11px", color: "#bdbdc6" } }, String(n))))))));
    }
    if (resizeEl) root.append(resizeEl);
    applyPos();
  }

  window.__hoodwatch = {
    version: VERSION, debug: setDebug, diag, dump: debugDump,
    _parse: parse, _parseAll: parseAll, _learn: learn, _ids: ids, _roster: roster, _state: state, _wholeEmoji: wholeEmoji,
    _setPlan: (p) => { setPlan(p); render(); }, _startGiveaway: startGiveaway, _plan: () => state.plan, _can: can, _normalizeEmoji: normalizeEmoji, _qualify: qualify, _graphemes: graphemes, _mergeEmojiKeys: mergeEmojiKeys, _baseEmoji: baseEmoji, _buildPost: buildPost, _postToJumbotron: postToJumbotron, _drawCard: drawCard, _countToward: countToward, _giveawayChoices: giveawayChoices, _givePool: givePool, _give: give, _namedPeople: namedPeople, _parseGiveHandles: parseGiveHandles, _drawFair: drawFair, SPACE_REACTIONS,
    _handleFrame: handleFrame, _onAccessChat: onAccessChat, _ownChat: ownChat, _takeHistory: takeHistory, _parseDeepAll: parseDeepAll, _onChatMessage: onChatMessage, _domProcess: domProcess, _urlRoom: urlRoom,
    _spaceDetected: spaceDetected, _fiberScan: fiberScan, _panelHealth: panelHealth, _panel: panel, _panelTick: panelTick, _candidates: candidates, _findPanel: findPanel, _detectInfo: detectInfo, _statusText: statusText, _attach: attachPanel, _checkSpace: checkSpace,
    _applyPos: applyPos, _resetLayout: resetLayout, _sizeLimits: sizeLimits,
    _setPanelBox: (box) => {
      if (!box) { resetLayout(); return; }
      if (typeof box.x === "number" && typeof box.y === "number") pos = { x: box.x, y: box.y };
      if (typeof box.w === "number" && typeof box.h === "number") size = { w: box.w, h: box.h };
      savePos(); saveSize(); applyPos(); render();
    },
    _getPanelBox: () => ({ pos: pos ? { x: pos.x, y: pos.y } : null, size: size ? { w: size.w, h: size.h } : null }),
  };
  startDomObserver();
  bootUi();
})();
