The dashboard download at /tappedin-extension.zip is Tapped In v1.22.0.

The source of truth is the `extension/` folder in this repo (v1.22.0: the gated panel, plus reading X's Space chat with the
chat pass X issues, read-only, from the extension background). Tests: `JSDOM_PATH=/path/to/node_modules/jsdom node extension/test/test.js`
and `JSDOM_PATH=... node extension/test/v122.test.js`.

GitHub's file tools from this environment can't push a binary zip, so the zip built from `extension/` (files under an
`extension/` folder at the zip root) is stored here as base64 and written into public/ by `scripts/decode-extension-zip.js`
(npm prebuild / predev), which refuses any version other than the one it expects.

The older v1.21.0 line that used to live in `extension/` is in git history (commit b678cc0).
