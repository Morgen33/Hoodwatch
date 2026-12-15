// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v125hearts.test.js
// v1.25: heart colours from X's new tray count inside the Space panel only; ♥ variants fold into ❤️.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
const PANEL = '<div id="dlg" role="dialog"><div id="hdr"><span>Live</span><span>Heart Space</span><button><span>Leave</span></button><span>82 listening</span><a href="/i/spaces/1HeartSpace01">open</a></div>' +
  '<div id="grid"><div><span>Auny🧡</span><span>Speaker</span></div><div><span>Maple </span><img alt="🇨🇦" src="https://abs-0.twimg.com/emoji/v2/svg/1f1e8-1f1e6.svg"></div></div>' +
  '<div id="anim"></div><button><span>Request to speak</span></button></div>';
function setup() {
  const dom = new JSDOM('<!doctype html><body><div data-testid="primaryColumn"><article><span>💜</span></article></div><aside id="side"><span>Live on X</span><span id="auny">Auny🧡</span><span>50 listening</span><span id="sideheart">💚</span></aside><div id="holder">' + PANEL + '</div></body>', { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), clone() { return { json: () => Promise.resolve({}) }; } });
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  w.__hoodwatch._panelTick(true); w.__hoodwatch._checkSpace();
  return { w, d: w.document, posted, hw: w.__hoodwatch, st: () => w.__hoodwatch._state };
}
const types = (posted, t) => posted.filter(p => p.type === t).map(p => p.data);
(async () => {
  const t = setup();
  const N = t.hw._normalizeEmoji;
  ok(['\u2665', '\u2665\uFE0F', '\u2665\uFE0E', '\u2764', '\u2764\uFE0E', '\u2764\uFE0F'].every(h => N(h) === '❤️'), '♥ ♥︎ ♥️ ❤ ❤︎ ❤️ all normalise to ❤️');
  const set = t.hw.SPACE_REACTIONS;
  ok(['❤️', '🧡', '💛', '💚', '💙', '💜', '🤎', '🖤', '🩷'].every(h => set.includes(h)), 'all nine tray hearts are in the counted set');
  ok(!['🤍', '🩵', '🩶', '🔥'].some(h => set.includes(h)), '🤍 🩵 🩶 and 🔥 are not');
  ok(t.st().room === '1HeartSpace01', 'joined the Space');
  const anim = t.d.getElementById('anim');
  const hearts = ['❤️', '🧡', '💛', '💚', '💙', '🤎', '🖤', '🩷', '\u2665', '🤍', '🩵', '🩶', '🔥', '🇫🇷'];
  for (const h of hearts) { const s = t.d.createElement('span'); s.textContent = h; anim.appendChild(s); await wait(80); }
  // hearts in names inside the panel, and in the sidebar / timeline
  t.hw._domProcess(t.d.getElementById('grid'));
  t.hw._domProcess(t.d.getElementById('side'));
  t.hw._domProcess(t.d.getElementById('auny'));
  t.hw._domProcess(t.d.getElementById('sideheart'));
  t.hw._domProcess(t.d.querySelector('article'));
  await wait(2400);
  const tot = t.st().emojiTotals;
  for (const h of ['❤️', '🧡', '💛', '💚', '💙', '🤎', '🖤', '🩷']) ok((tot.get(h) || 0) >= 1, h + ' animated in the panel counts (' + (tot.get(h) || 0) + ')');
  ok(tot.get('❤️') === 2, 'plain ♥ counts as ❤️ (❤️ total ' + tot.get('❤️') + ')');
  ok(!tot.has('🤍') && !tot.has('🩵') && !tot.has('🩶') && !tot.has('🔥') && !tot.has('🇫🇷'), '🤍 🩵 🩶 🔥 flags not counted');
  ok(!tot.has('💜'), 'sidebar/timeline 💜 and name hearts not counted');
  ok(t.st().count === 9, 'nine panel hearts counted, nothing else (count=' + t.st().count + ')');
  await wait(7000);
  const sent = types(t.posted, 'reaction');
  ok(sent.length === 9 && sent.every(x => x.room === '1HeartSpace01'), 'the nine on-screen hearts are synced to the dashboard (' + sent.length + ')');
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
