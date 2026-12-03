// HER ERA (by LN for National Web3 Women's Day) and what it unlocks in Tapped In. Safe to import from client or server.

export const HER_ERA = {
  name: "HER ERA",
  chainId: 1, // Ethereum mainnet
  contract: "0xcf7d63a79D64531719c41d9CF3C18146EcDc4938",
  /** Block the collection contract went live in; mint lookups start here. */
  deployBlock: BigInt(26120727),
  maxSupply: 2626,
  /** IDs 1–200 were minted to the team up front. */
  teamReserved: 200,
  mintUrl: "https://mint.nationalweb3womensday.com/",
  openseaUrl: "https://opensea.io/assets/ethereum/0xcf7d63a79D64531719c41d9CF3C18146EcDc4938",
  etherscanUrl: "https://etherscan.io/address/0xcf7d63a79D64531719c41d9CF3C18146EcDc4938",
  /** Mint price per piece by phase, in dollars (charged in ETH at mint time), before the mint site's fee. */
  phasePrices: [5, 6, 7],
} as const;

/** A HER ERA portrait, straight from the collection's permanent Arweave storage. */
export const herEraArt = (id: number) =>
  `https://4p4xhx6roufztmn6kiiinmg7qjaaugt3rpznk7vm7jp4f2z6adxa.arweave.net/4_lz39F1C5mxvlIQhrDfgkAKGnuL8tV-rPpfwus-AO4/images/${id}.webp`;

export const NW3WD = {
  name: "National Web3 Women's Day",
  site: "https://nationalweb3womensday.com/",
  x: "https://x.com/Web3WomensDay",
  handle: "@Web3WomensDay",
} as const;

/**
 * Minting unlocks a stretch of free access. Each paid mint from your own wallet counts once, ever.
 * A HER ERA costs about $6.25–$8.35 to mint all in ($5–7 + the mint site's $1 + 5% fee).
 */
export const MINT_ACCESS = {
  host: { mints: 1, days: 60 },
  pro: { mints: 3, days: 90 },
} as const;

/** Holding any HER ERA (minted or bought) gets Host at this monthly price for as long as you hold. */
export const HOLDER_HOST_PRICE = 5;

/** How long a signed wallet-link message stays valid. */
export const LINK_MESSAGE_TTL_MS = 15 * 60_000;

/** The exact text a host signs to prove they control a wallet. Free, no transaction, no gas. */
export function linkMessage(userId: string, address: string, issuedAt: string) {
  return [
    "Tapped In: link this wallet to my account.",
    "",
    "This proves I own the wallet so my HER ERA can unlock Tapped In. It costs nothing and sends no transaction.",
    "",
    `Wallet: ${address.toLowerCase()}`,
    `Account: ${userId}`,
    `Issued: ${issuedAt}`,
  ].join("\n");
}
