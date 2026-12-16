import { createPublicClient, http, parseAbi, type Address } from "viem";
import { mainnet } from "viem/chains";
import { HER_ERA, isTeamWallet } from "./config";
import { assertHeldMatchesBalance, ownerScanRanges, tokensOwnedBy, type HeldToken } from "./owners";

export type { HeldToken };

// One public Ethereum endpoint for every read. Listing a wallet's tokens used to scan every
// Transfer since the contract launched, which public endpoints reject (archive cap, or a few
// thousand blocks without a paid key). `ownersInRange` reads current owners with a normal call.
const READ_RPC = process.env.HER_ERA_RPC_URL || "https://ethereum-rpc.publicnode.com";

export const reader = createPublicClient({ chain: mainnet, transport: http(READ_RPC, { timeout: 12_000, retryCount: 1 }) });

const ABI = parseAbi([
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function ownersInRange(uint256 fromId, uint256 toId) view returns (address[] owners)",
]);
const contract = HER_ERA.contract as Address;

let supplyMemo: { at: number; minted: number } | null = null;

/** How many HER ERA exist right now (team reserve included). Null if the chain can't be reached. Memoized for a minute. */
export async function mintedCount(): Promise<number | null> {
  if (supplyMemo && Date.now() - supplyMemo.at < 60_000) return supplyMemo.minted;
  try {
    const n = Number(await reader.readContract({ address: contract, abi: ABI, functionName: "totalSupply" }));
    supplyMemo = { at: Date.now(), minted: n };
    return n;
  } catch {
    return supplyMemo?.minted ?? null;
  }
}

export async function heldBy(address: string): Promise<number> {
  return Number(await reader.readContract({ address: contract, abi: ABI, functionName: "balanceOf", args: [address as Address] }));
}

/**
 * HER ERA currently in this wallet that can unlock Tapped In.
 * Minted or bought, both count. Tokens sitting in a team or mint wallet do not,
 * so leftover IDs 1–200 in the team's reserve wallet never unlock anyone.
 */
const heldMemo = new Map<string, { at: number; tokens: HeldToken[] }>();

export async function claimableHeldBy(address: string): Promise<HeldToken[]> {
  const me = address.toLowerCase();
  if (isTeamWallet(me)) return [];
  // Same wallet asked twice within 30 seconds (double-click, panel plus page): reuse the answer instead of re-reading the chain.
  const hit = heldMemo.get(me);
  if (hit && Date.now() - hit.at < 30_000) return hit.tokens;

  const rules = { maxSupply: HER_ERA.maxSupply, isTeamWallet };
  const scanned = await Promise.all(
    ownerScanRanges(HER_ERA.maxSupply).map(async ([fromId, toId]) => {
      const owners = await reader.readContract({
        address: contract,
        abi: ABI,
        functionName: "ownersInRange",
        args: [BigInt(fromId), BigInt(toId)],
      });
      if (owners.length !== toId - fromId + 1) {
        throw new Error(`HER ERA owner read for ${fromId}-${toId} returned ${owners.length} rows`);
      }
      return { fromId, owners };
    }),
  );
  const tokens = tokensOwnedBy(me, scanned, rules);
  // balanceOf is a second view of the same fact. If they disagree the scan is incomplete, so fail
  // the check instead of saving a short count. Nothing is memoized unless they agree.
  assertHeldMatchesBalance(await heldBy(me), tokens.length);

  heldMemo.set(me, { at: Date.now(), tokens });
  if (heldMemo.size > 200) heldMemo.delete(heldMemo.keys().next().value as string);
  return tokens;
}

/** Checks a wallet signature. Works for normal wallets and smart-contract wallets (ERC-1271). */
export async function signatureValid(address: string, message: string, signature: string) {
  try {
    return await reader.verifyMessage({ address: address as Address, message, signature: signature as `0x${string}` });
  } catch {
    return false;
  }
}
