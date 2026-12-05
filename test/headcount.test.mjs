import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowd, effectiveCount, sizeKey, verdict, walletFlags, story, day } from '../src/headcount.mjs';

const tr = (wallet, usd, kind = 'buy', t = 0, anomalous = false) => ({ wallet, usd, kind, t, anomalous });

test('effective headcount is the inverse Herfindahl index of volume shares', () => {
  assert.equal(effectiveCount([10, 10, 10, 10]), 4);
  assert.ok(Math.abs(effectiveCount([90, ...Array(99).fill(10 / 99)]) - 1 / (0.81 + 99 * (0.1 / 99) ** 2)) < 1e-9);
  assert.equal(effectiveCount([]), 0);
});

test('sizeKey groups near-identical order sizes', () => {
  assert.equal(sizeKey(19.8), sizeKey(19.83));
  assert.notEqual(sizeKey(19.8), sizeKey(25));
  assert.equal(sizeKey(0), '0');
});

test('crowd: shares, round trips, busy wallets and metronomes', () => {
  const trades = [
    tr('A', 50, 'buy', 0), tr('A', 50, 'sell', 60), // round trip, 100 of volume
    tr('B', 10, 'buy', 10), tr('B', 10, 'buy', 20), tr('B', 10, 'buy', 30), // metronome: same size x3
    tr('C', 70, 'buy', 40),
    tr('D', 999, 'buy', 50, true), // anomalous: ignored
  ];
  const c = crowd(trades);
  assert.equal(c.trades, 6);
  assert.equal(c.anomalous, 1);
  assert.equal(c.wallets, 3);
  assert.equal(c.totalUsd, 200);
  assert.equal(c.windowSec, 60);
  assert.equal(c.top1SharePct, 50);
  assert.equal(c.roundTripWallets, 1);
  assert.equal(c.roundTripSharePct, 50);
  assert.equal(c.metronomeWallets, 1);
  assert.equal(c.metronomeSharePct, 15);
  assert.equal(c.plainSharePct, 35);
  assert.ok(Math.abs(c.effective - 1 / (0.25 + 0.0225 + 0.1225)) < 1e-9);
  assert.equal(c.top[0].wallet, 'A');
  assert.equal(c.top[0].roundTrip, true);
});

test('verdict thresholds', () => {
  assert.equal(verdict(2).id, 'handful');
  assert.equal(verdict(10).id, 'club');
  assert.equal(verdict(20).id, 'room');
  assert.equal(verdict(80).id, 'crowd');
});

test('walletFlags: young wallets and shared funders', () => {
  const now = 1_000_000;
  const w = walletFlags([
    { wallet: 'A', sigs: 10, full: false, firstSeen: now - 3600, funder: 'F' },
    { wallet: 'B', sigs: 1000, full: true, firstSeen: now - 3600, funder: 'F' },
    { wallet: 'C', sigs: 50, full: false, firstSeen: now - 30 * 86400, funder: 'G' },
  ], { now });
  assert.equal(w.young, 1); // B hit the page limit, so its age is unknown, not young
  assert.equal(w.clusters.length, 1);
  assert.deepEqual(w.clusters[0].wallets, ['A', 'B']);
  assert.equal(w.clusteredWallets, 2);
});

test('story writes the key numbers', () => {
  const c = crowd([tr('A', 900, 'buy', 0), tr('A', 900, 'sell', 600), tr('B', 100, 'buy', 300)]);
  const d = day({ volume24hUsd: 2e6, txns24h: 10_000, traders24h: 1000 });
  const s = story({ symbol: 'XYZ', c, d, w: walletFlags([{ wallet: 'A', sigs: 3, full: false, firstSeen: Math.floor(Date.now() / 1000) - 60, funder: null }]) });
  assert.match(s, /XYZ's last 3 trades \(\$1\.9k over 10 minutes\) came from 2 wallets/);
  assert.match(s, /1 of the top 1 wallets are less than a week old/);
  assert.match(s, /\$2\.0k and 10\.0 trades per trader/);
});

test('walletFlags: a busy shared funder is not a cluster', () => {
  const now = 1_000_000;
  const w = walletFlags([
    { wallet: 'A', sigs: 10, full: false, firstSeen: now - 3600, funder: 'X' },
    { wallet: 'B', sigs: 10, full: false, firstSeen: now - 3600, funder: 'X' },
  ], { now, busyFunders: new Set(['X']) });
  assert.equal(w.clusters.length, 0);
  assert.equal(w.clusteredWallets, 0);
  assert.equal(w.viaBusyWallets, 2);
  assert.match(story({ symbol: 'Q', c: crowd([tr('A', 5, 'buy', 0), tr('B', 5, 'buy', 60)]), d: null, w }), /2 got their first SOL from the same busy address/);
});
