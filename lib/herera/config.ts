// HER ERA (by LN for National Web3 Women's Day) and what it unlocks in Tapped In. Safe to import from client or server.

export const HER_ERA = {
  name: "HER ERA",
  chainId: 1, // Ethereum mainnet
  contract: "0xcf7d63a79D64531719c41d9CF3C18146EcDc4938",
  /** Block the collection contract went live in; inventory lookups start here. */
  deployBlock: BigInt(26120727),
  maxSupply: 2626,
  /** IDs 1–200 were minted to the team up front. Ones still in a team wallet don't count. */
  teamReserved: 200,
  mintUrl: "https://mint.nationalweb3womensday.com/",
  openseaUrl: "https://opensea.io/assets/ethereum/0xcf7d63a79D64531719c41d9CF3C18146EcDc4938",
  etherscanUrl: "https://etherscan.io/address/0xcf7d63a79D64531719c41d9CF3C18146EcDc4938",
  /** Mint price per piece by phase, in dollars (charged in ETH at mint time), before the mint site's fee. */
  phasePrices: [5, 6, 7],
} as const;

/**
 * Wallets that hold the team's own HER ERA. Any token currently sitting in one of these
 * (including leftover IDs 1–200) is not claimable and does not unlock Tapped In.
 * 0x0263… received the 200 reserved IDs at mint; 0x8c85… is the collection owner.
 */
export const TEAM_WALLETS = [
  "0x026369c3895240b895fd43a6f48cad8b184f84b8",
  "0x8c853ca0163df0772a6c7c31eb37a85c9ba18de6",
] as const;

export function isTeamWallet(address: string) {
  return (TEAM_WALLETS as readonly string[]).includes(address.toLowerCase());
}

/** A HER ERA portrait, straight from the collection's permanent Arweave storage. */
export const herEraArt = (id: number) =>
  `https://4p4xhx6roufztmn6kiiinmg7qjaaugt3rpznk7vm7jp4f2z6adxa.arweave.net/4_lz39F1C5mxvlIQhrDfgkAKGnuL8tV-rPpfwus-AO4/images/${id}.webp`;

export const NW3WD = {
  name: "National Web3 Women's Day",
  site: "https://nationalweb3womensday.com/",
  x: "https://x.com/Web3WomensDay",
  handle: "@Web3WomensDay",
} as const;

/** How many HER ERA you need to hold, minted or bought, for the whole Tapped In plan free. */
export const HOLD_TO_UNLOCK = 1;

/** One HER ERA unlocks the whole plan. Stored as "pro", the internal name of the one paid plan. */
export function planForHeld(n: number): "pro" | null {
  return n >= HOLD_TO_UNLOCK ? "pro" : null;
}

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
