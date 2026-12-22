// Run: node test/v122.test.js  — the v1.22 chat-pass path (accessChat -> background chat -> page parsing)
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';
function setup(url = 'https://x.com/i/spaces/1ABCdefGHij') {
  const dom = new JSDOM('<!doctype html><body><div data-testid="SpaceDock"></div></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.WebSocket = class extends w.EventTarget { constructor(u) { super(); this.url = u; } send() {} };
  w.TextDecoder = TextDecoder;
  const fetched = [];
  w.__json = {};
  w.fetch = (input, init) => { const u = String(input); fetched.push({ u, init }); const body = /accessChat/.test(u) ? w.__json.access : /history/.test(u) ? w.__json.history : {}; return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body), clone() { return { json: () => Promise.resolve(body) }; } }); };
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  w.eval(src);
  w.__hoodwatch._setPlan({ plan: 'pro', state: 'ok', features: { feed: true, leaderboard: true, giveaway: true, post: true }, upgradeUrl: 'https://tappedin.fun/#pricing' });
  return { w, fetched, posted, hw: w.__hoodwatch };
}
const types = (posted, t) => posted.filter(p => p.type === t).map(p => p.data);
const send = (w, type, data) => w.dispatchEvent(new w.MessageEvent('message', { source: w, data: { [TAG]: true, dir: 'in', type, data } }));
(async () => {
  const t = setup();
  const now = Date.now();
  t.w.__json.access = { room_id: '1ABCdefGHij', endpoint: 'https://prod-chatman-ancillary-us-east-1.pscp.tv', access_token: 'SECRET_TOKEN', replay_endpoint: 'x' };
  t.w.__json.history = { cursor: 'c1', messages: [
    { kind: 1, payload: JSON.stringify({ room: '1ABCdefGHij', sender: { twitter_id: '11', username: 'histo' }, body: JSON.stringify({ type: 2, body: '💯', timestamp: now }) }) },
    { kind: 1, payload: JSON.stringify({ room: '1ABCdefGHij', sender: { twitter_id: '12', username: 'oldie' }, body: JSON.stringify({ type: 2, body: '😂', timestamp: now - 3600e3 }) }) },
  ] };
  await t.w.fetch('https://x.com/i/api/1.1/live_video_stream/authorize?accessChat=1');
  await t.w.fetch('https://proxsee.pscp.tv/api/v2/accessChat');
  await wait();
  const open = types(t.posted, 'chatopen')[0];
  ok(open && open.room === '1ABCdefGHij' && open.endpoint.endsWith('pscp.tv'), 'accessChat reply asks the extension to open the read-only chat');
  ok(types(t.posted, 'join').some(j => j.room === '1ABCdefGHij'), 'chat pass joins the Space');
  ok(!JSON.stringify(t.hw.diag).includes('SECRET_TOKEN'), 'chat token never lands in debug output');
  // background frame, classic shape
  send(t.w, 'chatframe', JSON.stringify({ kind: 1, payload: JSON.stringify({ room: '1ABCdefGHij', sender: { twitter_id: '21', username: 'alice' }, body: JSON.stringify({ type: 2, body: '🔥' }) }) }));
  await wait();
  // newer live chat shape, only the deep parser understands it
  send(t.w, 'chatframe', JSON.stringify({ topic: 'live', payload: { event: { chat_type: 2, message: '👏', user: { user_results: { result: { rest_id: '31', core: { screen_name: 'bobby', name: 'Bob' } } } } } } }));
  await wait();
  // duplicate frame is ignored
  send(t.w, 'chatframe', JSON.stringify({ kind: 1, payload: JSON.stringify({ room: '1ABCdefGHij', sender: { twitter_id: '21', username: 'alice' }, body: JSON.stringify({ type: 2, body: '🔥' }) }) }));
  await wait(1700); // first history poll runs 1.5s after start
  const rx = types(t.posted, 'reaction');
  ok(rx.some(r => r.username === 'alice' && r.emoji === '🔥'), 'reaction from the background chat counted with @handle');
  ok(rx.some(r => r.username === 'bobby' && r.emoji === '👏' && r.userId === '31'), 'newer chat_type 2 shape parsed by the fallback with nested user');
  ok(rx.filter(r => r.username === 'alice').length === 1, 'same chat frame twice counts once');
  ok(rx.some(r => r.username === 'histo' && r.emoji === '💯'), 'chat history poll: new reaction counted');
  ok(!rx.some(r => r.username === 'oldie'), 'chat history poll: reactions from before you joined are skipped');
  const hist = t.fetched.find(f => /chatapi\/v1\/history/.test(f.u));
  ok(hist && hist.init && hist.init.credentials === 'omit', 'history poll goes to the chat host without X cookies');
  // upgrade link
  t.hw._setPlan({ plan: 'free', features: {}, upgradeUrl: 'https://evil.example/' });
  ok(t.hw._plan().upgradeUrl === 'https://tappedin.fun/dashboard/billing', 'foreign upgrade link replaced by tappedin.fun');
  t.hw._setPlan({ plan: 'free', features: {}, upgradeUrl: 'https://tappedin-spaces.vercel.app/#pricing' });
  ok(t.hw._plan().upgradeUrl === 'https://tappedin-spaces.vercel.app/#pricing', 'old-domain upgrade link still accepted');
  t.hw._setPlan({ plan: 'free', features: {}, upgradeUrl: 'https://tappedin.fun/#pricing' });
  ok(t.hw._plan().upgradeUrl === 'https://tappedin.fun/#pricing', 'tappedin.fun upgrade link accepted');
  t.hw._ownChat.stop('test'); await wait();
  ok(types(t.posted, 'chatclose').length >= 1, 'stopping sends chatclose');

  // background: chat messages don't create rows; closing the tab ends the Space; plan check names the build
  {
    const bsrc = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
    const listeners = [], removed = [], calls = [], timers = [];
    const chrome = { runtime: { getManifest: () => ({ version: '1.22.0' }), onMessage: { addListener: (f) => listeners.push(f) } }, storage: { local: { get: async () => ({ hwKey: 'k', hwPlan: null }), set: async () => {} }, onChanged: { addListener: () => {} } }, tabs: { sendMessage: () => Promise.resolve(), query: async () => [], onRemoved: { addListener: (f) => removed.push(f) } } };
    const fetchFn = async (u, o) => { calls.push({ u, b: JSON.parse(o.body) }); return { ok: true, status: 200, text: async () => '', json: async () => ({ plan: 'pro', features: { feed: true }, keyValid: true }) }; };
    global.WebSocket = class { constructor() {} close() {} };
    new Function('chrome', 'fetch', 'setTimeout', bsrc)(chrome, fetchFn, (f) => { timers.push(f); return 1; });
    const tab = { tab: { id: 7 }, frameId: 0 };
    listeners[0]({ hw: true, type: 'chatopen', data: { room: 'R9', endpoint: 'https://x.pscp.tv', token: 't' } }, tab);
    listeners[0]({ hw: true, type: 'join', data: { room: 'R9', title: 'T' } }, tab);
    while (timers.length) await timers.shift()();
    ok(calls.filter(c => /ingest_events/.test(c.u)).length === 1, 'chatopen does not create its own Space row');
    removed[0](7);
    while (timers.length) await timers.shift()();
    const last = calls.filter(c => /ingest_events/.test(c.u)).pop();
    ok(last && last.b.p_space_id === 'R9' && last.b.p_ended === true, 'closing the tab marks the Space ended');
    await new Promise(r => listeners[0]({ hw: true, type: 'plan?', force: true }, tab, r));
    const pc = calls.find(c => /api\/extension\/plan/.test(c.u));
    ok(pc && pc.u === 'https://tappedin.fun/api/extension/plan' && pc.b.ext === '1.22.0', 'plan check goes to tappedin.fun and names the build');
  }
  console.log(failed ? failed + ' FAILED' : 'ALL PASS');
  process.exit(failed ? 1 : 0);
})();
