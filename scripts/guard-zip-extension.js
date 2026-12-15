// The dashboard download is the gated v1.25.3 build, reconstructed from
// extension-dist/tappedin-extension.zip.b64. The extension/ folder is its source;
// the download only changes when extension-dist/ is rebuilt from it on purpose.
console.error(`zip-extension: refusing to overwrite public/tappedin-extension.zip.

The site download is the gated Tapped In v1.25.3 build, written by
  npm run decode-extension-zip
from extension-dist/ during prebuild. The extension/ folder is the source
of that build.

To refresh the download, replace extension-dist/tappedin-extension.zip.b64
with a new base64 of a zip whose root folder is extension/ and whose
manifest version matches scripts/decode-extension-zip.js, then run the
decode script.`);
process.exit(1);
