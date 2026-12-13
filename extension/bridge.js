// Isolated-world relay: page (hook.js) <-> background service worker.
const TAG = "__hoodwatch__";

window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data || !e.data[TAG] || e.data.dir !== "out") return;
  if (e.data.type === "plan?") return; // handled below
  try {
    chrome.runtime.sendMessage({ hw: true, type: e.data.type, data: e.data.data });
  } catch {
    // extension was reloaded; page needs a refresh
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.hw && msg.type === "sync") {
    window.postMessage({ [TAG]: true, dir: "in", type: "sync", data: msg.status }, "*");
  }
  // X's chat, read by the background with your chat pass: hand it to the page for parsing (same origin only)
  if (msg && msg.hw && (msg.type === "chatframe" || msg.type === "chatstatus" || msg.type === "chathistory")) {
    window.postMessage({ [TAG]: true, dir: "in", type: msg.type, data: msg.data }, window.location.origin);
  }
});

// Plan: ask the background what this key's owner gets, now and every few minutes, and hand it to the panel.
// The panel starts on the Free view until an answer arrives.
function sendPlan(plan) {
  window.postMessage({ [TAG]: true, dir: "in", type: "plan", data: plan }, "*");
}
function askPlan(force) {
  try {
    chrome.runtime.sendMessage({ hw: true, type: "plan?", force: !!force }, (plan) => {
      if (chrome.runtime.lastError || !plan) return;
      sendPlan(plan);
    });
  } catch {
    // extension was reloaded; page needs a refresh
  }
}
askPlan(false);
setInterval(() => askPlan(false), 5 * 60 * 1000);
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.hw && msg.type === "plan" && msg.plan) sendPlan(msg.plan);
});
// the panel can ask again (e.g. right after you click "Check again")
window.addEventListener("message", (e) => {
  if (e.source === window && e.data && e.data[TAG] && e.data.dir === "out" && e.data.type === "plan?") askPlan(!!(e.data.data && e.data.data.force));
});
