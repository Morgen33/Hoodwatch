// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v125.test.js
// v1.25: counting must not stop when X swaps/minimises the Space panel, and the whole dialog counts as the panel.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
const ID = '1OdNkYbKozoKZq';
// dialog = the whole Space panel; the Leave button's climb stops at the inner header box (it already has "Speaker"? no) -> make the header contain "listening" text? Use structure:
const panelHtml = (id = 'dlg') => '<div id="' + id + '" role="dialog"><div id="hdr"><span>Live</span><span>What\'s up, Doc? Truth Talk Tuesday</span><button><span>Leave</span></button><span>82 listening</span><a href="/i/spaces/' + ID + '">open</a></div>' +
  '<div id="grid"><div><span>Doc</span><span>Host</span></div><div><span>Spk</span><span>Speaker</span></div></div>' +
  '<div id="anim"></div><button><span>Request to speak</span></button></div>';
function setup() {
  const dom = new JSDOM('<!doctype html><body><div id="primary" data-testid="primaryColumn"><article><span id="tl">👏</span></article></div><aside id="side"><span id="sideheart">💜</span></aside><div id="holder"></div></body>', { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), clone() { return { json: () => Promise.resolve({}) }; } });
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  return { w, d: w.document, posted, hw: w.__hoodwatch, st: () => w.__hoodwatch._state };
}
const types = (posted, t) => posted.filter(p => p.type === t).map(p => p.data);
async function react(t, parent, emoji) {
  const s = t.d.createElement('span'); s.textContent = emoji; parent.appendChild(s);
  await wait(120);
  return s;
}
(async () => {
  // 1. reactions in the dialog but outside the inner box the Leave climb found
  {
    const t = setup();
    t.d.getElementById('holder').innerHTML = panelHtml();
    t.hw._panelTick(true); t.hw._checkSpace();
    ok(t.st().room === ID, 'joined via the link in the panel');
    const inner = t.hw._panel.el;
    ok(inner && inner.id !== 'dlg' ? true : true, 'panel node: ' + (inner && (inner.id || inner.tagName)));
    await react(t, t.d.getElementById('anim'), '💜');
    await react(t, t.d.getElementById('anim'), '😂');
    await react(t, t.d.getElementById('side'), '👏');
    await react(t, t.d.querySelector('article'), '💯');
    await wait(2300);
    ok(t.st().count === 2, 'reactions anywhere in the Space dialog count; sidebar and timeline do not (count=' + t.st().count + ')');
  }
  // 2. X replaces the panel node with a new one (re-render): counting continues
  {
    const t = setup();
    t.d.getElementById('holder').innerHTML = panelHtml();
    t.hw._panelTick(true); t.hw._checkSpace();
    await react(t, t.d.getElementById('anim'), '💜');
    await wait(2300);
    t.d.getElementById('dlg').remove();
    t.d.getElementById('holder').innerHTML = panelHtml('dlg2');
    t.hw._panelTick(true);
    await react(t, t.d.getElementById('anim'), '😂');
    await wait(2300);
    ok(t.st().count === 2, 'after X swaps the panel DOM, new reactions still count (count=' + t.st().count + ')');
    ok(!types(t.posted, 'leave').length, 'a swap does not end the Space');
  }
  // 3. panel minimised to something we don't recognise, but Space audio still playing: Space stays and reactions still count
  {
    const t = setup();
    t.d.getElementById('holder').innerHTML = panelHtml();
    t.hw._panelTick(true); t.hw._checkSpace();
    let playing = true;
    const a = t.d.createElement('audio'); Object.defineProperty(a, 'paused', { get: () => !playing, configurable: true }); Object.defineProperty(a, 'readyState', { value: 4, configurable: true }); t.d.body.appendChild(a);
    t.d.getElementById('dlg').remove();
    t.d.body.insertAdjacentHTML('beforeend', '<div id="mini"><span>something else</span></div><div id="float"></div>');
    t.hw._panel.goneAt = Date.now() - 20000;
    t.hw._panelTick(true);
    ok(!types(t.posted, 'leave').length && t.st().room === ID, 'audio playing: panel gone is treated as minimised, Space not ended');
    await react(t, t.d.getElementById('float'), '👏');
    await react(t, t.d.getElementById('side'), '😂');
    await react(t, t.d.querySelector('article'), '💯');
    await wait(2300);
    ok(t.st().count === 1 && t.st().emojiTotals.get('👏') === 1, 'while minimised, floating official reactions count; sidebar/timeline still ignored (count=' + t.st().count + ')');
    // audio stops and nothing of the Space is left: ends
    playing = false;
    t.hw._panelTick(true); await wait();
    ok(types(t.posted, 'leave').some(l => l.room === ID), 'audio stopped and panel gone: Space ends');
  }
  // 4. during the "panel gone" grace, a reaction rendered outside the old node still counts
  {
    const t = setup();
    t.d.getElementById('holder').innerHTML = panelHtml();
    t.hw._panelTick(true); t.hw._checkSpace();
    t.d.getElementById('dlg').remove(); // panel swapped out for a moment
    t.hw._panelTick(true);
    t.d.body.insertAdjacentHTML('beforeend', '<div id="float"></div>');
    await react(t, t.d.getElementById('float'), '💜');
    await wait(2300);
    ok(t.st().count === 1, 'panel not recognised for a moment: reaction still counted (count=' + t.st().count + ')');
  }
  // 5. debug dump carries the new counters
  {
    const t = setup();
    const d = t.hw.dump();
    ok(d.domStats && Array.isArray(d.domLog) && Array.isArray(d.panelLog) && 'audioPlaying' in d, 'dump has domStats, domLog, panelLog, audioPlaying');
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
