// Run: node --test test/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { HER_ERA, TEAM_WALLETS, isTeamWallet } from "../lib/herera/config.ts";
import {
  HOLDER_CHECK_STALE_AT,
  LINKED_CHAIN_UNREAD,
  assertHeldMatchesBalance,
  holderCheckIsFresh,
  ownerScanRanges,
  tokensOwnedBy,
} from "../lib/herera/owners.ts";

const wallet = "0x4284d374fc03e3bf5bdff7ff9231dd4f93d914f7";
const heldIds = [2, 22, 48, 53, 58, 77, 97, 108, 134, 148, 159, 174, 188, 192];
const rules = { maxSupply: HER_ERA.maxSupply, isTeamWallet };

test("owner ranges cover every HER ERA id from 1 through 2626 once", () => {
  const seen = new Set();
  for (const [from, to] of ownerScanRanges(HER_ERA.maxSupply)) {
    assert.ok(from <= to);
    assert.ok(to - from + 1 <= 1000);
    for (let id = from; id <= to; id++) {
      assert.equal(seen.has(id), false);
      seen.add(id);
    }
  }
  assert.equal(seen.size, 2626);
  assert.equal(seen.has(1), true);
  assert.equal(seen.has(2626), true);
});

test("the linked wallet's 14 team-reserve tokens count once they leave the team wallet", () => {
  const owners = Array.from({ length: 200 }, () => TEAM_WALLETS[0]);
  for (const id of heldIds) owners[id - 1] = wallet;
  const got = tokensOwnedBy(wallet, [{ fromId: 1, owners }], rules);
  assert.deepEqual(got.map((t) => t.tokenId), heldIds);
  assert.equal(got.length, 14);
  assert.ok(got.every((t) => t.address === wallet));
});

test("a token still in a team wallet unlocks nothing, and a team wallet cannot be the holder", () => {
  const owners = [TEAM_WALLETS[0], wallet, TEAM_WALLETS[1]];
  assert.deepEqual(tokensOwnedBy(wallet, [{ fromId: 1, owners }], rules).map((t) => t.tokenId), [2]);
  assert.deepEqual(tokensOwnedBy(TEAM_WALLETS[0], [{ fromId: 1, owners }], rules), []);
  assert.deepEqual(tokensOwnedBy(TEAM_WALLETS[1], [{ fromId: 1, owners }], rules), []);
});

test("a public-pool token the wallet holds counts, the same as a buy", () => {
  // Free MetaMuse claims are public-pool mints. The contract has no per-token flag for them.
  const got = tokensOwnedBy(wallet, [{ fromId: 500, owners: [wallet] }], rules);
  assert.deepEqual(got, [{ tokenId: 500, address: wallet }]);
});

test("unminted ids and someone else's tokens do not count", () => {
  const zero = "0x0000000000000000000000000000000000000000";
  const other = "0x1111111111111111111111111111111111111111";
  const got = tokensOwnedBy(wallet, [{ fromId: 1, owners: [zero, other, wallet.toUpperCase()] }], rules);
  assert.deepEqual(got.map((t) => t.tokenId), [3]);
  assert.deepEqual(tokensOwnedBy(zero, [{ fromId: 1, owners: [zero] }], rules), []);
});

test("ids outside 1..2626 are ignored", () => {
  assert.deepEqual(tokensOwnedBy(wallet, [{ fromId: 0, owners: [wallet] }], rules), []);
  assert.deepEqual(tokensOwnedBy(wallet, [{ fromId: 2627, owners: [wallet] }], rules), []);
});

test("a balance that disagrees with the owner read fails the check", () => {
  assert.throws(() => assertHeldMatchesBalance(14, 13), /balance 14 did not match 13/);
  assert.doesNotThrow(() => assertHeldMatchesBalance(14, 14));
});

test("a failed holder check is old enough that the next visit tries again", () => {
  const now = Date.parse("2026-12-16T14:42:00Z");
  assert.equal(holderCheckIsFresh(HOLDER_CHECK_STALE_AT, now, 10 * 60_000), false);
  assert.equal(holderCheckIsFresh(new Date(now - 60_000).toISOString(), now, 10 * 60_000), true);
  assert.equal(holderCheckIsFresh(new Date(now - 10 * 60_000).toISOString(), now, 10 * 60_000), false);
  assert.equal(holderCheckIsFresh(null, now, 10 * 60_000), false);
  assert.equal(holderCheckIsFresh(undefined, now, 60_000), false);
});

test("a failed link does not promise the chain read will update shortly", () => {
  assert.equal(/shortly/i.test(LINKED_CHAIN_UNREAD), false);
  assert.match(LINKED_CHAIN_UNREAD, /couldn't read the chain/i);
});
