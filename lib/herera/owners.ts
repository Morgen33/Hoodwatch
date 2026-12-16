// Pure rules for "which HER ERA in this wallet unlock Tapped In". No imports, so it is unit-tested directly.
// Chain reads live in chain.ts. The numbers and the team-wallet check are passed in from config.ts.

export type HeldToken = { tokenId: number; address: string };

export type HoldRules = {
  maxSupply: number;
  isTeamWallet: (address: string) => boolean;
};

/**
 * How many token ids one `ownersInRange` call covers. A full 1–2626 read is about 7M gas,
 * which some public Ethereum endpoints refuse, so the scan is split into calls this size
 * (about 2.6M gas each). Current state only: no archive node and no paid key.
 */
export const OWNER_RANGE_CHUNK = 1000;

/** `last_checked_at` written when a holder read fails, so the next visit tries again. */
export const HOLDER_CHECK_STALE_AT = "1970-01-01T00:00:00.000Z";

/** Wallet row saved, but this read did not succeed. Do not promise it will fix itself. */
export const LINKED_CHAIN_UNREAD = "Linked, but couldn't read the chain just now. Check again in a minute.";

const ZERO = "0x0000000000000000000000000000000000000000";

/** Inclusive ranges covering token ids 1..maxSupply, in order, without gaps or overlap. */
export function ownerScanRanges(maxSupply: number, chunk = OWNER_RANGE_CHUNK): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (let from = 1; from <= maxSupply; from += chunk) {
    ranges.push([from, Math.min(maxSupply, from + chunk - 1)]);
  }
  return ranges;
}

/**
 * Token ids in these owner lists that unlock Tapped In for `address`.
 * Minted or bought, both count, including a free MetaMuse claim: the contract does not
 * record which token was free. A token still sitting in a team wallet does not, so leftover
 * team-reserve ids never unlock anyone. A team piece that has left that wallet does.
 * The zero address (unminted) never does.
 */
export function tokensOwnedBy(
  address: string,
  ranges: readonly { fromId: number; owners: readonly string[] }[],
  rules: HoldRules,
): HeldToken[] {
  const me = address.toLowerCase();
  if (me === ZERO || rules.isTeamWallet(me)) return [];
  const ids = new Set<number>();
  for (const range of ranges) {
    range.owners.forEach((owner, i) => {
      if (owner.toLowerCase() !== me) return;
      const tokenId = range.fromId + i;
      if (tokenId >= 1 && tokenId <= rules.maxSupply) ids.add(tokenId);
    });
  }
  return [...ids].sort((a, b) => a - b).map((tokenId) => ({ tokenId, address: me }));
}

/** A holder read is only finished when the wallet's balance and the owner scan agree. */
export function assertHeldMatchesBalance(balance: number, held: number) {
  if (balance !== held) {
    throw new Error(`HER ERA balance ${balance} did not match ${held} tokens owned`);
  }
}

/** True when this wallet was checked successfully within maxAgeMs. A failed check is never fresh. */
export function holderCheckIsFresh(lastCheckedAt: string | null | undefined, now: number, maxAgeMs: number) {
  return !!lastCheckedAt && now - +new Date(lastCheckedAt) < maxAgeMs;
}
