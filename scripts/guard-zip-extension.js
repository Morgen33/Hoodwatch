// The dashboard download is the gated v1.9.7 build, reconstructed from
// extension-dist/tappedin-extension.zip.b64. The extension/ folder in this
// repo is the older v1.21.0 line and must not silently replace that download.
console.error(`zip-extension: refusing to overwrite public/tappedin-extension.zip.

The site download is the gated Tapped In v1.9.7 build, written by
  npm run decode-extension-zip
from extension-dist/ during prebuild. The extension/ folder is the older
v1.21.0 line and is not what hosts should get.

To refresh the download, replace extension-dist/tappedin-extension.zip.b64
with a new base64 of a zip whose root folder is extension/ and whose
manifest version matches scripts/decode-extension-zip.js, then run the
decode script.`);
process.exit(1);
