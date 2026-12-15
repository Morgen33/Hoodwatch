// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v1253.test.js
// v1.25.3: X's Space preview (/i/spaces/<id>/peek, or a dialog with "Start listening") is pre-join: not "listening",
// nothing counted/synced/joined until she's in. The preview's Space id is carried over when she joins.
// The "open dashboard" link is shown in every state.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
const ID = '1kEgpqLBdWgpME';
const peekHtml = '<div id="pk" role="dialog"><span>REC</span><span>Reality Check: Can a Post Become a Market? Live with Kash</span><span>CHESUS</span><span>Host</span><span>Kenny Powerz</span><span>AnIdiot</span><span>41 other listeners</span><label>Listen anonymously</label><button><span>Start listening</span></button><div id="panim"></div></div>';
const joinedHtml = '<div id="dlg" role="dialog"><div id="hdr"><span>Live</span><span>Reality Check: Can a Post Become a Market? Live with Kash</span><button><span>Leave</span></button><span>42 listening</span></div><div id="grid"><div><span>CHESUS</span><span>Host</span></div></div><div id="anim"></div><button><span>Request to speak</span></button></div>';
function setup(url, body) {
  const dom = new JSDOM('<!doctype html><body><div id="holder">' + (body || '') + '</div></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), clone() { return { json: () => Promise.resolve({}) }; } });
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  return { w, d: w.document, posted, hw: w.__hoodwatch, st: () => w.__hoodwatch._state };
}
async function react(t, parent, emoji) { const s = t.d.createElement('span'); s.textContent = emoji; parent.appendChild(s); await wait(150); }
const link = (t) => t.d.querySelector('[data-tappedin] a[data-tisite]');
(async () => {
  // 1. on /peek with the preview dialog: pre-join
  {
    const t = setup('https://x.com/i/spaces/' + ID + '/peek', peekHtml);
    t.hw._panelTick(true); t.hw._checkSpace(); await wait(100);
    const root = t.d.querySelector('[data-tappedin]');
    ok(t.hw._spaceDetected() === false, '/peek is not detected as being in the Space');
    ok(root.getAttribute('data-status') === 'Space found, press Start listening', 'status says "Space found, press Start listening": ' + root.getAttribute('data-status'));
    ok(t.st().room == null, 'no room joined on /peek');
    ok(!t.posted.some(p => p.type === 'join' || p.type === 'heartbeat'), 'nothing joined/heartbeat on /peek');
    ok(!!link(t), 'site link visible on the preview');
    const before = t.st().count || 0;
    await react(t, t.d.getElementById('panim'), '👏');
    await wait(7000);
    ok((t.st().count || 0) === before, 'reactions on the preview are not counted');
    ok(!t.posted.some(p => p.type === 'reaction' || p.type === 'join'), 'nothing synced on the preview');
    // 2. she presses Start listening: back to /home, the Space panel appears
    t.d.getElementById('holder').innerHTML = joinedHtml;
    t.w.history.pushState({}, '', '/home');
    t.hw._panelTick(true); t.hw._checkSpace(); await wait(100);
    ok(t.hw._spaceDetected() === true, 'after joining, the Space is detected');
    ok(t.st().room === ID, 'the id from /peek is carried over: ' + t.st().room);
    ok(t.posted.some(p => p.type === 'join' && p.data && p.data.room === ID), 'join posted for the preview id');
    ok(root.getAttribute('data-status') === 'listening', 'status is listening once in: ' + root.getAttribute('data-status'));
    ok(!!link(t), 'site link visible in the full panel');
    const min = [...root.querySelectorAll('button')].find(b => b.textContent === '–');
    min && min.click(); await wait(50);
    ok(t.st().min === true && !!link(t), 'site link visible when minimised');
  }
  // 3. she closes the preview without joining: no row, back to idle
  {
    const t = setup('https://x.com/i/spaces/' + ID + '/peek', peekHtml);
    t.hw._panelTick(true); t.hw._checkSpace();
    t.d.getElementById('holder').innerHTML = '';
    t.w.history.pushState({}, '', '/home');
    t.hw._panelTick(true); t.hw._checkSpace(); await wait(50);
    const root = t.d.querySelector('[data-tappedin]');
    ok(root.getAttribute('data-status') === 'no Space detected', 'after closing the preview: no Space detected');
    ok(!t.posted.some(p => p.type === 'join' || p.type === 'leave'), 'no join/leave posted');
  }
  // 4. a "Start listening" dialog on /home (no /peek in the URL) is also pre-join
  {
    const t = setup('https://x.com/home', peekHtml);
    t.hw._panelTick(true); t.hw._checkSpace(); await wait(50);
    const root = t.d.querySelector('[data-tappedin]');
    ok(t.hw._spaceDetected() === false && root.getAttribute('data-status') === 'Space found, press Start listening', 'Start listening dialog on /home is pre-join: ' + root.getAttribute('data-status'));
    ok(!!link(t), 'site link visible on the Start listening dialog');
  }
  // 5. idle link
  {
    const t = setup('https://x.com/home', '');
    t.hw._checkSpace();
    ok(!!link(t), 'site link visible when idle');
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
