The dashboard download at /tappedin-extension.zip is Tapped In v1.25.4.

The source of truth is the `extension/` folder in this repo (v1.24.0: the on-screen fallback only counts X's 10 Space reactions inside the Space panel, and reads the Space id from React data; v1.23.0: recognises X's new floating Spaces panel on x.com/home (Dec 2026) and finds the Space id without a /i/spaces URL; v1.22.0 added the gated panel, plus reading X's Space chat with the
chat pass X issues, read-only, from the extension background). Tests: `JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/test.js`
`JSDOM_PATH=... node extension/test/v122.test.js` and `JSDOM_PATH=... node extension/test/v123.test.js` and `JSDOM_PATH=... node extension/test/v124.test.js`.

GitHub's file tools from this environment can't push a binary zip, so the zip built from `extension/` (files under an
`extension/` folder at the zip root) is stored here as base64 and written into public/ by `scripts/decode-extension-zip.js`
(npm prebuild / predev), which refuses any version other than the one it expects.

The older v1.21.0 line that used to live in `extension/` is in git history (commit b678cc0).
