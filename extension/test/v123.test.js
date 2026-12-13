// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/v123.test.js
// v1.23: X's new Spaces panel (Dec 2026) floats over x.com/home with no Space test ids and no visible chat socket.
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
const ID = '1yNGaYbcdEfGh';

// Markup modelled on Morgen's screenshots of the new panel (Dec 13, 2026): Live label, title, Leave pill,
// speaker grid with Host/Co-host/Speaker labels, "542 listening", Request to speak, bottom icons. No data-testids.
const PANEL = (title = 'ELITES GAINS ⚡🇨🇦', extra = '') => '<div id="sp" role="dialog">' +
  '<div><span><svg></svg>Live</span><span>' + title + '</span>' +
  '<button aria-label="Minimize"></button><button aria-label="Open in new view"></button><button aria-label="More"></button>' +
  '<button><span>Leave</span></button></div>' +
  '<div><div><a href="/elitehost"><img alt="" src="https://pbs.twimg.com/profile_images/1/a.jpg"></a><span>Elite Host</span><span>Host</span></div>' +
  '<div><img alt="" src="https://pbs.twimg.com/profile_images/2/b.jpg"><span>Co Person</span><span>Co-host</span></div>' +
  '<div><span>Spk One</span><span>Speaker</span></div></div>' +
  '<div><span>542 listening</span></div><div><span>Shared by</span></div>' + extra +
  '<button><svg></svg><span>Request to speak</span></button>' +
  '<div><button aria-label="Reactions"></button><button aria-label="Captions"></button><button aria-label="Share"></button><button aria-label="Chat"></button></div></div>';

function setup() {
  const dom = new JSDOM('<!doctype html><body><main><article><button>Follow</button>A post about leaving</article></main></body>', { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  w.__json = {};
  w.fetch = (input) => { const u = String(input); const body = /AudioSpaceById/.test(u) ? w.__json.space : /accessChat/.test(u) ? w.__json.access : {}; return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body), clone() { return { json: () => Promise.resolve(body) }; } }); };
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  return { w, d: w.document, posted, hw: w.__hoodwatch };
}
const types = (posted, t) => posted.filter(p => p.type === t).map(p => p.data);
const spaceJson = (id, title, state = 'Running') => ({ data: { audioSpace: { metadata: { rest_id: id, title, state, creator_results: { result: { rest_id: '9', core: { screen_name: 'elitehost', name: 'Elite Host' } } } }, participants: { admins: [], speakers: [], listeners: [] } } } });
const gql = (id) => 'https://x.com/i/api/graphql/AbCdEf/AudioSpaceById?variables=' + encodeURIComponent(JSON.stringify({ id, isMetatagsQuery: false })) + '&features=x';

