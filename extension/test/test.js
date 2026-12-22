// Run: JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/test.js
const path = require('path'), fs = require('fs');
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const src = fs.readFileSync(path.join(__dirname, '../hook.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const wait = (ms = 20) => new Promise(r => setTimeout(r, ms));
const TAG = '__hoodwatch__';

const PAID = { plan: 'host', state: 'ok', features: { feed: true, leaderboard: true, giveaway: true, post: true } };
function setup(url = 'https://x.com/i/spaces/1ABCdef', plan = PAID) {
  const dom = new JSDOM('<!doctype html><body><div id="dock" data-testid="SpaceDock"></div></body>', { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  const sockets = [];
  class FakeWS extends w.EventTarget {
    constructor(u) { super(); this.url = u; this.sent = []; sockets.push(this); }
    send(d) { this.sent.push(d); }
  }
  Object.assign(FakeWS, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  w.WebSocket = FakeWS;
  w.TextDecoder = TextDecoder;
  const fetched = [];
  w.fetch = (input) => { fetched.push(input); return Promise.resolve(new w.Response ? null : null); };
  w.fetch = (input) => { fetched.push(input); return Promise.resolve({ clone() { return { json: () => Promise.resolve(w.__nextJson) }; } }); };
  const posted = [];
  w.addEventListener('message', e => { if (e.data && e.data[TAG] && e.data.dir === 'out') posted.push(e.data); });
  try {
    const web = require('crypto').webcrypto;
    if (!w.crypto || !w.crypto.subtle) Object.defineProperty(w, 'crypto', { value: web, configurable: true });
  } catch { /* node webcrypto unavailable */ }
  w.eval(src);
  if (plan) w.__hoodwatch._setPlan(plan);
  const emit = (ws, data) => ws.dispatchEvent(new w.MessageEvent('message', { data }));
  return { dom, w, d: w.document, sockets, fetched, posted, emit, hw: w.__hoodwatch, st: () => w.__hoodwatch._state };
}
// the real wire format: JSON in JSON in JSON
const frame = (room, sender, bodyObj) => JSON.stringify({ kind: 1, payload: JSON.stringify({ room, sender, body: JSON.stringify(bodyObj) }) });
const joinFrame = (room) => JSON.stringify({ payload: JSON.stringify({ body: JSON.stringify({ room }), kind: 1 }), kind: 2 });
const types = (posted, t) => posted.filter(p => p.type === t).map(p => p.data);

(async () => {
  // ---- 1. syntax of the shipped files is covered by node --check; here: parser unit tests
  {
    const { hw } = setup();
    let ev = hw._parse(frame('R1', { user_id: 'p1', twitter_id: '111', username: 'alice', display_name: 'Alice' }, { type: 2, body: '🔥', v: 2 }));
    ok(ev && ev.kind === 'reaction' && ev.r.emoji === '🔥' && ev.r.username === 'alice' && ev.r.userId === '111', 'standard reaction frame (type 2) parsed with handle');

    ev = hw._parse(frame('R1', { user_id: 'p9', twitter_id: '999' }, { type: 2, body: '💯', displayName: 'Zed' }));
    ok(ev && ev.r.username === null && ev.r.userId === '999' && ev.r.displayName === 'Zed', 'reaction with only an id parses with no handle (shown as unnamed)');

    hw._learn({ data: { audioSpace: { metadata: { rest_id: 'R1', title: 'T' }, participants: { admins: [{ twitter_screen_name: 'zed_z', display_name: 'Zed', periscope_user_id: 'p9', user_results: { rest_id: '999', result: { core: { screen_name: 'zed_z' } } } }] } } } });
    ev = hw._parse(frame('R1', { user_id: 'p9', twitter_id: '999' }, { type: 2, body: '💯' }));
    ok(ev && ev.r.username === 'zed_z', 'id -> @handle resolved from AudioSpaceById participant JSON');

    // parsed-object layers instead of strings
    ev = hw._parse({ kind: 1, payload: { room: 'R1', sender: { twitter_id: '5', username: 'obj_user' }, body: { type: 2, body: '👏' } } });
    ok(ev && ev.r.username === 'obj_user' && ev.r.emoji === '👏', 'frame whose layers are already objects still parses');

    // twitter_username wins over periscope username
    ev = hw._parse(frame('R1', { twitter_id: '6', username: 'peri_name', twitter_username: 'real_handle' }, { type: 2, body: '😂' }));
    ok(ev && ev.r.username === 'real_handle', 'twitter_username preferred over periscope username');

    // batch frame
    const batch = JSON.stringify([JSON.parse(frame('R1', { twitter_id: '1', username: 'a1' }, { type: 2, body: '🔥' })), JSON.parse(frame('R1', { twitter_id: '2', username: 'b2' }, { type: 2, body: '❤️' }))]);
    const all = hw._parseAll(batch);
    ok(all.length === 2 && all[0].r.username === 'a1' && all[1].r.emoji === '❤️', 'array/batched frames yield every reaction');

    // not reactions
    ok(hw._parse(frame('R1', { twitter_id: '1', username: 'a1' }, { type: 1, body: 'hello there' })) === null, 'chat text (type 1) is not a reaction');
    ok(hw._parse(frame('R1', { twitter_id: '1', username: 'a1' }, { type: 2, body: 'this is a long sentence not an emoji' })) === null, 'type 2 with a long non-emoji body is rejected');
    ev = hw._parse(frame('R1', {}, { occupancy: 42, total_participants: 100 }));
    ok(ev && ev.kind === 'occupancy' && ev.o.listeners === 42, 'occupancy frame parsed');
    ok(hw._parse('not json') === null && hw._parse('{}') === null && hw._parse('null') === null, 'garbage frames return null without throwing');
  }

  // ---- 2. socket path: renamed host, join frame, local counting with NO key / no bridge
  {
    const t = setup();
    const ws = new t.w.WebSocket('wss://prod-chatman-ancillary-eu-central-1.pscp.tv/chatapi/v1/chatnow');
    ws.send(joinFrame('ROOM1'));
    await wait();
    ok(t.st().room === 'ROOM1' && types(t.posted, 'join').length === 1, 'room detected from the outgoing join frame; join posted');
    t.emit(ws, frame('ROOM1', { twitter_id: '1', username: 'alice', display_name: 'Alice' }, { type: 2, body: '🔥' }));
    t.emit(ws, frame('ROOM1', { twitter_id: '1', username: 'alice', display_name: 'Alice' }, { type: 2, body: '🔥' }));
    t.emit(ws, frame('ROOM1', { twitter_id: '2', username: 'bob' }, { type: 2, body: '💯' }));
    await wait();
    ok(t.st().count === 3 && t.st().board.get('alice').total === 2 && t.st().emojiTotals.get('🔥') === 2, 'panel counts locally per person and per emoji (no key needed)');
    const rx = types(t.posted, 'reaction');
    ok(rx.length === 3 && rx[0].room === 'ROOM1' && rx[0].emoji === '🔥' && rx[0].username === 'alice' && typeof rx[0].ts === 'number' && 'displayName' in rx[0] && 'userId' in rx[0], 'dashboard event shape unchanged: {room, ts, emoji, username, displayName, userId}');
    ok(!!t.d.querySelector('[data-tappedin]'), 'panel mounted');
  }

  // ---- 3. join frame missed: room learned from incoming traffic / URL
  {
    const t = setup('https://x.com/i/spaces/URLROOM');
    const ws = new t.w.WebSocket('wss://chat.example.pscp.tv/chatapi/v1/chatnow');
    t.emit(ws, frame('FRAMEROOM', { twitter_id: '3', username: 'carol' }, { type: 2, body: '🙏' }));
    await wait();
    ok(t.st().room === 'FRAMEROOM' && t.st().count === 1, 'room taken from the incoming frame when the join frame was missed');
    const t2 = setup('https://x.com/i/spaces/URLROOM');
    const ws2 = new t2.w.WebSocket('wss://somewhere-new.x.com/chat/ws');
    t2.emit(ws2, frame(undefined, { twitter_id: '3', username: 'carol' }, { type: 2, body: '🙏' }));
    await wait();
    ok(t2.st().count === 0, 'an unrelated new-host socket is ignored until we are in a Space room');
  }

  // ---- 4. unparsed frames are kept for debug; binary frames handled
  {
    const t = setup();
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('R'));
    t.emit(ws, frame('R', { twitter_id: '1', username: 'a' }, { type: 1, body: 'hi' }));
    t.emit(ws, JSON.stringify({ kind: 1, payload: JSON.stringify({ room: 'R', body: JSON.stringify({ type: 77, body: 'x', weird: true }) }) }));
    await wait();
    ok(t.hw.diag.unparsed.length === 2 && t.hw.diag.unparsed[1].bodyType === 77, 'frames that yield nothing are recorded in the debug ring buffer');
    ok(t.hw.diag.sockets.length === 1 && t.hw.diag.sockets[0].chat === true, 'socket URL recorded');
    const buf = new TextEncoder().encode(frame('R', { twitter_id: '8', username: 'binuser' }, { type: 2, body: '😎' }));
    t.emit(ws, buf.buffer); await wait();
    ok(t.st().board.has('binuser'), 'ArrayBuffer frames that contain JSON are parsed');
  }

  // ---- 5. own reactions: counted on send, echo not double counted
  {
    const t = setup();
    t.d.cookie = 'twid=u%3D4242';
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('R'));
    ws.send(JSON.stringify({ kind: 1, payload: JSON.stringify({ room: 'R', body: JSON.stringify({ body: '🔥', type: 2, v: 2 }) }), type: 2 }));
    await wait();
    ok(t.st().count === 1, 'outgoing reaction counted once');
    t.emit(ws, frame('R', { twitter_id: '4242', username: 'me' }, { type: 2, body: '🔥' })); await wait();
    ok(t.st().count === 1, 'echo of own reaction not double counted');
  }

  // ---- 6. fetch hook: URL objects, and ids from GraphQL
  {
    const t = setup();
    t.w.__nextJson = { data: { audioSpace: { metadata: { rest_id: 'R', title: 'Hello' }, participants: { speakers: [{ twitter_screen_name: 'speaker1', display_name: 'S1', periscope_user_id: 'ps1', user_results: { rest_id: '777' } }] } } } };
    await t.w.fetch(new t.w.URL('https://x.com/i/api/graphql/abc/AudioSpaceById?variables=1'));
    await wait();
    ok(t.hw._ids.get('777') && t.hw._ids.get('777').username === 'speaker1', 'fetch(URL object) to AudioSpaceById is hooked and participants learned');
    ok(types(t.posted, 'meta').length === 0, 'meta for a Space we are not in is NOT posted (no phantom Spaces)');
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('R')); await wait();
    const m = types(t.posted, 'meta');
    ok(m.length === 1 && m[0].room === 'R' && m[0].meta.title === 'Hello', 'meta learned earlier is posted once we join that Space');
    await t.w.fetch({ url: 'https://x.com/i/api/graphql/abc/AudioSpaceByRestId' }); // Request-like
    ok(t.hw.diag.fetches.length === 2, 'Request-like input and AudioSpaceByRestId also matched');
  }

  // ---- 6b. per-Space metadata goes to the right Space only
  {
    const t = setup('https://x.com/home');
    t.d.title = 'Morgen (@Morgen33) / X';
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('SPACE_A')); await wait();
    const j = types(t.posted, 'join');
    ok(j.length === 1 && j[0].title === null, 'tab title of another page is not used as the Space title');
    const meta = (id, title, host) => ({ data: { audioSpace: { metadata: { rest_id: id, title, state: 'Running', creator_results: { result: { core: { screen_name: host } } } }, participants: { admins: [] } } } });
    t.hw._learn(meta('OTHER', 'Someone elses Space', 'other_host')); await wait();
    ok(types(t.posted, 'meta').length === 0 && t.st().title == null, 'timeline Space card meta does not attach to the current Space');
    t.hw._learn(meta('SPACE_A', 'Real A', 'hostA')); await wait();
    let m = types(t.posted, 'meta');
    ok(m.length === 1 && m[0].room === 'SPACE_A' && m[0].meta.title === 'Real A' && m[0].meta.host_handle === 'hostA', 'current Space gets its own title and host');
    ok(t.st().title === 'Real A', 'panel shows the current Space title');
    // switch to Space B with no meta yet: old title must not carry over, A is closed out
    ws.send(joinFrame('SPACE_B')); await wait();
    ok(t.st().room === 'SPACE_B' && t.st().title == null && t.st().host == null, 'switching Spaces clears the previous title/host');
    ok(types(t.posted, 'leave').some((l) => l.room === 'SPACE_A'), 'previous Space is marked ended when switching');
    ok(types(t.posted, 'meta').filter((x) => x.room === 'SPACE_B').length === 0, 'no stale meta posted for the new Space');
    t.hw._learn(meta('SPACE_B', 'Real B', 'hostB')); await wait();
    m = types(t.posted, 'meta').filter((x) => x.room === 'SPACE_B');
    ok(m.length === 1 && m[0].meta.title === 'Real B', 'new Space gets its own meta');
  }
  {
    const t = setup('https://x.com/i/spaces/1SpaceC');
    t.d.title = 'Real C / X';
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('1SpaceC')); await wait();
    ok(types(t.posted, 'join')[0].title === 'Real C', 'tab title used only on that Space\'s own page');
  }
  // ---- 6c. background only writes Spaces you joined
  {
    const bsrc = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
    const listeners = []; const calls = [];
    const chrome = { runtime: { onMessage: { addListener: (f) => listeners.push(f) } }, storage: { local: { get: async () => ({ hwKey: 'k' }), set: async () => {} }, onChanged: { addListener: () => {} } }, tabs: { sendMessage: () => Promise.resolve(), query: async () => [] } };
    const timers = [];
    const fetchFn = async (u, o) => { calls.push(JSON.parse(o.body)); return { ok: true, text: async () => '' }; };
    new Function('chrome', 'fetch', 'setTimeout', bsrc)(chrome, fetchFn, (f) => { timers.push(f); return 1; });
    const send = (type, data) => listeners[0]({ hw: true, type, data }, { tab: { id: 1 } });
    send('meta', { room: 'PHANTOM', meta: { title: 'not mine' } });
    send('join', { room: 'MINE', title: null });
    send('meta', { room: 'MINE', meta: { title: 'Mine' } });
    while (timers.length) await timers.shift()();
    ok(calls.length === 1 && calls[0].p_space_id === 'MINE' && calls[0].p_title === 'Mine', 'background never creates a row for a Space you did not join');
  }

  // ---- 6d. who was there: passive participant capture
  {
    const t = setup('https://x.com/home');
    const person = (h, id, pid, start) => ({ twitter_screen_name: h, display_name: h.toUpperCase(), periscope_user_id: pid, start, avatar_url: 'https://a/' + h, user_results: { rest_id: id, result: { core: { screen_name: h } } } });
    const resp = (id, extra = {}) => ({ data: { audioSpace: { metadata: { rest_id: id, title: 'T ' + id, state: 'Running', total_live_listeners: 120, creator_results: { result: { core: { screen_name: 'hosty' } } } },
      participants: { total: 60, admins: [person('hosty', '1', 'p1', 1000), person('cohosty', '2', 'p2', 1100)], speakers: [person('spk', '3', 'p3', 1200)], listeners: [person('lis1', '4', 'p4', 1300), person('lis2', '5', 'p5', 1400)], ...extra } } } });
    // learned before joining: nothing posted
    t.hw._learn(resp('1RoomA')); await wait();
    ok(types(t.posted, 'participants').length === 0, 'participants of a Space we are not in are not posted');
    t.hw._learn(resp('1Other')); await wait();
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('1RoomA')); await wait();
    let ps = types(t.posted, 'participants');
    ok(ps.length === 1 && ps[0].room === '1RoomA', 'roster learned before the chat connected is handed over on join, for that Space only');
    const by = Object.fromEntries(ps[0].list.map((p) => [p.handle, p]));
    ok(by.hosty && by.hosty.role === 'host' && by.cohosty.role === 'cohost' && by.spk.role === 'speaker' && by.lis1.role === 'listener', 'roles: host, co-host, speaker, listener');
    ok(by.lis1.id === '4' && by.lis1.pid === 'p4' && by.lis1.joined === 1300 && by.lis1.name === 'LIS1', 'id, periscope id, name and join time captured');
    ok(ps[0].list.length === 5, 'all five participants sent (no one from the other Space)');
    // same response again: nothing new to send
    t.hw._learn(resp('1RoomA')); await wait();
    ok(types(t.posted, 'participants').length === 1, 'unchanged roster is not re-sent');
    // listener promoted to speaker + a new listener: only the changes go out
    const r2 = resp('1RoomA'); r2.data.audioSpace.participants.speakers.push(person('lis1', '4', 'p4', 1300)); r2.data.audioSpace.participants.listeners = [person('lis3', '6', 'p6', 1500)];
    t.hw._learn(r2); await wait();
    ps = types(t.posted, 'participants');
    const last = Object.fromEntries(ps[ps.length - 1].list.map((p) => [p.handle, p.role]));
    ok(ps.length === 2 && last.lis1 === 'speaker' && last.lis3 === 'listener' && !('lis2' in last), 'only promotions and new people are sent');
    // a speaker who drops back to the audience keeps the higher role
    const r3 = resp('1RoomA'); r3.data.audioSpace.participants.listeners = [person('spk', '3', 'p3', 1200)];
    t.hw._learn(r3); await wait();
    ok(t.hw._roster.get('1RoomA').get('x:3').role === 'speaker', 'highest role seen is kept');
  }
  // ---- 6e. background sends participants after ingest_events, and copes with a missing migration
  {
    const bsrc = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
    const run = async (participantsStatus) => {
      const listeners = []; const calls = []; const timers = [];
      const chrome = { runtime: { onMessage: { addListener: (f) => listeners.push(f) } }, storage: { local: { get: async () => ({ hwKey: 'k' }), set: async () => {} }, onChanged: { addListener: () => {} } }, tabs: { sendMessage: () => Promise.resolve(), query: async () => [] } };
      const fetchFn = async (u, o) => {
        calls.push({ u, body: JSON.parse(o.body) });
        if (u.endsWith('ingest_participants')) return participantsStatus === 200 ? { ok: true, status: 200, text: async () => '1' } : { ok: false, status: 404, text: async () => '{"code":"PGRST202","message":"Could not find the function"}' };
        return { ok: true, status: 200, text: async () => '' };
      };
      new Function('chrome', 'fetch', 'setTimeout', bsrc)(chrome, fetchFn, (f) => { timers.push(f); return 1; });
      const send = (type, data) => listeners[0]({ hw: true, type, data }, { tab: { id: 1 } });
      send('participants', { room: 'NOPE', list: [{ key: 'x:9', role: 'listener', handle: 'zz' }] });
      send('join', { room: 'S1', title: null });
      send('participants', { room: 'S1', list: [{ key: 'x:1', role: 'speaker', handle: 'a' }, { key: 'x:2', role: 'listener', handle: 'b' }] });
      send('participants', { room: 'S1', list: [{ key: 'x:1', role: 'listener', handle: 'a' }] });
      let guard = 0; while (timers.length && guard++ < 10) await timers.shift()();
      return calls;
    };
    let calls = await run(200);
    const pc = calls.filter((c) => c.u.endsWith('ingest_participants'));
    ok(calls[0].u.endsWith('ingest_events') && pc.length === 1 && pc[0].body.p_space_id === 'S1', 'participants go after ingest_events, only for the joined Space');
    ok(pc[0].body.p_participants.length === 2 && pc[0].body.p_participants.find((p) => p.key === 'x:1').role === 'speaker', 'batched, deduped, highest role kept');
    calls = await run(404);
    ok(calls.filter((c) => c.u.endsWith('ingest_participants')).length === 1 && calls.filter((c) => c.u.endsWith('ingest_events')).length === 1, 'missing migration: one try, then dropped quietly (no retry loop, reactions unaffected)');
  }

  // ---- 7. DOM fallback
  const cell = (d, id, handle) => { const c = d.createElement('div'); c.innerHTML = `<a href="/${handle}"><div data-testid="UserAvatar-Container-${handle}"></div></a>`; d.getElementById('dock').appendChild(c); return c; };
  {
    const t = setup(); // no socket at all
    const c = cell(t.d, 1, 'dora');
    const e = t.d.createElement('div'); e.textContent = '💯'; c.appendChild(e);
    await wait(2200);
    ok(t.st().count === 1 && t.st().board.get('dora') && t.st().feed[0].dom === true, 'DOM fallback counts a reaction when the socket yields nothing');
    await wait(7000);
    ok(types(t.posted, 'reaction').length === 1 && types(t.posted, 'reaction')[0].emoji === '💯', 'v1.25: DOM-detected reactions ARE sent to the dashboard (after the dedupe window)');
    const i = t.d.createElement('img'); i.alt = '😂'; c.appendChild(i);
    await wait(2200);
    ok(t.st().board.get('dora').emojis['😂'] === 1 && t.st().count === 2, 'img alt (twemoji) detected too');
  }
  {
    // socket healthy: DOM copies are not counted twice
    const t = setup(); const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('R'));
    t.emit(ws, frame('R', { twitter_id: '1', username: 'dora' }, { type: 2, body: '🔥' }));
    const c = cell(t.d, 1, 'dora'); const e = t.d.createElement('div'); e.textContent = '🔥'; c.appendChild(e);
    await wait(2200);
    ok(t.st().count === 1, 'DOM event for a reaction the socket already reported is deduped');
    // socket arrives AFTER the DOM one was counted (socket was silent before): socket replaces DOM copy
    const t2 = setup(); const ws2 = new t2.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws2.send(joinFrame('R'));
    const c2 = cell(t2.d, 1, 'eve'); const e2 = t2.d.createElement('div'); e2.textContent = '👏'; c2.appendChild(e2);
    await wait(2200);
    ok(t2.st().count === 1 && t2.st().feed[0].dom, 'silent socket -> DOM counts it');
    t2.emit(ws2, frame('R', { twitter_id: '5', username: 'eve' }, { type: 2, body: '👏' })); await wait();
    ok(t2.st().count === 1 && !t2.st().feed[0].dom && types(t2.posted, 'reaction').length === 1, 'late socket event replaces the DOM copy (still one count, now synced)');
  }
  {
    // false positives
    const t = setup(); const c = cell(t.d, 1, 'fay');
    const flag = t.d.createElement('span'); flag.innerHTML = 'Fay '; const f = t.d.createElement('img'); f.alt = '🇺🇸'; flag.appendChild(f); c.appendChild(flag);
    const art = t.d.createElement('article'); art.innerHTML = '<span>🔥</span>'; t.d.body.appendChild(art);
    const photo = t.d.createElement('img'); photo.alt = '🔥'; photo.src = 'https://pbs.twimg.com/profile_images/1/x.jpg'; c.appendChild(photo);
    const txt = t.d.createElement('p'); txt.textContent = 'nice 🔥🔥 space'; c.appendChild(txt);
    await wait(2200);
    ok(t.st().count === 0, 'DOM fallback ignores names, tweets, avatar photos and mixed text');
    // the panel's own emoji must never be re-counted
    ok(!!t.d.querySelector('[data-tappedin]'), 'panel present while testing self-exclusion');
  }
  {
    const t = setup('https://x.com/home'); t.d.getElementById('dock').remove();
    const e = t.d.createElement('div'); e.textContent = '🔥'; t.d.body.appendChild(e);
    await wait(2200);
    ok(t.st().count === 0, 'nothing counted outside a Space');
  }

  // ---- 8. panel always mounts, including on /home, and expands for a dock overlay
  {
    const t = setup('https://x.com/home');
    t.d.getElementById('dock').remove();
    t.hw._checkSpace(); // dock was present at boot; re-evaluate now that it's gone
    const panel = t.d.querySelector('[data-tappedin]');
    ok(!!panel, 'panel mounts on /home even with no Space');
    ok(panel.getAttribute('data-mode') === 'pill', 'panel is a pill when no Space is detected');
    ok(panel.getAttribute('data-status') === 'no Space detected', 'status: no Space detected');
    ok(t.hw._statusText() === 'no Space detected', 'statusText helper matches');
    const top = panel.style.top || panel.style.getPropertyValue('top');
    const right = panel.style.right || panel.style.getPropertyValue('right');
    const bottom = panel.style.bottom || panel.style.getPropertyValue('bottom');
    const left = panel.style.left || panel.style.getPropertyValue('left');
    const leftPx = parseFloat(left);
    ok(top === '16px' && (bottom === 'auto' || bottom === '') && (right === 'auto' || right === '') && Number.isFinite(leftPx) && leftPx >= 0,
      'default position is top-right via left/top, not under the Space dock (' + JSON.stringify({ top, right, bottom, left, css: panel.style.cssText }) + ')');

    // A Space opens as a dock overlay; the URL stays /home
    const dock = t.d.createElement('div');
    dock.setAttribute('data-testid', 'SpaceDock');
    t.d.body.appendChild(dock);
    t.hw._checkSpace();
    ok(t.hw._spaceDetected() === true, 'Space dock on /home is detected without a /i/spaces URL');
    ok(panel.getAttribute('data-mode') === 'open', 'panel expands once a Space dock appears');
    ok(panel.getAttribute('data-status') === 'listening', 'status: listening (Space seen, socket not up yet)');

    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow');
    ws.dispatchEvent(new t.w.Event('open'));
    t.hw._checkSpace();
    // room isn't set until a join frame, but connected is true → space + "socket connected"
    ok(t.st().connected === true, 'socket open sets connected');
    // handleFrame path also sets connected via the hook; Event('open') should have fired the listener
    ok(t.hw._statusText() === 'socket connected' || t.d.querySelector('[data-tappedin]').getAttribute('data-status') === 'socket connected', 'status: socket connected');

    t.st().sync = 'ok';
    t.hw._checkSpace();
    // checkSpace only re-renders when spaceDetected flips; force a render via debug toggle off (no-op) or status by calling render through debug
    t.hw.debug(false);
    ok(t.hw._statusText() === 'synced', 'status: synced when the dashboard flush succeeds');
  }
  {
    const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
    const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://x.com/home', runScripts: 'outside-only' });
    const orig = dom.window.console.log;
    const got = [];
    dom.window.console.log = function () { got.push([...arguments].join(' ')); return orig.apply(this, arguments); };
    class FakeWS extends dom.window.EventTarget { constructor(u) { super(); this.url = u; this.send = () => {}; } }
    Object.assign(FakeWS, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    dom.window.WebSocket = FakeWS;
    dom.window.eval(src);
    ok(got.some((l) => l.includes('[TappedIn] loaded v1.25.4')), 'startup console.log is [TappedIn] loaded v1.25.4');
    ok(!!dom.window.document.querySelector('[data-tappedin]'), 'panel mounts even when body is empty-ish at start');
  }

  // ---- 9. emoji normalization: colors, skin tones, ZWJ, flags, aliases
  {
    const t = setup();
    const N = t.hw._normalizeEmoji;
    const hearts = ["❤️","🧡","💛","💚","💙","💜","🤎","🖤","🤍","🩷","🩵","🩶"];
    const keys = hearts.map(N);
    ok(keys.every(Boolean) && new Set(keys).size === 12, 'all 12 heart colors stay distinct keys');
    ok(N("❤") === "❤️" && N("❤\uFE0F") === "❤️" && N("❤️") === "❤️", 'bare ❤ and ❤️ merge to fully-qualified ❤️');
    ok(N("❤\uFE0E") === "❤️", 'text-presentation selector FE0E is upgraded to emoji style');
    ok(N("🤍") !== N("❤️") && N("🤍") === "🤍", 'white heart 🤍 is not the same as a bare/red heart');
    ok(N("✌️") === "✌️" && N("\u270C") === "✌️", 'text-default ✌ qualifies to ✌️');
    ok(N("✌\uD83C\uDFFB") === "✌🏻" || N("✌🏻") === "✌🏻", 'skin-toned ✌🏻 does not insert FE0F before the modifier');
    const claps = ["👏","👏🏻","👏🏼","👏🏽","👏🏾","👏🏿"];
    ok(new Set(claps.map(N)).size === 6 && claps.every((e) => N(e) === e), 'all five clap skin tones plus the default stay distinct');
    ok(N("❤️‍🔥") === "❤️‍🔥" && N("❤‍🔥") === "❤️‍🔥", 'ZWJ heart-on-fire keeps FE0F and stays one grapheme');
    ok(N("👩‍💻") === "👩‍💻" && N("👩🏽‍💻") === "👩🏽‍💻" && N("👩‍💻") !== N("👩🏽‍💻"), 'ZWJ 👩‍💻 and skin-toned 👩🏽‍💻 stay distinct whole graphemes');
    ok(N("🇺🇸") === "🇺🇸" && N("🇬🇧") === "🇬🇧" && N("🇺🇸") !== N("🇬🇧"), 'flag sequences stay as one unit and stay distinct');
    ok(N(":heart:") === "❤️" && N("heart") === "❤️" && N("orange_heart") === "🧡" && N(":white_heart:") === "🤍", 'shortcodes map to the right colored heart');
    ok(N("2764.png") === "❤️" && N("2764-fe0f.svg") === "❤️", 'twemoji filenames 2764.png and 2764-fe0f.svg map to ❤️');
    ok(N("https://abs-0.twimg.com/emoji/v2/svg/2764-fe0f.svg") === "❤️", 'twemoji URL maps to ❤️');
    ok(N("1f9e1.svg") === "🧡" && N("1f90d.png") === "🤍", 'twemoji filenames for orange and white hearts');
    ok(N("1f469-1f3fd-200d-1f4bb.svg") === "👩🏽‍💻", 'twemoji filename for a ZWJ + skin-tone sequence');
    ok(N("✋") === "✋" && !N("✋").includes("\uFE0F"), '✋ is already emoji-presentation: no extra FE0F');
    ok(!N("hello") && !N("dead") && !N("©"), 'plain text, hex-looking words and bare copyright are not reactions');

    // socket parse + dashboard payload use the normalized form
    const ev = t.hw._parse(frame("R", { twitter_id: "1", username: "alice" }, { type: 2, body: "❤" }));
    ok(ev && ev.r.emoji === "❤️", 'socket parse stores fully-qualified ❤️ for a bare ❤ body');
    const ev2 = t.hw._parse(frame("R", { twitter_id: "1", username: "alice" }, { type: 2, body: ":heart:" }));
    ok(ev2 && ev2.r.emoji === "❤️", 'socket parse maps :heart: shortcode');
    const ev3 = t.hw._parse(frame("R", { twitter_id: "1", username: "alice" }, { type: 2, body: "2764-fe0f.svg" }));
    ok(ev3 && ev3.r.emoji === "❤️", 'socket parse maps a twemoji filename body');

    // same-session merge: a bare ❤ already on the board folds into ❤️ when a qualified one arrives
    const t2 = setup();
    const ws = new t2.w.WebSocket("wss://x.pscp.tv/chatapi/v1/chatnow");
    ws.send(joinFrame("R"));
    t2.st().emojiTotals.set("❤", 3);
    t2.st().board.set("alice", { username: "alice", total: 3, emojis: { "❤": 3 } });
    t2.st().feed.push({ emoji: "❤", username: "alice" });
    t2.st().count = 3;
    t2.emit(ws, frame("R", { twitter_id: "1", username: "alice" }, { type: 2, body: "❤️" }));
    await wait();
    ok(t2.st().emojiTotals.get("❤️") === 4 && !t2.st().emojiTotals.has("❤"), 'same-session ❤ counts merge into ❤️');
    ok(t2.st().board.get("alice").emojis["❤️"] === 4 && !t2.st().board.get("alice").emojis["❤"], 'board per-person keys merge too');
    const lastRx = t2.posted.filter((p) => p.type === "reaction").pop();
    ok(lastRx && lastRx.data.emoji === "❤️", 'dashboard sync sends the normalized ❤️');

    // colors counted separately through the socket
    const t3 = setup();
    const ws3 = new t3.w.WebSocket("wss://x.pscp.tv/chatapi/v1/chatnow"); ws3.send(joinFrame("R"));
    for (const e of ["❤️","🧡","💛","💚","💙","💜","🤎","🖤","🤍","🩷","🩵","🩶"]) {
      t3.emit(ws3, frame("R", { twitter_id: "1", username: "alice" }, { type: 2, body: e }));
    }
    t3.emit(ws3, frame("R", { twitter_id: "1", username: "alice" }, { type: 2, body: "❤" })); // merges into red
    ok(t3.st().emojiTotals.size === 12 && t3.st().emojiTotals.get("❤️") === 2, '12 heart colors on the board, red counted twice (bare + qualified)');

    // DOM img alt / src
    const t4 = setup();
    const cell = t4.d.createElement("div");
    cell.innerHTML = '<a href="/gina"><div data-testid="UserAvatar-Container-gina"></div></a>';
    t4.d.getElementById("dock").appendChild(cell);
    const img = t4.d.createElement("img");
    img.alt = "💜";
    img.src = "https://abs-0.twimg.com/emoji/v2/svg/1f49c.svg";
    cell.appendChild(img);
    t4.hw._domProcess(img);
    // wait for DOM_WAIT_MS (1800) because socket is not healthy
    await wait(2200);
    ok(t4.st().count === 1 && t4.st().emojiTotals.get("💜") === 1, 'DOM img alt/src 💜 counts (v1.24: only the 10 official reactions)');
  }

  // ---- 10. debug toggle persists
  {
    const t = setup(); t.hw.debug(true);
    ok(t.w.localStorage.getItem('tappedin-debug') === '1', 'debug toggle persisted');
    t.hw.debug(false); ok(t.w.localStorage.getItem('tappedin-debug') === '0', 'debug toggle off');
  }

  // ---- 11. giveaway: official 10 reactions, skin-tone folding, pools, no 🔥 unless in data
  {
    const t = setup();
    const B = t.hw._baseEmoji;
    ok(B("👏") === "👏" && B("👏🏽") === "👏" && B("👏🏿") === "👏", "clap skin tones fold to 👏 for giveaway");
    ok(B("✌") === "✌️" && B("✌️") === "✌️" && B("✌🏻") === "✌️", "victory skin tones fold to ✌️");
    ok(B("👩‍💻") === "👩‍💻" && B("👩🏽‍💻") === "👩‍💻", "ZWJ 👩🏽‍💻 folds to 👩‍💻");
    ok(B("❤") === "❤️" && B("❤️") === "❤️", "bare ❤ and ❤️ still merge under baseEmoji");
    ok(B("🤍") === "🤍" && B("🤍") !== B("❤️"), "white heart stays distinct from red");
    ok(t.hw._countToward({ "👏": 2, "👏🏽": 3, "👍": 1 }, "👏") === 5, "countToward sums clap variants");
    ok(t.hw._countToward({ "❤": 1, "❤️": 2 }, "❤️") === 3, "countToward sums heart variants");

    const official = t.hw.SPACE_REACTIONS;
    ok(official.join(" ") === "😂 😲 😢 💜 💯 👏 ✊ 👍 👎 👋 ❤️ 🧡 💛 💚 💙 🤎 🖤 🩷", "Space reactions are the old ten plus the heart colours X's new tray offers, no 🔥");
    const choices0 = t.hw._giveawayChoices();
    ok(choices0.join(" ") === official.join(" ") && !choices0.includes("🔥"), "quick-picks start as the official ten, no 🔥");
    t.st().emojiTotals.set("🔥", 4);
    t.st().emojiTotals.set("👏🏽", 2);
    t.st().emojiTotals.set("❤️", 1);
    const choices = t.hw._giveawayChoices();
    ok(choices.slice(0, official.length).join(" ") === official.join(" "), "the official set stays first");
    ok(choices.includes("🔥") && choices.includes("❤️") && !choices.includes("👏🏽"), "🔥 and ❤️ appear when in the data; clap variant is folded to 👏 and not duplicated");

    t.st().board.set("alice", { username: "alice", displayName: "Alice", total: 5, emojis: { "👏": 2 } });
    t.st().board.set("bob", { username: "bob", displayName: "Bob", total: 5, emojis: { "👏🏽": 3 } });
    t.st().board.set("cara", { username: "cara", displayName: "Cara", total: 1, emojis: { "👍": 1 } });
    t.hw._give.mode = "top"; t.hw._give.emoji = "👏"; t.hw._give.excludeMe = false; t.hw._give.excludeCohosts = false;
    let { pool, max } = t.hw._givePool();
    ok(max === 3 && pool.length === 1 && pool[0].handle === "bob", "top-emoji: 👏🏽 beats 👏 two, bob wins the pool");

    t.st().board.get("alice").emojis = { "👏": 3 };
    ({ pool, max } = t.hw._givePool());
    ok(max === 3 && pool.length === 2 && pool.map((p) => p.handle).sort().join(",") === "alice,bob", "top-emoji ties include both alice and bob");

    t.hw._give.mode = "all";
    t.st().host = "hosty";
    ({ pool } = t.hw._givePool());
    ok(pool.map((p) => p.handle).sort().join(",") === "alice,bob,cara,hosty", "anyone-in-space pool is named reactors plus host");

    t.hw._give.extra = "@bob @cara";
    ({ pool } = t.hw._givePool());
    ok(pool.map((p) => p.handle).sort().join(",") === "alice,hosty", "custom @handles are excluded");
    t.hw._give.extra = "";

    ok(t.hw._parseGiveHandles("@Alice, bob; @cara cara").join(",") === "alice,bob,cara", "handle parser strips @, splits, lowercases, dedupes");

    t.st().tab = "give";
    t.hw.debug(false); // forces a render
    const root = t.d.querySelector("[data-tappedin]");
    const labels = [...root.querySelectorAll("button")].map((b) => b.textContent);
    ok(labels.includes("Giveaway"), "Giveaway tab is on the panel");
    ok([...root.querySelectorAll("input[type=radio]")].length >= 2, "giveaway mode radios render");
  }


  // ---- 12. panel stays fixed, resizes, remembers size/position, and resets
  {
    const t = setup();
    const panel = t.d.querySelector("[data-tappedin]");
    ok(!!panel, "panel is mounted for layout tests");
    ok((panel.style.position === "fixed" || panel.style.getPropertyValue("position") === "fixed"), "position is fixed (viewport, not the page)");
    ok(panel.getAttribute("popover") === "manual", "popover=manual keeps the panel in the top layer without light-dismiss");
    ok(!!panel.querySelector("[data-tidrag]"), "header is the drag handle");
    const handle = panel.querySelector("[data-tiresize]");
    ok(!!handle, "resize handle is visible when the panel is open");
    const labels = [...panel.querySelectorAll("button")].map((b) => b.textContent);
    ok(labels.includes("reset"), "reset button is on the open panel");
    ok(labels.includes("grow"), "grow button is on the open panel");

    t.hw._setPanelBox({ x: 40, y: 50, w: 400, h: 360 });
    let box = t.hw._getPanelBox();
    ok(box.pos && box.pos.x === 40 && box.pos.y === 50, "drag position is stored");
    ok(box.size && box.size.w === 400 && box.size.h === 360, "resized size is stored");
    ok(t.w.localStorage.getItem("tappedin-panel-pos") && t.w.localStorage.getItem("tappedin-panel-size"), "size and position are saved in localStorage");
    ok(panel.style.width === "400px" && panel.style.height === "360px", "panel style matches the saved size (" + panel.style.width + "x" + panel.style.height + ")");
    const body = panel.querySelector("[data-tibody]");
    ok(body && (body.style.overflowY === "auto" || body.style.getPropertyValue("overflow-y") === "auto"), "inner list stays scrollable after resize");
    ok(body && body.style.flex.indexOf("1") !== -1, "inner list fills the new height");

    // too big and too far down-right: clamp to the viewport
    Object.defineProperty(t.w, "innerWidth", { value: 500, configurable: true });
    Object.defineProperty(t.w, "innerHeight", { value: 400, configurable: true });
    t.hw._setPanelBox({ x: 400, y: 300, w: 900, h: 800 });
    box = t.hw._getPanelBox();
    const lim = t.hw._sizeLimits();
    ok(box.size.w === lim.maxW && box.size.h === lim.maxH, "size is clamped to the viewport (" + JSON.stringify({ size: box.size, lim }) + ")");
    ok(box.pos.x <= Math.max(0, 500 - box.size.w) && box.pos.y <= Math.max(0, 400 - box.size.h), "position is clamped so the panel cannot sit off-screen");
    t.hw._applyPos();
    ok(t.hw._getPanelBox().size.w === lim.maxW, "re-clamp on applyPos / window resize");

    // a pointer drag on the resize handle also changes the size
    Object.defineProperty(t.w, "innerWidth", { value: 1200, configurable: true });
    Object.defineProperty(t.w, "innerHeight", { value: 800, configurable: true });
    t.hw._setPanelBox({ x: 20, y: 20, w: 300, h: 240 });
    const PE = t.w.PointerEvent || t.w.MouseEvent;
    const fire = (type, x, y) => {
      const ev = new PE(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: x, clientY: y, pointerType: "mouse" });
      handle.dispatchEvent(ev);
    };
    try {
      fire("pointerdown", 320, 260);
      fire("pointermove", 380, 340);
      fire("pointerup", 380, 340);
      box = t.hw._getPanelBox();
      ok(box.size && box.size.w >= 350 && box.size.h >= 300, "dragging the corner handle resizes the panel (" + JSON.stringify(box.size) + ")");
    } catch (err) {
      ok(false, "resize pointer events should not throw: " + err);
    }

    t.hw._resetLayout();
    box = t.hw._getPanelBox();
    ok(box.pos === null && box.size === null, "reset clears saved size and position");
    ok(!t.w.localStorage.getItem("tappedin-panel-pos") && !t.w.localStorage.getItem("tappedin-panel-size"), "reset removes the localStorage keys");
    const top = panel.style.top || panel.style.getPropertyValue("top");
    const left = panel.style.left || panel.style.getPropertyValue("left");
    const right = panel.style.right || panel.style.getPropertyValue("right");
    ok(top === "16px" && (right === "auto" || right === "") && parseFloat(left) >= 0, "reset returns the panel to the top-right corner (" + left + "," + top + ")");
    ok(panel.style.width === "310px", "reset restores the default width");

    // Regression: after a resize, scroll, window resize (while still on-screen), and DOM
    // mutations / attach ticks must leave the panel exactly where the user put it.
    t.hw._setPanelBox({ x: 80, y: 90, w: 400, h: 320 });
    const styleOf = () => ({
      left: panel.style.left || panel.style.getPropertyValue("left"),
      top: panel.style.top || panel.style.getPropertyValue("top"),
      width: panel.style.width,
      height: panel.style.height,
      pos: JSON.stringify(t.hw._getPanelBox()),
    });
    const before = styleOf();
    ok(before.left === "80px" && before.top === "90px", "resized panel sits at the saved left/top");
    t.w.dispatchEvent(new t.w.Event("scroll"));
    t.w.dispatchEvent(new t.w.Event("resize")); // 1200x800 from earlier in this test; 80,90 still fits
    t.hw._attach();
    t.hw._checkSpace();
    t.d.body.appendChild(t.d.createElement("div")).remove();
    await wait(50);
    t.hw._attach();
    t.hw._checkSpace();
    const after = styleOf();
    ok(after.left === before.left && after.top === before.top && after.width === before.width && after.height === before.height && after.pos === before.pos,
      "scroll, resize, remount and mutations do not bounce the panel (" + JSON.stringify({ before, after }) + ")");
    // A smaller window that would clip the box may clamp; it must not jump to the default corner.
    Object.defineProperty(t.w, "innerWidth", { value: 300, configurable: true });
    Object.defineProperty(t.w, "innerHeight", { value: 250, configurable: true });
    t.w.dispatchEvent(new t.w.Event("resize"));
    const clamped = t.hw._getPanelBox();
    const sl = t.hw._sizeLimits();
    ok(clamped.pos, "clamp keeps a saved left/top; it does not revert to the default corner");
    ok((panel.style.right === "auto" || panel.style.right === ""), "still anchored with left/top after clamp");
    ok(clamped.pos.x + clamped.size.w <= 300 + 0.5 && clamped.pos.y + clamped.size.h <= 250 + 0.5, "clamped box stays on-screen");
    ok(t.w.localStorage.getItem("tappedin-panel-pos"), "position is still saved after a clamp");
  }
  {
    // Minimized / no-Space pill hides the resize handle and stays top-right by default
    const t = setup("https://x.com/home");
    t.d.getElementById("dock").remove();
    t.hw._checkSpace();
    const panel = t.d.querySelector("[data-tappedin]");
    const handle = panel.querySelector("[data-tiresize]");
    ok(!handle || handle.style.display === "none", "resize handle is hidden on the pill");
    ok((panel.style.position === "fixed" || panel.style.getPropertyValue("position") === "fixed"), "pill is also position:fixed");
  }

  {
    // Post to Jumbotron: text only from the ten official reactions, <280 chars, never auto-posts
    const t = setup();
    const st = t.st();
    st.title = "Friday Night Hangout"; st.count = 600;
    for (const [e, n] of [["🔥", 999], ["👏", 50], ["👏🏽", 40], ["💯", 70], ["😂", 20], ["😢", 2]]) st.emojiTotals.set(e, n);
    st.board.set("a", { username: "alpha", displayName: "A", total: 90, emojis: {} });
    st.board.set("b", { username: "bravo", displayName: "B", total: 80, emojis: {} });
    st.board.set("c", { username: "charlie", displayName: "C", total: 70, emojis: {} });
    st.board.set("d", { username: "delta", displayName: "D", total: 60, emojis: {} });
    st.board.set("e", { username: null, userId: "123", displayName: "E", total: 500, emojis: {} });
    let text = t.hw._buildPost();
    ok(text.includes("Friday Night Hangout: 600 reactions"), "post has title and total");
    ok(text.includes("👏 90") && text.includes("💯 70") && text.includes("😂 20") && !text.includes("🔥") && !text.includes("😢"), "post lists the top 3 official emoji only, skin tones folded, no 🔥");
    ok(text.includes("@alpha @bravo @charlie") && !text.includes("@delta") && !text.includes("123"), "post lists top 3 named reactors, skips unnamed");
    ok(!text.includes("Giveaway winner"), "no winner line before a draw");
    ok(text.endsWith("https://tappedin.fun") && !/\/s\//.test(text), "post links only the site, never a Space page (sharing is unknown here)");
    t.hw._give.history.unshift({ handle: "winnerx", emoji: null });
    text = t.hw._buildPost();
    ok(text.includes("Giveaway winner: @winnerx"), "post includes the giveaway winner");
    st.title = "x".repeat(300);
    text = t.hw._buildPost();
    ok(text.length <= 279 && text.includes("…") && text.includes("@alpha"), "long title is trimmed to stay under 280 (" + text.length + ")");
    ok(!/Hoodstreet/i.test(src), "never says Hoodstreet");
    let opened = null;
    t.w.open = (u, ...rest) => { opened = u; return null; };
    let copied = null;
    Object.defineProperty(t.w.navigator, "clipboard", { value: { writeText: (x) => { copied = x; return Promise.resolve(); } }, configurable: true });
    st.title = "Friday Night Hangout";
    t.hw._postToJumbotron();
    await wait();
    ok(opened && opened.startsWith("https://x.com/intent/post?text=") && decodeURIComponent(opened.split("text=")[1]) === copied, "click opens the X compose window with the same text it copied");
    ok(st.tab === "post" && t.d.querySelector("[data-tappedin]").textContent.includes("Post it, then pin it to the Space's Jumbotron."), "panel shows the pin hint");
    ok(!t.posted.some((p) => /post|tweet/i.test(p.type) && p.type !== "post"), "nothing is sent anywhere automatically");
  }

  // ---- 7. plan gating: Free sees live emoji counts only
  {
    const FREE = { plan: 'free', state: 'ok', features: { feed: false, leaderboard: false, giveaway: false, post: false } };
    const t = setup('https://x.com/i/spaces/1Gate', null); // no plan answer yet = Free view
    const st = t.st();
    const ws = new t.w.WebSocket('wss://x.pscp.tv/chatapi/v1/chatnow'); ws.send(joinFrame('1Gate')); await wait();
    t.emit(ws, frame('1Gate', { user_id: 'p1', twitter_id: '111', username: 'alice', display_name: 'Alice' }, { type: 2, body: '💯', v: 2 }));
    t.emit(ws, frame('1Gate', { user_id: 'p1', twitter_id: '111', username: 'alice', display_name: 'Alice' }, { type: 2, body: '💯', v: 2 }));
    t.emit(ws, frame('1Gate', { user_id: 'p2', twitter_id: '222', username: 'bobby', display_name: 'Bobby' }, { type: 2, body: '👏', v: 2 }));
    await wait(50);
    t.hw.debug(false);
    const root = () => t.d.querySelector('[data-tappedin]');
    const text = () => root().textContent;
    const btnByLabel = (l) => [...root().querySelectorAll('button')].find((b) => b.textContent === l);
    ok(st.count === 3, 'Free still counts reactions (3)');
    ok(text().includes('💯') && text().includes('👏'), 'Free sees the live emoji counts in the header');
    ok(!/alice|bobby/i.test(text()), 'Free panel shows no reactor names (landed on the Emojis tab)');
    ok(!!btnByLabel('Feed').getAttribute('data-tilocked') && !!btnByLabel('Leaderboard').getAttribute('data-tilocked') && !!btnByLabel('Giveaway').getAttribute('data-tilocked') && !!btnByLabel('Post to Jumbotron').getAttribute('data-tilocked'), 'Feed, Leaderboard, Giveaway and Post to Jumbotron are marked locked');
    ok(!btnByLabel('Emojis').getAttribute('data-tilocked'), 'Emojis tab is not locked');
    btnByLabel('Leaderboard').click(); await wait();
    ok(/part of the full Tapped In plan/.test(text()) && text().includes('Unlock everything with Tapped In — $10/mo, 14 days free, or hold 1 HER ERA.') && !/alice|bobby/i.test(text()), 'clicking Leaderboard shows the Tapped In upsell and no names');
    const upsell = [...root().querySelectorAll('div')].find((d) => /Unlock everything with Tapped In — \$10\/mo, 14 days free, or hold 1 HER ERA/.test(d.textContent) && d.children.length === 0);
    const ustyle = ((upsell && (upsell.getAttribute('style') || '')) + ' ' + ((upsell && upsell.style.fontVariantEmoji) || '')).toLowerCase();
    ok(upsell && ustyle.includes('text') && /system-ui/.test((upsell && upsell.getAttribute('style')) || ''), 'upsell digits use text presentation, not the padded emoji font');
    const a = root().querySelector('a[data-tiupgrade]');
    ok(a && a.href === 'https://tappedin.fun/dashboard/billing' && a.textContent === 'Upgrade or use a code', 'upsell links to Plan & billing');
    ok(text().includes('Have a code? Enter it on your Plan & billing page.'), 'Free upsell says where to enter a code');
    btnByLabel('Feed').click(); await wait();
    ok(/part of the full Tapped In plan/.test(text()) && !/alice|bobby/i.test(text()), 'Feed is locked on Free');
    let opened = null; t.w.open = (u) => { opened = u; return null; };
    t.hw._postToJumbotron(); await wait();
    ok(opened === null && /Post to Jumbotron is part of the full Tapped In plan/.test(text()), 'Post to Jumbotron does not open X on Free');
    await t.hw._startGiveaway(); await wait();
    ok(t.hw._give.winner === null && t.hw._give.history.length === 0 && /giveaway picker is part of the full Tapped In plan/.test(text()), 'giveaway cannot be drawn on Free');
    ok(!/unnamed · copy debug/.test(text()), 'no unnamed-names nag on Free');
    ok(types(t.posted, 'reaction').length >= 3, 'Free reactions are still handed to the background to sync');
    t.posted.length = 0;
    // upgrade arrives from the background
    t.w.dispatchEvent(new t.w.MessageEvent('message', { source: t.w, data: { [TAG]: true, dir: 'in', type: 'plan', data: { plan: 'host', state: 'ok', features: { feed: true, leaderboard: true, giveaway: true, post: true }, upgradeUrl: 'https://evil.example/' } } }));
    await wait(30);
    ok(t.hw._plan().plan === 'host' && t.hw._plan().upgradeUrl.startsWith('https://tappedin.fun/'), 'plan update applied; foreign upgrade URLs ignored');
    ok(/Pick a random person/.test(text()) && !/part of the full Tapped In plan/.test(text()), 'Host sees the giveaway picker on the tab they had open');
    btnByLabel('Feed').click(); await wait();
    ok(/alice/i.test(text()), 'Host sees the feed');
    btnByLabel('Leaderboard').click(); await wait();
    ok(/alice/.test(text()) && /bobby/.test(text()), 'Host sees the leaderboard');
    // malformed plan can not unlock anything
    t.hw._setPlan({ plan: 'pro', features: { feed: 'yes', leaderboard: 1, giveaway: null } });
    ok(!t.hw._can('feed') && !t.hw._can('leaderboard') && !t.hw._can('giveaway') && !t.hw._can('post'), 'only literal true unlocks a feature');
    t.hw._setPlan(FREE);
    ok(/part of the full Tapped In plan/.test(text()), 'dropping back to Free locks the open tab again');
    // "check again" asks the background to re-check
    t.posted.length = 0;
    [...root().querySelectorAll('button')].find((b) => /Check again/.test(b.textContent)).click(); await wait();
    ok(t.posted.some((p) => p.type === 'plan?' && p.data && p.data.force), 'Check again asks for a fresh plan');
  }

  // ---- 7b. background plan cache: fail closed, short grace, never blocks syncing
  {
    const bsrc = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
    const mk = (store, fetchFn) => {
      const listeners = [];
      const chrome = { runtime: { onMessage: { addListener: (f) => listeners.push(f) } },
        storage: { local: { get: async (k) => { const o = {}; for (const x of [].concat(k)) o[x] = store[x]; return o; }, set: async (o) => Object.assign(store, o) }, onChanged: { addListener: () => {} } },
        tabs: { sendMessage: () => Promise.resolve(), query: async () => [] } };
      new Function('chrome', 'fetch', 'setTimeout', 'AbortController', bsrc)(chrome, fetchFn, () => 1, AbortController);
      const ask = (msg) => new Promise((res) => listeners[0](msg, {}, res));
      return { ask, listeners };
    };
    const KEY = 'hw_' + 'a'.repeat(48);
    const hostResp = { plan: 'host', features: { feed: true, leaderboard: true, giveaway: true, post: true }, keyValid: true, upgradeUrl: 'https://tappedin.fun/#pricing' };
    // no key -> Free, no network call
    let calls = 0;
    let b = mk({}, async () => { calls++; return { ok: true, json: async () => hostResp }; });
    let p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'free' && p.state === 'nokey' && !p.features.feed && calls === 0, 'no key: Free, and no request made');
    // key -> asks server, posts the key in the body not the URL
    let seen = null;
    let store = { hwKey: KEY };
    b = mk(store, async (u, o) => { calls++; seen = { u, o }; return { ok: true, json: async () => hostResp }; });
    p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'host' && p.features.giveaway && seen.u === 'https://tappedin.fun/api/extension/plan' && !seen.u.includes(KEY) && JSON.parse(seen.o.body).key === KEY, 'Host answer applied; key sent in the POST body');
    // fresh cache: no second request
    const n = calls; await b.ask({ hw: true, type: 'plan?' });
    ok(calls === n, 'fresh answer is cached (no extra request)');
    // server down: within grace keep last good answer
    store.hwPlan.at = Date.now() - 20 * 60 * 1000;
    b = mk(store, async () => { throw new Error('down'); });
    p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'host' && p.state === 'stale', 'server unreachable: last good answer kept for a short grace period');
    // grace over: Free
    store.hwPlan.at = Date.now() - 7 * 60 * 60 * 1000;
    p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'free' && p.state === 'offline' && !p.features.feed, 'server unreachable past the grace period: fails closed to Free');
    // never reached the server: Free
    b = mk({ hwKey: KEY }, async () => ({ ok: false, status: 503, json: async () => ({}) }));
    p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'free' && p.state === 'offline', 'server error with nothing cached: Free');
    // a cached answer for an old key is not reused for a new key
    store = { hwKey: 'hw_' + 'b'.repeat(48), hwPlan: { key: KEY, at: Date.now(), data: hostResp } };
    b = mk(store, async () => { throw new Error('down'); });
    p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'free', 'cached plan belongs to one key only');
    // key rejected by server
    b = mk({ hwKey: KEY }, async () => ({ ok: true, json: async () => ({ plan: 'free', keyValid: false, features: { feed: false, leaderboard: false, giveaway: false, post: false } }) }));
    p = await b.ask({ hw: true, type: 'plan?' });
    ok(p.plan === 'free' && p.state === 'badkey', 'unrecognised key: Free with a clear state');
    // popup entry
    b = mk({ hwKey: KEY }, async () => ({ ok: true, json: async () => hostResp }));
    p = await new Promise((res) => b.listeners[b.listeners.length - 1]({ hwPopup: 'plan' }, {}, res));
    ok(p.plan === 'host', 'popup can read the plan too');
  }

  console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
  process.exit(failed ? 1 : 0);
})();
