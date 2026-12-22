# Tapped In — Chrome Web Store listing

Prepared Dec 22, 2026 for extension v1.26.2. The store upload is the extension/ files with manifest.json at the zip root (the icons are written to extension/icons/ by `npm run decode-extension-zip`). Image assets (icons, screenshots, promo tile) are not stored in this repo because GitHub's file tools can't push binaries; the icon source is extension/icons/icon.svg.

## Store listing

**Name:** Tapped In

**Short description (≤132 chars):**
See who's reacting in your X Spaces. Syncs reactions to your Tapped In dashboard.
(81 characters, same as the manifest description)

**Category:** Social & Communication

**Language:** English

**Full description:**

Tapped In shows X Space hosts who is actually engaging in the room.

Open a Space on x.com and a small Tapped In panel counts the emoji reactions as they happen. If you save a Tapped In key in the extension, the reactions also sync to your own Tapped In dashboard, so you can look at them after the Space ends.

What you get:
• Live emoji counts in the panel while you host. Free.
• On the Tapped In plan ($10/month, 14-day free trial, no card to start): who reacted and with what (feed and leaderboard), a giveaway picker that draws from the people who reacted, and a shareable card for your top reactors. On your dashboard: listener counts over time, regulars across Spaces, and optional wallet allowlists.
• Works with the reactions X shows in the Space, including the heart colours in X's newer Spaces.

How it works:
1. Sign in with X at tappedin.fun and copy your key from the Extension page.
2. Click the Tapped In icon in Chrome's toolbar, paste the key and press Save key.
3. Open a Space on x.com. The panel appears and starts counting.

What it reads and what it doesn't: the extension only runs on x.com, and only reads what X already shows everyone in the Space: reactions, who sent them, the Space's title and host, and listener counts. It never posts, reacts or sends anything into a Space for you. It doesn't read your DMs, timeline or passwords. Without a key, nothing leaves your browser. Full details: https://tappedin.fun/privacy

Tapped In is not affiliated with X Corp.

(If you want to trim this, the first two paragraphs plus "What it reads" are enough.)

**Single purpose statement (review form):**
Count emoji reactions and listener numbers in X Spaces the user is in, show them in an on-page panel, and, if the user saves their Tapped In key, sync them to the user's own Tapped In dashboard.

**Privacy policy URL:** https://tappedin.fun/privacy
**Homepage URL:** https://tappedin.fun
**Support URL:** https://tappedin.fun/support
**Contact email:** 333morgen@gmail.com

**Assets:** icon 128×128, three 1280×800 screenshots and a 440×280 small promo tile were made with the real panel and the live site, with invented sample accounts clearly labelled on the images. Keep that label.

## Permissions (manifest v3)

**storage**
Saves the user's Tapped In key and the last plan answer inside the extension, so the key survives a browser restart. Nothing else is stored with it.

**Host permission: https://gyspxodpxmpzxwskrbia.supabase.co/\***
Tapped In's database endpoint. The extension's background service worker sends the Space's reactions, listener counts and participant list there (only when the user has saved a key), using the user's key as the credential.

**Host permission: https://\*.pscp.tv/\***
X's own Spaces chat servers. On x.com the Space's reactions travel over a chat connection that X's page sometimes doesn't expose to the extension. When that happens the extension's background opens the same read-only connection, using the chat access X already issued to the signed-in user, and requests chat history. It only listens; it sends no messages. The access code stays in memory and is never sent to Tapped In.

**Content script on https://x.com/\* (hook.js, runs in the page's own context at document_start)**
This is where the reading happens. It has to run in the page's context and early, because X's Space reactions arrive through the page's own network connections and the extension has to watch them (read-only) before X's code starts them. It also draws the on-page panel. It reads nothing outside Spaces and sends nothing to X.

**Content script on https://x.com/\* (bridge.js, isolated world)**
Relays messages between the page script and the background service worker, which is the only part that talks to Tapped In.

(The manifest has no "tabs", "cookies", "clipboardRead", "webRequest", "scripting" or "<all_urls>" permissions.)

**Remote code:** none. All JavaScript is in the package. The plan check at tappedin.fun/api/extension/plan returns JSON only.

## Things in the code worth knowing before review

