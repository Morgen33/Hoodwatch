// Wallet chains an allowlist can collect. One module so the claim form, the dashboard and the CSV export
// all agree. The database repeats the same shape checks (wallet_chain_ok) so nothing odd gets stored.
//
// "ethereum" covers every EVM chain (Base, Arbitrum, Optimism, Polygon, Avalanche, BNB, ApeChain, Abstract,
// Robinhood Chain and so on): they all share one 0x address, so one entry works on all of them.
// "robinhood" is the same 0x check, offered as its own option so a host can lock a list to Robinhood Chain
// (Robinhood's EVM Layer 2, built on Arbitrum).

export const CHAIN_IDS = ["solana", "ethereum", "robinhood", "bitcoin", "sui", "aptos", "ton", "cosmos"] as const;
export type ChainId = (typeof CHAIN_IDS)[number];
export type CampaignChain = ChainId | "any";

type ChainInfo = { label: string; hint: string; placeholder: string };

export const CHAINS: Record<ChainId, ChainInfo> = {
  solana: { label: "Solana", hint: "Solana", placeholder: "Solana address" },
  ethereum: {
    label: "Ethereum & EVM chains",
    hint: "Ethereum, Base, Arbitrum, Optimism, Polygon, Avalanche, BNB, ApeChain, Abstract, Robinhood Chain and other EVM chains",
    placeholder: "0x… (40 characters)",
  },
  robinhood: {
    label: "Robinhood Chain",
    hint: "Robinhood Chain (EVM Layer 2, built on Arbitrum — same 0x address as Ethereum)",
    placeholder: "0x… (40 characters)",
  },
  bitcoin: { label: "Bitcoin", hint: "Bitcoin, including Ordinals (bc1p… taproot)", placeholder: "bc1… or 1… / 3…" },
  sui: { label: "Sui", hint: "Sui", placeholder: "0x… (64 characters)" },
  aptos: { label: "Aptos", hint: "Aptos", placeholder: "0x… (Aptos address)" },
  ton: { label: "TON", hint: "TON", placeholder: "UQ… or EQ…" },
  cosmos: { label: "Cosmos chains", hint: "Cosmos Hub, Osmosis, Sei, Injective-style bech32 addresses (cosmos1…, osmo1…, sei1…)", placeholder: "cosmos1… / osmo1… / sei1…" },
};

export const isChainId = (v: unknown): v is ChainId => typeof v === "string" && (CHAIN_IDS as readonly string[]).includes(v);
export const isCampaignChain = (v: unknown): v is CampaignChain => v === "any" || isChainId(v);

/** Short name for lists and the CSV. Unknown values (old rows) are shown as typed. */
export function chainLabel(c: string | null | undefined): string {
  if (!c) return "";
  if (c === "any") return "Any chain";
  return isChainId(c) ? CHAINS[c].label : c;
}

/** Plain-English "who can claim" line for a campaign. */
export function campaignChainText(c: string): string {
  return c === "any" ? "Any chain" : chainLabel(c);
}

// ---- checksums -------------------------------------------------------------------------------------------

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be,
  0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa,
  0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85,
  0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f,
  0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256(data: Uint8Array): Uint8Array {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const len = data.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 8, Math.floor((len * 8) / 0x100000000));
  dv.setUint32(padded.length - 4, (len * 8) >>> 0);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  h.forEach((v, i) => odv.setUint32(i * 4, v));
  return out;
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** True when a legacy Bitcoin address (1… or 3…) has a valid Base58Check checksum. */
function base58CheckOk(s: string): boolean {
  const bytes: number[] = [];
  for (const ch of s) {
    let carry = B58.indexOf(ch);
    if (carry < 0) return false;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  for (let i = 0; i < s.length && s[i] === "1"; i++) bytes.push(0);
  const raw = Uint8Array.from(bytes.reverse());
  if (raw.length < 5) return false;
  const body = raw.slice(0, -4);
  const check = sha256(sha256(body)).slice(0, 4);
  return check.every((b, i) => b === raw[raw.length - 4 + i]);
}

const BECH = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";

function bech32Polymod(values: number[]): number {
  const G = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) if ((top >>> i) & 1) chk ^= G[i];
  }
  return chk >>> 0;
}

