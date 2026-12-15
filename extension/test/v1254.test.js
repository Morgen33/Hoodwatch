// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v1254.test.js
// v1.25.4: no phantom Space rows from chat passes for other Spaces; listener counts from the panel are saved;
// leaderboard shows "#1 name · 35 total" with "emoji count" breakdown; digits use text presentation.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
const REAL = '1pegkVaeaPzWON', OTHER = '1pegPmzlnJMzMk';
const frame = (room, sender, bodyObj) => JSON.stringify({ kind: 1, payload: JSON.stringify({ room, sender, body: JSON.stringify(bodyObj) }) });
const PANEL = (listen, link = true) => '<div id="sp" role="dialog"><div><span>Live</span><span>Shill &amp; Chill (Crypto Talk, Hyperliquid, &amp; Giveaways)</span><button><span>Leave</span></button>' + (link ? '<a href="/i/spaces/' + REAL + '">open</a>' : '') + '</div>' +
  '<div id="grid"><div><span>Steppa</span><span>Host</span></div></div><div id="anim"></div><div><span>' + listen + '</span></div><button><span>Request to speak</span></button></div>';
const meta = (id, title) => ({ data: { audioSpace: { metadata: { rest_id: id, title, state: 'Running' }, participants: { admins: [] } } } });
function setup(body) {
  const dom = new JSDOM('<!doctype html><body><div id="holder">' + (body || '') + '</div><aside><span>Live on X</span><a href="/i/spaces/' + OTHER + '">Hood Morning</a></aside></body>', { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), clone() { return { json: () => Promise.resolve({}) }; } });
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  return { w, d: w.document, posted, hw: w.__hoodwatch, st: () => w.__hoodwatch._state };
}
const send = (w, type, data) => w.dispatchEvent(new w.MessageEvent('message', { source: w, data: { [TAG]: true, dir: 'in', type, data } }));
const PAID = { plan: 'host', state: 'ok', features: { feed: true, leaderboard: true, giveaway: true, post: true } };
(async () => {
  // 1. phantom: chat pass for a sidebar Space while in the real one
  {
    const t = setup(PANEL('62 listening'));
    t.hw._panelTick(true); t.hw._checkSpace(); await wait();
    ok(t.st().room === REAL, 'joined the Space on screen: ' + t.st().room);
    t.hw._learn(meta(REAL, 'Shill & Chill (Crypto Talk, Hyperliquid, & Giveaways)'));
    t.hw._learn(meta(OTHER, 'Hood Morning | Robinhood NFTS | HoodStreet Media'));
    t.posted.length = 0;
    t.hw._onAccessChat({ room_id: OTHER });
    await wait();
    ok(t.st().room === REAL, 'chat pass for another Space does not switch rooms: ' + t.st().room);
    ok(!t.posted.some(p => (p.type === 'join' || p.type === 'leave') && p.data && p.data.room === OTHER), 'no join/leave posted for the other Space');
    t.hw._onAccessChat({ room_id: REAL });
    ok(t.st().room === REAL, 'chat pass for the current Space is fine');
  }
  // 2. chat pass for another Space before the id is known, panel shows a different title
  {
    const t = setup(PANEL('62 listening', false));
    t.hw._learn(meta(OTHER, 'Hood Morning | Robinhood NFTS | HoodStreet Media'));
    t.hw._panelTick(true);
    t.st().room = null;
    t.hw._onAccessChat({ room_id: OTHER });
    ok(t.st().room !== OTHER, 'chat pass whose title differs from the panel is not joined: ' + t.st().room);
  }
  // 3. occupancy from "N listening" while our own chat connection delivers reactions
  {
    const t = setup(PANEL('62 listening'));
    t.hw._panelTick(true); t.hw._checkSpace(); await wait();
    t.hw._onChatMessage('chatframe', JSON.stringify({ kind: 1 }));
    t.hw._panelTick(true); await wait();
    const occ = t.posted.filter(p => p.type === 'occupancy');
    ok(occ.length >= 1 && occ[0].data.listeners === 62 && occ[0].data.room === REAL, 'occupancy 62 saved from the panel: ' + JSON.stringify(occ.map(o => o.data)));
  }
  // 4. "41 other listeners" wording
  {
    const t = setup(PANEL('41 other listeners'));
    t.hw._panelTick(true); t.hw._checkSpace(); await wait();
    const occ = t.posted.filter(p => p.type === 'occupancy');
    ok(occ.length >= 1 && occ[0].data.listeners === 41, '"41 other listeners" read as 41: ' + JSON.stringify(occ.map(o => o.data.listeners)));
  }
  // 5. leaderboard layout + digit presentation
  {
    const t = setup(PANEL('62 listening'));
    t.hw._panelTick(true); t.hw._checkSpace();
    send(t.w, 'plan', PAID); await wait();
    t.hw._ownChat.cfg = { room: REAL };
    const ppl = [['1', 'vibatron', 'Vibatron', '❤️'], ['1', 'vibatron', 'Vibatron', '✊'], ['2', 'nytewolf22', 'NyteWolf22', '😂']];
    for (const [id, u, n, e] of ppl) t.hw._onChatMessage('chatframe', frame(REAL, { twitter_id: id, username: u, display_name: n }, { type: 2, body: e }));
    await wait(50);
    t.st().tab = 'top'; t.st().tabPicked = true;
    const tabBtn = [...t.d.querySelectorAll('[data-tappedin] button')].find(b => b.textContent === 'Leaderboard');
    tabBtn && tabBtn.click(); await wait(50);
    const rows = [...t.d.querySelectorAll('[data-tileader]')];
    ok(rows.length === 2, 'leaderboard rows rendered: ' + rows.length + ' board=' + t.st().board.size);
    if (rows[0]) {
      const txt = rows[0].textContent.replace(/\s+/g, ' ');
      ok(/Vibatron @vibatron\s*· 2 total/.test(txt), 'row reads "name · N total": ' + txt);
      const br = rows[0].querySelector('[data-tibreak]');
      const parts = br ? [...br.children].map(c => c.textContent.replace(/\s+/g, ' ').trim()) : [];
      ok(parts.length === 2 && parts.every(p => /^\S+ \d+$/.test(p)), 'breakdown is emoji then count: ' + JSON.stringify(parts));
      ok(txt.indexOf('total') < txt.indexOf(parts[0] || 'zz'), 'total comes before the breakdown');
    }
    const root = t.d.querySelector('[data-tappedin]');
    ok(root.style.fontVariantEmoji === 'text', 'panel uses text presentation for digits: ' + root.style.fontVariantEmoji);
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
