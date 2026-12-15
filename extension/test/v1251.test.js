// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v1251.test.js
// v1.25.1: the idle pill has an "open dashboard ↗" link to https://tappedin.fun/dashboard.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
function setup(html = '<!doctype html><body></body>') {
  const dom = new JSDOM(html, { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), clone() { return { json: () => Promise.resolve({}) }; } });
  w.eval(src);
  return { w, d: w.document, hw: w.__hoodwatch };
}
(async () => {
  // idle: no Space
  {
    const t = setup();
    t.hw._checkSpace();
    const root = t.d.querySelector('[data-tappedin]');
    ok(root.getAttribute('data-status') === 'no Space detected', 'idle pill: no Space detected');
    const a = root.querySelector('a[data-tisite]');
    ok(!!a, 'idle pill has the site link');
    ok(a && a.textContent === 'open dashboard ↗', 'label is "open dashboard ↗": ' + (a && a.textContent));
    ok(a && a.getAttribute('href') === 'https://tappedin.fun/dashboard', 'links to https://tappedin.fun/dashboard');
    ok(a && a.getAttribute('target') === '_blank' && /noopener/.test(a.getAttribute('rel') || ''), 'opens in a new tab');
    const reset = [...root.querySelectorAll('button')].find(b => b.textContent === 'reset');
    const dbg = [...root.querySelectorAll('button')].find(b => b.textContent === 'copy debug');
    ok(a && dbg && a.style.borderRadius === dbg.style.borderRadius && a.style.background === dbg.style.background && a.style.fontSize === dbg.style.fontSize, 'styled like the existing pill buttons');
    // pressing on the link must not start a drag or move the pill
    const before = JSON.stringify(t.hw._getPanelBox());
    a.dispatchEvent(new t.w.MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    a.dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 10, clientY: 10 }));
    t.d.dispatchEvent(new t.w.MouseEvent('pointermove', { bubbles: true, clientX: 200, clientY: 200 }));
    t.d.dispatchEvent(new t.w.MouseEvent('mousemove', { bubbles: true, clientX: 200, clientY: 200 }));
    t.d.dispatchEvent(new t.w.MouseEvent('pointerup', { bubbles: true }));
    t.d.dispatchEvent(new t.w.MouseEvent('mouseup', { bubbles: true }));
    ok(JSON.stringify(t.hw._getPanelBox()) === before, 'pressing and moving on the link does not drag the pill');
    ok(!!root.querySelector('[data-tidrag]'), 'drag handle still present');
  }
  // in a Space: link still shown (v1.25.3) (header keeps grow/reset/minimise)
  {
    const t = setup('<!doctype html><body><div id="sp" role="dialog"><div><span>Live</span><span>Some Space</span><button><span>Leave</span></button><span>12 listening</span></div><button><span>Request to speak</span></button></div></body>');
    t.hw._panelTick(true); t.hw._checkSpace();
    const root = t.d.querySelector('[data-tappedin]');
    ok(t.hw._spaceDetected() === true && !!root.querySelector('a[data-tisite]'), 'in a Space the link is still shown (v1.25.3: always visible)');
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
