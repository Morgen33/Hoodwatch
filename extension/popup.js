const keyEl = document.getElementById("key");
const statusEl = document.getElementById("status");
const upgradeEl = document.getElementById("upgrade");

const setStatus = (text, good) => { statusEl.textContent = text; statusEl.style.color = good ? "#c6ff3d" : "#ff4d6d"; };

chrome.storage.local.get("hwKey").then(({ hwKey }) => {
  if (hwKey) { keyEl.value = hwKey; setStatus("✓ Key saved. Open a Space to start tracking.", true); }
});

document.getElementById("save").addEventListener("click", async () => {
  const key = keyEl.value.trim();
  if (!/^hw_[0-9a-f]{48}$/.test(key)) return setStatus("That doesn't look like a Tapped In key (starts with hw_).");
  setStatus("Checking…", true);
  const res = await chrome.runtime.sendMessage({ hwPopup: "test", key });
  if (res && res.invalid) return setStatus("Key not recognized — generate a new one on your dashboard.");
  await chrome.storage.local.set({ hwKey: key });
  setStatus(res && res.ok ? "✓ Connected! Open a Space to start tracking." : "Saved, but couldn't reach Tapped In right now.", !!(res && res.ok));
});

// Which plan this key is on, and what the panel shows for it. Free sees live emoji counts only.
const planEl = document.getElementById("plan");
const SITE_BILLING = "https://tappedin.fun/dashboard/billing";
const cmpVer = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function showUpgrade(show) {
  if (!upgradeEl) return;
  upgradeEl.hidden = !show;
  upgradeEl.href = SITE_BILLING;
}
function showPlan(p) {
  planEl.replaceChildren();
  const line = (text, cls) => { const d = document.createElement("div"); if (cls) d.className = cls; d.textContent = text; planEl.append(d); return d; };
  if (!p) { showUpgrade(true); return; }
  // A new build is out: unpacked installs don't update by themselves, so say so.
  try {
    const mine = chrome.runtime.getManifest().version;
    if (p.latest && cmpVer(p.latest, mine) > 0) {
      const d = line("Update available: v" + p.latest + " (you have v" + mine + "). ", "note");
      const a = document.createElement("a"); a.href = p.updateUrl || "https://tappedin.fun/dashboard/extension"; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = "Get it";
      d.append(a);
    }
  } catch { /* ignore */ }
  const f = p.features || {};
  const paid = f.feed && f.leaderboard && f.giveaway && f.post;
  showUpgrade(!paid);
  if (p.state === "nokey") { line("Plan: Free"); line("Save your key and we'll check your plan. Until then the panel shows live emoji counts only.", "note"); return; }
  if (p.state === "badkey") { line("Plan: Free"); line("That key isn't recognized. Generate a new one on your dashboard.", "note"); return; }
  if (p.state === "offline") { line("Plan: Free for now"); line("Couldn't reach Tapped In to check. Reactions still count and sync; the plan check retries every few minutes.", "note"); return; }
  const name = p.plan === "pro" || p.plan === "host" ? "Tapped In" : "Free";
  line("Plan: " + name + (p.state === "stale" ? " (last checked a while ago)" : ""));
  if (paid) line("Everything is unlocked: who reacted, the leaderboard, giveaways and Post to Jumbotron.", "note");
  else { line("The panel shows live emoji counts. Unlock everything with Tapped In — $10/mo, 14 days free, or hold 1 HER ERA. Have a code? Use it on Plan & billing.", "note"); }
}
const refreshPlan = () => chrome.runtime.sendMessage({ hwPopup: "plan" }).then(showPlan).catch(() => { showUpgrade(true); });
refreshPlan();
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c.hwKey) setTimeout(refreshPlan, 400); });
