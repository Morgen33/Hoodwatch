The dashboard download at /tappedin-extension.zip is the gated Tapped In v1.9.7 build.

GitHub's file tools from this environment can't push a binary zip, so the zip is stored here as base64 and written into public/ by `scripts/decode-extension-zip.js` (npm prebuild / predev).

The `extension/` folder in this repo is the older v1.21.0 line and is not what the download serves. `npm run zip-extension` is guarded so it cannot overwrite the download.