/** Checks a bech32 / bech32m string. Returns the prefix when valid, or null. */
function bech32Prefix(s: string, forceM?: boolean): string | null {
  if (s !== s.toLowerCase()) return null;
  const pos = s.lastIndexOf("1");
  if (pos < 1 || pos + 7 > s.length) return null;
  const hrp = s.slice(0, pos);
  const data: number[] = [];
  for (const ch of s.slice(pos + 1)) {
    const v = BECH.indexOf(ch);
    if (v < 0) return null;
    data.push(v);
  }
  const hrpExp = [...hrp].map((c) => c.charCodeAt(0) >> 5).concat(0, [...hrp].map((c) => c.charCodeAt(0) & 31));
  const pm = bech32Polymod(hrpExp.concat(data));
  const ok = forceM === undefined ? pm === 1 || pm === 0x2bc830a3 : pm === (forceM ? 0x2bc830a3 : 1);
  return ok ? hrp : null;
}

// ---- per-chain checks ------------------------------------------------------------------------------------

const TESTS: Record<ChainId, (a: string) => boolean> = {
  solana: (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a),
  ethereum: (a) => /^0x[0-9a-fA-F]{40}$/.test(a),
  robinhood: (a) => /^0x[0-9a-fA-F]{40}$/.test(a),
  bitcoin: (a) => {
    if (/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(a)) return base58CheckOk(a);
    if (/^bc1[qp][02-9ac-hj-np-z]{38,58}$/.test(a)) return bech32Prefix(a) === "bc";
    return false;
  },
  sui: (a) => /^0x[0-9a-fA-F]{64}$/.test(a),
  aptos: (a) => /^0x[0-9a-fA-F]{32,64}$/.test(a),
  ton: (a) => /^(EQ|UQ|kQ|0Q)[A-Za-z0-9_+/-]{46}$/.test(a) || /^-?[0-9]:[0-9a-fA-F]{64}$/.test(a),
  cosmos: (a) => {
    if (!/^[a-z]{2,12}1[02-9ac-hj-np-z]{38}([02-9ac-hj-np-z]{20})?$/.test(a)) return false;
    const hrp = bech32Prefix(a, false);
    return !!hrp && hrp !== "bc" && hrp !== "tb" && hrp !== "bcrt";
  },
};

export function isValidFor(chain: ChainId, address: string): boolean {
  return TESTS[chain](address.trim());
}

/**
 * Every chain this address could belong to. Usually one. Sui and Aptos share the same 0x + 64 hex shape, so
 * those two come back together and the person has to pick.
 */
export function detectChains(address: string): ChainId[] {
  const a = address.trim();
  if (!a) return [];
  const out: ChainId[] = [];
  // Checksummed formats first: if the checksum passes it is almost certainly that chain.
  for (const c of ["bitcoin", "cosmos"] as const) if (TESTS[c](a)) return [c];
  if (TESTS.ton(a)) return ["ton"];
  if (TESTS.ethereum(a) || TESTS.robinhood(a)) return ["ethereum"];
  if (TESTS.sui(a)) out.push("sui");
  if (TESTS.aptos(a)) out.push("aptos");
  if (out.length) return out;
  // A 1… / 3… string of Bitcoin length that failed its checksum is a mistyped Bitcoin address, not a Solana one.
  if (/^[13]/.test(a) && a.length <= 35) return [];
  if (TESTS.solana(a)) return ["solana"];
  return [];
}

/** Which chains a campaign accepts: every chain for "any", otherwise just the one. */
export const acceptedChains = (campaign: CampaignChain): ChainId[] => (campaign === "any" ? [...CHAIN_IDS] : [campaign]);

/** Plain explanation of why an address was refused, for the claim form. */
export function whyInvalid(address: string, accepted: ChainId[]): string {
  const a = address.trim();
  if (!a) return "Paste your wallet address.";
  if (/\s/.test(a)) return "That address has a space in it. Paste just the address.";
  const found = detectChains(a);
  if (accepted.length === 1) {
    const only = accepted[0];
    if (found.length && !found.includes(only)) {
      return `That address is for ${chainLabel(found[0])}, but this list only takes ${chainLabel(only)}.`;
    }
    return `That's not a valid ${chainLabel(only)} address.`;
  }
  if (found.length && !found.some((c) => accepted.includes(c))) return `That address is for ${chainLabel(found[0])}, which this list doesn't take.`;
  return "We couldn't recognize that address on any supported chain. Check it and try again.";
}
