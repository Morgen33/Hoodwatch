// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v124.test.js
// v1.24: DOM fallback scoped to the Space panel + only X's 10 reactions; id from React data; panel stays visible.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
const PANEL = '<div id="sp" role="dialog"><div><span>Live</span><span>New York Russians vs. Bronx Italians</span><button aria-label="Minimize"></button><button><span>Leave</span></button></div>' +
  '<div id="grid"><div id="cell1"><a href="/elitehost"><img alt="" src="https://pbs.twimg.com/profile_images/1/a.jpg"></a><span>Elite Host</span><span>Host</span></div>' +
  '<div id="cell2"><span>Maple </span><img id="flagimg" alt="🇨🇦" src="https://abs-0.twimg.com/emoji/v2/svg/1f1e8-1f1e6.svg"><span>Speaker</span></div></div>' +
  '<div id="anim"></div><div><span>542 listening</span></div><button><span>Request to speak</span></button>' +
  '<div id="picker"><button id="pick1"><span>💜</span></button><button><span>😂</span></button></div></div>';
const SIDEBAR = '<aside id="side"><div>Live on X</div><div id="row"><span id="sideheart">🧡</span><span>Auny</span><span>50 listening</span></div><div id="row2"><img id="sideimg" alt="💜" src="https://abs-0.twimg.com/emoji/v2/svg/1f49c.svg"></div></aside>';

function setup(extraBody = '') {
  const dom = new JSDOM('<!doctype html><body><main><article>timeline 🇫🇷</article></main>' + SIDEBAR + extraBody + '</body>', { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  const errs = []; w.console.error = (...a) => errs.push(a.map(String).join(' '));
  w.fetch = (input) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}), clone() { return { json: () => Promise.resolve({}) }; } });
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  return { w, d: w.document, posted, hw: w.__hoodwatch, errs, st: () => w.__hoodwatch._state };
}
const PAID = { plan: 'pro', state: 'ok', features: { feed: true, leaderboard: true, giveaway: true, post: true }, upgradeUrl: 'https://tappedin.fun/#pricing' };
const send = (w, type, data) => w.dispatchEvent(new w.MessageEvent('message', { source: w, data: { [TAG]: true, dir: 'in', type, data } }));

