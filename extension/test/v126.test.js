// Run: node extension/test/v126.test.js  (no jsdom needed)
// Tests extension/background.js with a fake chrome: batch ids on retry, surviving a worker restart, auto-connect checks.
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '../background.js'), 'utf8');
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const KEY = 'hw_' + 'a'.repeat(48);

function boot({ session = {}, fetchImpl } = {}) {
  const timers = [];
  const local = { hwKey: KEY }, sess = { ...session };
  const listeners = [];
  const calls = [];
  const area = (store) => ({
    get: async (k) => (typeof k === 'string' ? { [k]: store[k] } : { ...store }),
    set: async (o) => { Object.assign(store, JSON.parse(JSON.stringify(o))); },
  });
  const chrome = {
    runtime: { getManifest: () => ({ version: '1.26.2' }), onMessage: { addListener: (f) => listeners.push(f) } },
    storage: { local: area(local), session: area(sess), onChanged: { addListener() {} } },
    tabs: { sendMessage: () => Promise.resolve(), query: async () => [], onRemoved: { addListener() {} } },
  };
  const ctx = {
    chrome, console, crypto: { randomUUID: () => 'batch-' + (calls.length + Math.random()) },
    setTimeout: (f, ms) => { timers.push(f); return timers.length; }, clearTimeout: () => {},
    fetch: async (url, opts) => { calls.push({ url, body: opts && opts.body ? JSON.parse(opts.body) : null }); return fetchImpl(url, opts, calls); },
    AbortController, WebSocket: function () {}, TextDecoder, self: { addEventListener() {} },
  };
  vm.createContext(ctx); vm.runInContext(src, ctx);
  const send = (msg, sender = { tab: { id: 1 }, frameId: 0 }) => listeners.forEach((l) => l(msg, sender, () => {}));
  const flushNow = async () => { await new Promise((r) => setTimeout(r, 25)); const t = timers.splice(0); for (const f of t) await f(); await new Promise((r) => setTimeout(r, 30)); };
  return { send, flushNow, calls, sess, listeners, timers };
}
const ingestCalls = (calls) => calls.filter((c) => /ingest_events/.test(c.url));
const join = (b) => { b.send({ hw: true, type: 'join', data: { room: '1AbCdEfGh', title: 'T' } }); };
const react = (b, n) => { for (let i = 0; i < n; i++) b.send({ hw: true, type: 'reaction', data: { room: '1AbCdEfGh', emoji: '❤️', userId: 'u' + i, ts: 1000 + i } }); };

(async () => {
  // 1. a failed send is retried with the same batch id and the same reactions
  let fail = true;
  const a = boot({ fetchImpl: async () => { if (fail) throw new Error('offline'); return { ok: true, text: async () => '{}' }; } });
  await new Promise((r) => setTimeout(r, 20));
  join(a); react(a, 3); await a.flushNow();
  fail = false; await a.flushNow();
  const ic = ingestCalls(a.calls);
  ok(ic.length >= 2, 'retried after a failed send (' + ic.length + ' calls)');
  ok(ic[0].body.p_batch && ic[0].body.p_batch === ic[1].body.p_batch, 'the retry carries the same batch id');
  ok(ic[1].body.p_reactions.length === 3, 'the retry carries the same 3 reactions, not more');
  react(a, 2); await a.flushNow();
  const ic2 = ingestCalls(a.calls);
  ok(ic2[ic2.length - 1].body.p_batch !== ic[0].body.p_batch && ic2[ic2.length - 1].body.p_reactions.length === 2, 'after success the next batch gets a new id');

  // 2. unsent reactions are copied to session storage, and a restarted worker sends them
  const b = boot({ fetchImpl: async () => { throw new Error('offline'); } });
  await new Promise((r) => setTimeout(r, 20));
  join(b); react(b, 4);
  await b.flushNow();
  await b.timers.splice(0).reduce((p, f) => p.then(f), Promise.resolve());
  await new Promise((r) => setTimeout(r, 30));
  const saved = b.sess.hwBuf && b.sess.hwBuf['1AbCdEfGh'];
  ok(!!saved && ((saved.inflight && saved.inflight.reactions.length) || saved.reactions.length) === 4, 'unsent reactions were saved to session storage');
  const c = boot({ session: { hwBuf: b.sess.hwBuf }, fetchImpl: async () => ({ ok: true, text: async () => '{}' }) });
  await new Promise((r) => setTimeout(r, 30));
  await c.flushNow();
  const cc = ingestCalls(c.calls);
  ok(cc.length >= 1 && cc[0].body.p_reactions.length === 4, 'a restarted worker sends the saved reactions');

  // 3. auto-connect only accepts tappedin.fun and a well-formed key
  const d = boot({ fetchImpl: async () => ({ ok: true, text: async () => 'bad space id' }) });
  const replies = [];
  const tryConnect = async (sender, key) => { const r = []; d.listeners.forEach((l) => l({ hwConnect: true, key }, sender, (x) => r.push(x))); await new Promise((r2) => setTimeout(r2, 30)); return r; };
  const evil = await tryConnect({ origin: 'https://evil.example', url: 'https://evil.example/' }, KEY);
  ok(evil.length === 1 && evil[0].ok === false, 'connect from another site is refused');
  const badFmt = await tryConnect({ origin: 'https://tappedin.fun' }, 'hw_nope');
  ok(badFmt.length === 1 && badFmt[0].ok === false, 'a malformed key is refused');
  const good = await tryConnect({ origin: 'https://tappedin.fun' }, KEY);
  ok(good.length === 1 && good[0].ok === true, 'a good key from tappedin.fun is accepted');
  void replies;

  // 4. manifest
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, '../manifest.json'), 'utf8'));
  ok(m.version === '1.26.2', 'manifest is 1.26.2');
  const popup = fs.readFileSync(path.join(__dirname, '../popup.html'), 'utf8');
  ok(popup.includes('Upgrade or use a code') && popup.includes('https://tappedin.fun/dashboard/billing'), 'popup has Upgrade or use a code to Plan & billing');
  const popupJs = fs.readFileSync(path.join(__dirname, '../popup.js'), 'utf8');
  ok(popupJs.includes('showUpgrade(!paid)'), 'popup hides the upgrade button on the full plan');
  ok(!JSON.stringify(m).includes('twitter.com'), 'no twitter.com match');
  ok(m.content_scripts.some((s) => s.js.includes('connect.js') && s.matches.every((x) => x.startsWith('https://tappedin.fun/dashboard/'))), 'connect.js only on tappedin.fun/dashboard');
  ok(!(m.permissions || []).some((p) => ['tabs', 'cookies', 'webRequest', 'scripting'].includes(p)), 'still no tabs/cookies/webRequest/scripting permissions');
  console.log(failed ? failed + ' FAILED' : 'all passed');
  process.exit(failed ? 1 : 0);
})();