(async () => {
  // 1. nothing on the page: no Space, pill offers copy debug
  {
    const t = setup();
    t.hw._panelTick(true); t.hw._checkSpace();
    ok(t.hw._spaceDetected() === false, 'plain /home: no Space detected (a "leaving" post is not a Space)');
    const btns = [...t.d.querySelectorAll('[data-tappedin] button')].map(b => b.textContent);
    ok(btns.includes('copy debug'), 'pill offers "copy debug" when no Space is detected');
    const dump = t.hw.dump();
    ok(dump && dump.detect && Array.isArray(dump.detect.testids) && Array.isArray(dump.requests), 'debug dump works with no Space');
  }
  // 2. new panel + X looks up the Space (other Space cards looked up too): detect, match by title, join
  {
    const t = setup();
    t.w.__json.space = spaceJson('1OtherCardXYZ', 'Some other Space');
    await t.w.fetch(gql('1OtherCardXYZ'));
    await wait();
    t.d.body.insertAdjacentHTML('beforeend', PANEL());
    t.hw._panelTick(true); t.hw._checkSpace();
    ok(t.hw._spaceDetected() === true, 'new floating panel on /home is detected without test ids or a /i/spaces URL');
    ok(t.hw._panel.reasons.includes('leave button + space text'), 'detected by the Leave button next to the Space text');
    ok(t.hw._panel.title === 'ELITES GAINS ⚡🇨🇦', 'title read from the panel: ' + t.hw._panel.title);
    ok(t.hw._panel.hostHandle === 'elitehost' && t.hw._panel.hostName === 'Elite Host', 'host read from the panel');
    ok(t.hw._panel.listeners === 542, 'listener count read from the panel');
    ok(!t.hw._state.room, 'a different Space card looked up earlier is NOT taken as this Space');
    ok(/finding this Space's ID/.test(t.d.querySelector('[data-tappedin]').textContent), 'panel says it is still finding the ID');
    t.w.__json.space = spaceJson(ID, 'ELITES GAINS ⚡🇨🇦');
    t.w.__json.space2 = null;
    await t.w.fetch(gql(ID));
    await wait();
    t.hw._panelTick(true); t.hw._checkSpace();
    await wait();
    ok(t.hw._state.room === ID, 'room id taken from the faked AudioSpaceById reply (title match)');
    ok(t.hw._panel.roomVia === "title matched X's Space info", 'room source recorded: ' + t.hw._panel.roomVia);
    const j = types(t.posted, 'join').find(x => x.room === ID);
    ok(j && j.title === 'ELITES GAINS ⚡🇨🇦', 'join sent with the panel title');
    ok(types(t.posted, 'meta').some(m => m.room === ID && m.meta.host_handle === 'elitehost'), "X's Space info (host) sent for the joined Space");
    ok(!types(t.posted, 'join').some(x => x.room === '1OtherCardXYZ'), 'no phantom row for the other Space');
    t.hw._panelTick(true); t.hw._checkSpace();
    await wait();
    ok(types(t.posted, 'occupancy').some(o => o.room === ID && o.listeners === 542), 'listener count from the panel sent as occupancy');
    // chat pass still works with the room from the panel
    t.w.__json.access = { endpoint: 'https://prod-chatman-ancillary-us-east-1.pscp.tv', access_token: 'SECRET_TOKEN' };
    await t.w.fetch('https://proxsee.pscp.tv/api/v2/accessChat');
    await wait();
    const open = types(t.posted, 'chatopen')[0];
    ok(open && open.room === ID, 'chat pass without a room_id uses the room found from the panel');
    const dump = JSON.stringify(t.hw.dump());
    ok(!dump.includes('SECRET_TOKEN') && !dump.includes('variables='), 'debug dump has no tokens or query strings');
    ok(dump.includes('/i/api/graphql/AbCdEf/AudioSpaceById'), 'debug dump lists request paths');
    // Leave clicked -> panel gone -> Space ended
    const leave = [...t.d.querySelectorAll('#sp button')].find(b => b.textContent === 'Leave');
    leave.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true }));
    t.d.getElementById('sp').remove();
    t.hw._panelTick(true);
    await wait(1400);
    t.hw._panelTick(true);
    await wait();
    ok(types(t.posted, 'leave').some(l => l.room === ID), 'Leave click + panel gone ends the Space');
    ok(!t.hw._state.room && t.hw._spaceDetected() === false, 'back to "no Space detected" after leaving');
  }
  // 3. id from a /i/spaces link inside the panel (popout / share link)
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL('Link Space', '<a href="/i/spaces/1LinkSpace123/peek">open</a>'));
    t.hw._panelTick(true); t.hw._checkSpace();
    ok(t.hw._state.room === '1LinkSpace123' && t.hw._panel.roomVia === 'link in the Space panel', 'room id taken from a Space link inside the panel');
  }
  // 4. id from the only Space X looked up as the panel opened (no title match available)
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL('Typo’d Title'));
    t.hw._panelTick(true); t.hw._checkSpace();
    t.w.__json.space = { errors: [] };
    await t.w.fetch(gql('1TimingOnly99'));
    await wait();
    t.hw._panelTick(true); t.hw._checkSpace();
    ok(t.hw._state.room === '1TimingOnly99', 'room id from the GraphQL request variables when it is the only lookup');
  }
  // 5. "Copy link" in the share menu
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL('Copy Space'));
    let copied = null;
    Object.defineProperty(t.w.navigator, 'clipboard', { value: { writeText: async (x) => { copied = x; } }, configurable: true });
    // the hook wraps clipboard at load; re-run in a fresh window that has a clipboard
    const dom2 = new JSDOM('<!doctype html><body></body>', { url: 'https://x.com/home', runScripts: 'outside-only', pretendToBeVisual: true });
    const w2 = dom2.window; w2.TextDecoder = TextDecoder;
    Object.defineProperty(w2.navigator, 'clipboard', { value: { writeText: async (x) => { copied = x; } }, configurable: true });
    w2.eval(src);
    w2.document.body.insertAdjacentHTML('beforeend', PANEL('Copy Space'));
    w2.__hoodwatch._panelTick(true); w2.__hoodwatch._checkSpace();
    await w2.navigator.clipboard.writeText('https://x.com/i/spaces/1CopiedSpace77');
    w2.__hoodwatch._panelTick(true); w2.__hoodwatch._checkSpace();
    ok(copied === 'https://x.com/i/spaces/1CopiedSpace77', 'copying still works for X');
    ok(w2.__hoodwatch._state.room === '1CopiedSpace77', 'room id from a copied Space link');
  }
  // 6. minimising (panel replaced by a small bar with the title) does not end the Space
  {
    const t = setup();
    t.d.body.insertAdjacentHTML('beforeend', PANEL('Mini Space', '<a href="/i/spaces/1MiniSpace0001">x</a>'));
    t.hw._panelTick(true); t.hw._checkSpace();
    t.d.getElementById('sp').remove();
    t.d.body.insertAdjacentHTML('beforeend', '<div id="bar"><span>Mini Space</span></div>');
    t.hw._panel.goneAt = Date.now() - 9000;
    t.hw._panelTick(true);
    ok(!types(t.posted, 'leave').length && t.hw._state.room === '1MiniSpace0001', 'minimised bar with the title keeps the Space going');
    t.d.getElementById('bar').remove();
    t.hw._panelTick(true);
    await wait();
    ok(types(t.posted, 'leave').some(l => l.room === '1MiniSpace0001'), 'when the bar is gone too, the Space ends');
  }
  // 7. passive watchers do not break constructors
  {
    const t = setup();
    ok(typeof t.w.WebSocket === 'function', 'WebSocket still constructible');
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