1. **Reads one cookie value.** hook.js reads x.com's `twid` cookie to get the user's own numeric account ID, so their own reactions can be recognised (X doesn't echo those back). It reads no other cookie. This is disclosed in the privacy policy.
2. **Patches WebSocket, XMLHttpRequest and fetch in the x.com page** to watch (read-only) X's Space traffic. This is the part a reviewer is most likely to ask about. It is not obfuscated (hook.js is readable, about 2,500 lines) and nothing from it is sent anywhere except the Space data listed above.
3. **Hard-coded Supabase publishable key** in background.js. It's the public client key. The per-user Tapped In key is what authorises writes.

## Data usage disclosure (the "Privacy practices" tab)

**Does the extension collect or use any of these? Tick:**
- ☑ **Personally identifiable information** — X handles, display names, profile picture links and X user IDs of the people in a Space (reactors, speakers, listeners X lists) and of the host.
- ☑ **Authentication information** — the user's Tapped In key (stored locally, sent to Tapped In to authorise syncing) and the X Space chat access code X already issued to the signed-in user (held in memory only, used only to listen to X's pscp.tv chat servers, never stored, never sent to Tapped In).
- ☑ **Website content** — reaction emoji, Space titles/IDs and listener counts read from the x.com page.

**Leave unticked:** Health information; Financial and payment information (payments happen on tappedin.fun through Stripe, not in the extension); Personal communications (the extension reads reactions only, not chat message text); Location; Web history; User activity (it doesn't record the user's own clicks, scrolling or typing).

Judgement call: the extension does watch X's network traffic inside x.com to read Space data. I read "User activity" as being about the user's own behaviour, so I left it off. If the review team reads it the other way, ticking it is harmless and the policy already describes everything.

**Certifications (tick all three):**
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases. (Supabase, Vercel and Stripe are the providers that run the service.)
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Review risk, plainly

- **Most likely to slow review:** the content script that patches WebSocket/XHR/fetch on x.com, plus using X's chat access code from the background (needs the `*.pscp.tv` host permission). Neither can be dropped without losing the extension's main job. The second one (background chat connection and the pscp.tv permission) is a fallback for when X's page won't expose the chat; dropping it is possible but would leave some Spaces uncounted.
- **Probably droppable:** the Supabase host permission. Supabase answers cross-origin preflight requests with `access-control-allow-origin: *` and allows the headers we send (I checked with a test request), and the plan check to tappedin.fun already works without any host permission. It needs a real-browser test before removing, so I left it in.
- **Droppable:** `twitter.com` in the content script matches (X redirects to x.com). Fewer hosts looks better to reviewers. Not changed.
- **Listing mismatches to avoid:** don't claim "no data leaves your browser" (it does, when a key is saved), and keep the "not affiliated with X Corp." line.


## v1.26.2 (Dec 22, 2026)

The popup and the Free-plan panel now have an "Upgrade or use a code" button that opens Plan & billing, where a promo code can be entered. No new permissions.

## v1.26.1 (Dec 15, 2026)

Copy-only change: the Free-plan upsell now says $10/mo (was $12/mo). No new permissions, no behavior change.

## v1.26.0 changes for review (Dec 15, 2026)
- **Content scripts:** the twitter.com match was removed (X redirects to x.com). hook.js and bridge.js now run on https://x.com/* only. A new, small connect.js runs only on https://tappedin.fun/dashboard/*; it lets the Tapped In dashboard hand a new key to the extension (no copy and paste). It accepts the key only from tappedin.fun and only in the exact format hw_ plus 48 hex characters, and reads nothing from the page.
- **storage permission:** now also used with chrome.storage.session to keep reactions that haven't reached Tapped In yet if the browser stops the extension's background worker. Session storage is cleared when the browser closes.
- **Error notes:** on a sync or worker error the background sends a short note (error text, extension version, the user's key) to Tapped In's own database endpoint, at most one per kind every 10 minutes. No Space content.
- **Update notice:** the plan check returns the newest version number; the popup shows "Update available" for unpacked installs. No code is downloaded.
- **Authentication information (Privacy practices tab):** tick it for two things: (1) the user's Tapped In key; (2) the X Space chat access code that X already issued to the signed-in user, which is held in memory only, used only to listen to X's pscp.tv chat servers, never stored and never sent to Tapped In.
- Remote code: none. Still no tabs, cookies, webRequest, scripting or <all_urls> permission.
