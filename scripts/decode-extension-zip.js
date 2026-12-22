// Rebuilds public/tappedin-extension.zip from the checked-in base64 in extension-dist/.
// (A binary zip can't be pushed through the GitHub file tools we have here.)
// Used as npm prebuild / predev. Exits non-zero with a clear error if anything is wrong —
// a failed decode must not leave a stale or missing download on the site.

const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const srcDir = path.join(root, "extension-dist");
const dest = path.join(root, "public", "tappedin-extension.zip");
const EXPECTED_VERSION = "1.26.2";

function fail(msg) {
  console.error(`decode-extension-zip: ${msg}`);
  process.exit(1);
}

if (!fs.existsSync(srcDir)) fail(`Missing ${srcDir}. Cannot build the extension download.`);

const parts = fs
  .readdirSync(srcDir)
  .filter((f) => f === "tappedin-extension.zip.b64" || /^tappedin-extension\.zip\.b64\.\d+$/.test(f))
  .sort();
if (!parts.length) fail("No base64 source in extension-dist/ (expected tappedin-extension.zip.b64). Cannot build the extension download.");

let b64 = "";
for (const f of parts) {
  b64 += fs.readFileSync(path.join(srcDir, f), "utf8");
}
b64 = b64.replace(/\s+/g, "");
if (!b64) fail("The base64 source is empty.");

let buf;
try {
  buf = Buffer.from(b64, "base64");
} catch (e) {
  fail(`Base64 decode failed: ${e instanceof Error ? e.message : e}`);
}
if (!buf.length) fail("Decoded zip is empty. The base64 in extension-dist/ is corrupt or incomplete.");
if (buf[0] !== 0x50 || buf[1] !== 0x4b) fail("Decoded file is not a zip (missing PK header). The base64 in extension-dist/ is corrupt.");

fs.mkdirSync(path.dirname(dest), { recursive: true });
try {
  fs.writeFileSync(dest, buf);
} catch (e) {
  fail(`Could not write ${dest}: ${e instanceof Error ? e.message : e}`);
}

const unzip = spawnSync("unzip", ["-p", dest, "extension/manifest.json"], { encoding: "utf8" });
if (unzip.status !== 0) {
  fail(`Could not read extension/manifest.json from the decoded zip: ${(unzip.stderr || unzip.stdout || "unzip failed").trim()}`);
}
const m = unzip.stdout.match(/"version"\s*:\s*"([^"]+)"/);
if (!m) fail("The decoded zip has no version in extension/manifest.json.");
if (m[1] !== EXPECTED_VERSION) {
  fail(`Expected extension v${EXPECTED_VERSION}, got v${m[1]}. Refusing to ship the wrong build.`);
}
console.log(`decode-extension-zip: wrote ${dest} (v${m[1]}, ${buf.length} bytes)`);

// Toolbar/store icons for extension/. GitHub's file tools can't push binary PNGs either, so they are checked in as base64
// (extension/icons/iconNN.png.b64, with icon.svg as the source) and written back to extension/icons/iconNN.png here,
// so the manifest's icon paths resolve in a plain checkout. Never touches the zip above.
const iconsDir = path.join(root, "extension", "icons");
for (const size of [16, 48, 128]) {
  const src = path.join(iconsDir, `icon${size}.png.b64`);
  if (!fs.existsSync(src)) fail(`Missing ${src}. The extension manifest points at icons/icon${size}.png.`);
  const png = Buffer.from(fs.readFileSync(src, "utf8").replace(/\s+/g, ""), "base64");
  if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) fail(`${src} does not decode to a PNG.`);
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), png);
}
console.log("decode-extension-zip: wrote extension/icons/icon16.png, icon48.png, icon128.png");