(async () => {
  // 1. scope: sidebar / timeline / names / flags / non-official hearts are never reactions
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL);
    t.hw._panelTick(true);
    ok(t.hw._spaceDetected(), 'panel detected');
    // things appearing OUTSIDE the panel
    const side = t.d.getElementById('row'); const s2 = t.d.createElement('span'); s2.textContent = '🧡'; side.appendChild(s2);
    const s3 = t.d.createElement('div'); s3.textContent = '💜'; t.d.getElementById('side').appendChild(s3);
    const s4 = t.d.createElement('img'); s4.alt = '😂'; t.d.getElementById('side').appendChild(s4);
    const tl = t.d.createElement('span'); tl.textContent = '👏'; t.d.querySelector('main').appendChild(tl);
    // domProcess called directly on them too (not only via the observer)
    t.hw._domProcess(t.d.getElementById('sideheart')); t.hw._domProcess(t.d.getElementById('sideimg')); t.hw._domProcess(s3); t.hw._domProcess(tl);
    // INSIDE the panel but not reactions
    const anim = t.d.getElementById('anim');
    const flag = t.d.createElement('span'); flag.textContent = '🇫🇷'; anim.appendChild(flag);
    const orange = t.d.createElement('span'); orange.textContent = '🧡'; anim.appendChild(orange);
    const red = t.d.createElement('span'); red.textContent = '❤️'; anim.appendChild(red);
    const fire = t.d.createElement('span'); fire.textContent = '🔥'; anim.appendChild(fire);
    t.hw._domProcess(t.d.getElementById('flagimg')); t.hw._domProcess(t.d.getElementById('cell2'));
    // reaction picker buttons are not an animation
    t.hw._domProcess(t.d.getElementById('picker'));
    await wait(2300);
    ok(t.st().count === 2 && t.st().emojiTotals.get('🧡') === 1 && t.st().emojiTotals.get('❤️') === 1, 'sidebar 🧡/💜/😂, timeline, flags, 🔥 and picker buttons: nothing counted; 🧡 and ❤️ animated inside the panel do count (count=' + t.st().count + ')');
    ok(![...t.st().emojiTotals.keys()].some(e => /🇫🇷|🇨🇦|🔥/.test(e)), 'no flags or 🔥 on the emoji board');
  }
  // 2. reactions inside the panel count: 💜, and a skin-tone 👍🏽 folds into 👍
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL.replace('<div id="anim"></div>', '<div id="anim"></div><a href="/i/spaces/1SyncSpace001">open</a>'));
    t.hw._panelTick(true);
    const anim = t.d.getElementById('anim');
    const a = t.d.createElement('span'); a.textContent = '💜'; anim.appendChild(a);
    await wait(120);
    const b = t.d.createElement('span'); b.textContent = '👍🏽'; anim.appendChild(b);
    await wait(2300);
    const tot = t.st().emojiTotals;
    ok(tot.get('💜') === 1, '💜 in the panel counts');
    ok(tot.get('👍') === 1 && ![...tot.keys()].includes('👍🏽'), 'skin-tone 👍🏽 counts as 👍');
    ok(t.st().count === 2, 'two reactions counted, nothing else (count=' + t.st().count + ')');
    await wait(7000);
    const sent = types(t.posted, 'reaction');
    ok(sent.length === 2 && sent.every(x => x.room && x.src === 'screen'), 'v1.25: screen-seen reactions are sent to the dashboard for the joined Space (' + JSON.stringify(sent.map(x => x.emoji)) + ')');
  }
  // 3. id from React data (fake fiber)
  function types(posted, k) { return posted.filter(p => p.type === k).map(p => p.data); }
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL);
    const sp = t.d.getElementById('sp');
    sp.__reactFiber$abc123 = { memoizedProps: { children: [], unrelated: { rest_id: '1234567890123' } }, memoizedState: null,
      return: { memoizedProps: { value: { audioSpace: { broadcastId: '1YqKDqWqdPLJV', token: 'SECRET_TOK' } } }, memoizedState: null, return: null } };
    t.hw._panelTick(true); t.hw._checkSpace();
    ok(t.st().room === '1YqKDqWqdPLJV', 'room id read from React data on an ancestor fiber: ' + t.st().room);
    ok(t.hw._panel.roomVia === 'React data in the Space panel', 'source recorded: ' + t.hw._panel.roomVia);
    await wait();
    ok(types(t.posted, 'join').some(j => j.room === '1YqKDqWqdPLJV' && j.title === 'New York Russians vs. Bronx Italians'), 'join sent with the panel title');
    const dump = JSON.stringify(t.hw.dump());
    ok(!dump.includes('SECRET_TOK') && /fiber/.test(dump) && dump.includes('broadcastId'), 'dump lists the fiber path, never secrets');
    ok(!dump.includes('1234567890123'), 'a plain unrelated rest_id is not taken as the Space');
  }
  // 3b. id from props on the popout button, via title match, and via a pscp request
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL);
    const btn = t.d.querySelector('#sp button[aria-label="Minimize"]');
    btn.__reactProps$zz = { onClick() {}, data: { title: 'New York Russians vs. Bronx Italians', rest_id: '1PopoutBtnAb9' } };
    t.hw._panelTick(true);
    ok(t.st().room === '1PopoutBtnAb9', 'id found next to the panel title in a button\'s React props');
    const t2 = setup();
    t2.d.body.insertAdjacentHTML('beforeend', PANEL);
    t2.hw._panelTick(true);
    await t2.w.fetch('https://x.com/i/api/1.1/live_video_stream/status/xyz?broadcast_id=1PscpReqId123&client=web');
    t2.hw._panelTick(true);
    ok(t2.st().room === '1PscpReqId123', 'id from a live_video_stream request (only candidate near panel open)');
  }
  // 4. GraphQL operation names are logged (names only)
  {
    const t = setup();
    await t.w.fetch('https://x.com/i/api/graphql/AbCdEf123/HomeTimeline?variables=%7B%22secret%22%3A1%7D');
    await t.w.fetch('https://x.com/i/api/graphql/ZzZ/AudioSpaceByIdFoo?variables=1');
    const d = t.hw.dump();
    ok(d.graphqlOps.HomeTimeline === 1 && d.graphqlOps.AudioSpaceByIdFoo === 1, 'dump lists GraphQL operation names');
    ok(!JSON.stringify(d).includes('secret'), 'no query strings in the dump');
  }
  // 5. the panel stays visible after the key is saved (plan + sync arrive), even if rendering breaks
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL);
    t.hw._panelTick(true); t.hw._checkSpace();
    const root = () => t.d.querySelector('[data-tappedin]');
    send(t.w, 'sync', 'nokey'); await wait();
    send(t.w, 'plan', PAID); await wait();
    send(t.w, 'sync', 'ok'); await wait();
    ok(root() && root().isConnected && root().getAttribute('data-mode') === 'open' && /Feed/.test(root().textContent), 'full plan: panel still there and open with its tabs');
    ok(/Post to Jumbotron/.test(root().textContent) && /copy debug/.test(root().textContent), 'full plan: panel content and copy debug present while the ID is unknown');
    // reactions arrive with odd shapes, then a render error must still leave a usable panel
    t.st().emojiTotals = null; t.hw._checkSpace(); send(t.w, 'sync', 'ok'); await wait();
    ok(root() && root().isConnected && /copy debug/.test(root().textContent) && /hiccup/.test(root().textContent), 'a render error leaves a minimal panel with copy debug, not a blank one');
    ok(t.hw.dump().health.renderError, 'render error is recorded in the dump');
  }
  // 6. off-screen / hidden panel gets pulled back
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL);
    t.hw._panelTick(true); t.hw._checkSpace();
    const root = t.d.querySelector('[data-tappedin]');
    t.d.documentElement.getClientRects = () => [{}];
    root.getBoundingClientRect = () => ({ left: -900, top: 6000, right: -600, bottom: 6100, width: 300, height: 100 });
    t.hw._setPanelBox({ x: -900, y: 6000 });
    t.hw._panelHealth();
    ok(t.hw.dump().health.repairs >= 1 && t.hw._getPanelBox().pos === null, 'a panel stranded off-screen is reset to the corner');
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
