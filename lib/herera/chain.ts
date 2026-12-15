import { createPublicClient, http, parseAbi, parseAbiItem, type Address } from "viem";
import { mainnet } from "viem/chains";
import { HER_ERA, isTeamWallet } from "./config";

// Reads go to a public Ethereum RPC. Listing a wallet's tokens needs eth_getLogs over the whole collection,
// which most free endpoints cap at a few thousand blocks, so that uses a separate URL that allows it. Both can be overridden.
const READ_RPC = process.env.HER_ERA_RPC_URL || "https://ethereum-rpc.publicnode.com";
const LOGS_RPC = process.env.HER_ERA_LOGS_RPC_URL || process.env.HER_ERA_RPC_URL || "https://mainnet.gateway.tenderly.co";

export const reader = createPublicClient({ chain: mainnet, transport: http(READ_RPC, { timeout: 12_000, retryCount: 1 }) });
const logsClient = createPublicClient({ chain: mainnet, transport: http(LOGS_RPC, { timeout: 20_000, retryCount: 1 }) });

const ABI = parseAbi([
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
]);
const TRANSFER = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)");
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

export type HeldToken = { tokenId: number; address: string };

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
  const logs = await logsClient.getLogs({
    address: contract,
    event: TRANSFER,
    args: { to: address as Address },
    fromBlock: HER_ERA.deployBlock,
    toBlock: "latest",
  });
  const ids = [...new Set(logs.map((l) => Number(l.args.tokenId)).filter((id) => id >= 1 && id <= HER_ERA.maxSupply))];
  const owners = await Promise.all(
    ids.map((id) => reader.readContract({ address: contract, abi: ABI, functionName: "ownerOf", args: [BigInt(id)] }).catch(() => null)),
  );
  const tokens = ids
    .filter((_, i) => {
      const owner = owners[i]?.toLowerCase();
      return owner === me && !isTeamWallet(owner);
    })
    .sort((a, b) => a - b)
    .map((tokenId) => ({ tokenId, address: me }));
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
