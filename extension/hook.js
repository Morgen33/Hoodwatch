[... earlier output omitted: 971 lines, 49179 characters dropped from the start ...]
    try { return !!(document.body && document.querySelector(SPACE_UI_SEL)); } catch { return false; }
  }
  function spaceDetected() {
    return !!(state.connected || state.room || urlRoom() || spaceUiPresent());
  }
  function inSpaceContext() { return spaceDetected(); }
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
    for (let n = p.firstChild; n; n = n.nextSibling) if (n !== el && n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.nodeValue)) return true;
    return false;
  }
  function domProcess(root) {
    const cands = domCandidates(root);
    if (!cands.length) return;
    if (cands.length > 3) { dlog("DOM: skipped bulk render of", cands.length, "emoji"); return; }
    for (const c of cands) {
      const el = c.el;
      let why = null;
      if (el.closest && el.closest(DOM_EXCLUDE)) why = "excluded container";
      else if (inlineInName(el)) why = "inline in a name";
      else if (!inSpaceContext()) why = "not in a Space";
      if (why) { dlog("DOM reject:", why, c.emoji); continue; }
      const now = Date.now();
      const e = normalizeEmoji(c.emoji) || c.emoji;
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
  function domResolve(r) {
    if (socketHealthy()) return;
    const dup = recentSocket.some((x) => x.r.emoji === r.emoji && Math.abs(x.t - r.ts) < 4000 && sameWho(x.r, r));
    if (dup) { dlog("DOM event matched a socket event, dropped", r.emoji); return; }
    dlog("DOM fallback COUNT", r.emoji, r.username || "(unknown)");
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


  const SPACE_REACTIONS = ["😂", "😲", "😢", "💜", "💯", "👏", "✊", "👍", "👎", "👋"];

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
      for (const e of choices) wrap.append(btn(e, () => { give.emoji = e; render(); }, give.emoji === e));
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
          "@" + g.handle, g.emoji || null, h("span", { style: { marginLeft: "auto" } }, btn(give.copied === g.handle ? "Copied" : "Copy", () => copyWinner(g.handle)))));
      });
    }
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data || !e.data[TAG] || e.data.dir !== "in") return;
    if (e.data.type === "sync") { state.sync = e.data.data; render(); }
    if (e.data.type === "plan") { setPlan(e.data.data); render(); }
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
      upgradeUrl: /^https:\/\/(tappedin\.fun|tappedin-spaces\.vercel\.app)\//.test(p.upgradeUrl || "") ? p.upgradeUrl : "https://tappedin.fun/#pricing" };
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
      h("div", { style: Object.assign({}, muted, { fontSize: "12px", fontFamily: "system-ui, sans-serif", fontVariantEmoji: "text" }) }, "Free shows the live emoji counts. Unlock everything with Tapped In — $12/mo, 14 days free, or hold 1 HER ERA."),
      note ? h("div", { style: Object.assign({}, muted, { marginTop: "6px" }) }, note) : null,
      h("div", { style: { marginTop: "8px", display: "flex", alignItems: "center", flexWrap: "wrap", rowGap: "4px" } },
        h("a", { href: state.plan.upgradeUrl, target: "_blank", rel: "noopener noreferrer", "data-tiupgrade": "1",
          style: { background: "#c6ff3d", color: "#0b0b0d", borderRadius: "7px", padding: "3px 9px", fontSize: "11px", fontWeight: "700", textDecoration: "none", marginRight: "6px" } }, "See plans"),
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
        background: "rgba(11,11,13,.96)", color: "#ededf0", font: '12px/1.4 system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"', fontVariantEmoji: "emoji",
        border: "1px solid #26262e", borderRadius: "12px", padding: "10px 12px",
        boxShadow: "0 10px 40px rgba(0,0,0,.6)",
        pointerEvents: "auto", isolation: "isolate",
      } });
      // Top layer so a Space dialog / dock overlay cannot cover the panel. manual = no light-dismiss.
      try { root.setAttribute("popover", "manual"); } catch { /* old engine */ }
      try { root.style.setProperty("font-variant-emoji", "emoji"); } catch { /* ignore */ }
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

  function checkSpace() {
    attachPanel();
    const now = spaceDetected();
    if (now !== lastSpaceSeen) {
      lastSpaceSeen = now;
      if (now) state.min = false;
      render();
    }
  }
  let lastSpaceSeen = false;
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
  function copyDebug() {
    const text = JSON.stringify({
      v: VERSION, plan: state.plan.plan + "/" + state.plan.state, room: state.room, urlRoom: urlRoom(), connected: state.connected, space: spaceDetected(),
      knownIds: ids.size, sockets: diag.sockets, fetches: diag.fetches, unparsedFrames: diag.unparsed,
      domCandidates: diag.dom, samples: unresolvedSamples,
    }, null, 1);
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
    try { renderInner(); } catch (err) { console.error("[TappedIn] render error", err); }
  }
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
    detailEl.textContent = extra.join(" · ");
    detailEl.style.display = extra.length ? "" : "none";

    root.replaceChildren(...[
      h("div", { "data-tidrag": "1", title: "Drag to move · double-click to reset size and position", style: { display: "flex", alignItems: "center", gap: "8px", cursor: "move", userSelect: "none", touchAction: "none", flexShrink: "0" } },
        h("strong", { style: { fontSize: "13px" } }, "⠿ tapped", h("span", { style: { color: "#c6ff3d" } }, "in")),
        h("span", { style: { marginLeft: "auto", display: "flex", flexShrink: "0", flexWrap: "wrap", justifyContent: "flex-end" } },
          spaceDetected() && !pill ? btn(isGrown() ? "shrink" : "grow", toggleGrow) : null,
          spaceDetected() || pos || size ? btn("reset", resetLayout) : null,
          spaceDetected() ? btn(state.min ? "+" : "–", () => { state.min = !state.min; render(); }) : null)),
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
      topE.map(([e, n]) => h("span", null, e, h("span", { style: { color: "#8b8b96", fontSize: "11px", marginLeft: "2px" } }, n)))));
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
      state.feed.forEach((r) => bodyEl.append(row([h("span", { style: { fontSize: "15px" } }, r.emoji), who(r), r.dom ? h("span", { title: "Seen on screen (not from the chat feed): panel only, not synced", style: { color: "#8b8b96", fontSize: "10px", marginLeft: "auto" } }, "screen") : null])));
    } else if (tab === "emojis") {
      const all = [...state.emojiTotals].sort((a, b) => b[1] - a[1]);
      if (!all.length) bodyEl.append(h("div", { style: { color: "#8b8b96" } }, "No reactions yet."));
      const max = all.length ? all[0][1] : 1;
      const people = (e) => [...state.board.values()].filter((u) => u.emojis && u.emojis[e]).length;
      all.forEach(([e, n]) => bodyEl.append(row([
        h("span", { style: { fontSize: "16px", width: "22px" } }, e),
        h("div", { style: { flex: "1", height: "8px", background: "#1b1b21", borderRadius: "4px", overflow: "hidden" } },
          h("div", { style: { width: `${Math.max(4, (n / max) * 100)}%`, height: "100%", background: "#c6ff3d", borderRadius: "4px" } })),
        h("span", { style: { fontWeight: "700", minWidth: "28px", textAlign: "right" } }, n),
        h("span", { style: { color: "#8b8b96", fontSize: "11px", minWidth: "54px", textAlign: "right" } }, `${people(e)} ppl`),
      ])));
    } else {
      // one line per person: #rank  name ........ total  🔥12 💯3 😂1  (wraps if long)
      [...state.board.values()].sort((a, b) => b.total - a.total).slice(0, 100).forEach((u, i) =>
        bodyEl.append(h("div", { style: { padding: "5px 0", borderBottom: "1px solid #1b1b21", display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: "6px", rowGap: "2px" } },
          h("span", { style: { color: "#8b8b96", minWidth: "24px" } }, `#${i + 1}`),
          h("span", { style: { flex: "1 1 auto", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "150px" } }, who(u)),
          h("span", { style: { marginLeft: "auto", display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "baseline", gap: "6px" } },
            h("span", { style: { fontWeight: "800" } }, u.total),
            Object.entries(u.emojis || {}).sort((a, b) => b[1] - a[1]).map(([e, n]) =>
              h("span", { style: { whiteSpace: "nowrap" } }, e, h("span", { style: { fontSize: "11px", color: "#bdbdc6", marginLeft: "1px" } }, n)))))));
    }
    if (resizeEl) root.append(resizeEl);
    applyPos();
  }

  window.__hoodwatch = {
    version: VERSION, debug: setDebug, diag,
    _parse: parse, _parseAll: parseAll, _learn: learn, _ids: ids, _roster: roster, _state: state, _wholeEmoji: wholeEmoji,
    _setPlan: (p) => { setPlan(p); render(); }, _startGiveaway: startGiveaway, _plan: () => state.plan, _can: can, _normalizeEmoji: normalizeEmoji, _qualify: qualify, _graphemes: graphemes, _mergeEmojiKeys: mergeEmojiKeys, _baseEmoji: baseEmoji, _buildPost: buildPost, _postToJumbotron: postToJumbotron, _drawCard: drawCard, _countToward: countToward, _giveawayChoices: giveawayChoices, _givePool: givePool, _give: give, _namedPeople: namedPeople, _parseGiveHandles: parseGiveHandles, _drawFair: drawFair, SPACE_REACTIONS,
    _handleFrame: handleFrame, _onAccessChat: onAccessChat, _ownChat: ownChat, _takeHistory: takeHistory, _parseDeepAll: parseDeepAll, _onChatMessage: onChatMessage, _domProcess: domProcess, _urlRoom: urlRoom,
    _spaceDetected: spaceDetected, _statusText: statusText, _attach: attachPanel, _checkSpace: checkSpace,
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
