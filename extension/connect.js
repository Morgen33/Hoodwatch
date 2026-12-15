// Runs only on tappedin.fun/dashboard pages. Lets the Tapped In website hand a freshly made key to this extension,
// so there is nothing to copy and paste. It never reads the page, and only accepts a key in the exact key format.
const ORIGIN = "https://tappedin.fun";

function announce() {
  try { window.postMessage({ tappedin: "ext-present", version: chrome.runtime.getManifest().version }, ORIGIN); } catch { /* extension reloaded */ }
}

window.addEventListener("message", (e) => {
  if (e.source !== window || e.origin !== ORIGIN || !e.data) return;
  if (e.data.tappedin === "ping") return announce();
  if (e.data.tappedin !== "connect") return;
  const key = String(e.data.key || "");
  if (!/^hw_[0-9a-f]{48}$/.test(key)) return;
  const done = (r) => window.postMessage({ tappedin: "connect-result", ok: !!(r && r.ok), invalid: !!(r && r.invalid) }, ORIGIN);
  try { chrome.runtime.sendMessage({ hwConnect: true, key }).then(done).catch(() => done(null)); } catch { done(null); }
});

announce();
