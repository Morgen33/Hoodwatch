import { createPublicClient, http, parseAbi, parseAbiItem, zeroAddress, type Address } from "viem";
import { mainnet } from "viem/chains";
import { HER_ERA } from "./config";

// Reads go to a public Ethereum RPC. Mint history needs eth_getLogs over the whole collection, which most free
// endpoints cap at a few thousand blocks, so that uses a separate URL that allows it. Both can be overridden.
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

export type PaidMint = { tokenId: number; tx: string };

/**
 * HER ERA this wallet minted itself, paid for, and still holds.
 * "Minted itself" = a mint Transfer to the wallet in a transaction the wallet sent to the collection contract.
 * "Paid for" = the transaction carried ETH, so free claims don't count. Team reserve IDs never count.
 */
export async function paidMintsHeldBy(address: string): Promise<PaidMint[]> {
  const me = address.toLowerCase();
  const logs = await logsClient.getLogs({
    address: contract,
    event: TRANSFER,
    args: { from: zeroAddress, to: address as Address },
    fromBlock: HER_ERA.deployBlock,
    toBlock: "latest",
  });
  const byTx = new Map<string, number[]>();
  for (const l of logs) {
    const id = Number(l.args.tokenId);
    if (!l.transactionHash || id <= HER_ERA.teamReserved) continue;
    byTx.set(l.transactionHash, [...(byTx.get(l.transactionHash) ?? []), id]);
  }
  const out: PaidMint[] = [];
  for (const [hash, ids] of byTx) {
    const tx = await reader.getTransaction({ hash: hash as `0x${string}` }).catch(() => null);
    if (!tx || tx.from.toLowerCase() !== me || tx.to?.toLowerCase() !== contract.toLowerCase() || tx.value <= BigInt(0)) continue;
    for (const id of ids) out.push({ tokenId: id, tx: hash });
  }
  // Still in this wallet: a minted piece that's been sold or moved no longer counts.
  const owners = await Promise.all(
    out.map((m) => reader.readContract({ address: contract, abi: ABI, functionName: "ownerOf", args: [BigInt(m.tokenId)] }).catch(() => null)),
  );
  return out.filter((_, i) => owners[i]?.toLowerCase() === me).sort((a, b) => a.tokenId - b.tokenId);
}

/** Checks a wallet signature. Works for normal wallets and smart-contract wallets (ERC-1271). */
export async function signatureValid(address: string, message: string, signature: string) {
  try {
    return await reader.verifyMessage({ address: address as Address, message, signature: signature as `0x${string}` });
  } catch {
    return false;
  }
}
