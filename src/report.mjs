// One token end to end: pick its deepest pool on CoinGecko, read the latest trades and the 24 h
// counters, then look up the biggest traders' wallets on Solana.
import { crowd, day, walletFlags, story } from './headcount.mjs';
import { walletProfile, isBusyFunder } from './solana.mjs';

const SOL = 'So11111111111111111111111111111111111111112';
const STABLES = new Set(['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

export async function analyzeToken({ mint, cg, wallets = 8, onProgress = () => {} }) {
  onProgress('Finding the token and its pools on CoinGecko');
  const [token, pools] = await Promise.all([cg.token(mint), cg.tokenPools(mint)]);
  if (!token || !pools.length) {
    const e = new Error('CoinGecko has no Solana pools for this token.');
    e.status = 404;
    throw e;
  }
  const pool = pools[0];
  onProgress('Reading the latest trades');
  const trades = await cg.trades(pool.address);
  if (trades.length < 10) {
    const e = new Error('Too few trades in the last 24 hours to count anyone.');
    e.status = 422;
    throw e;
  }
  const c = crowd(trades);
  const d = day(pool);
  let w = null;
  if (wallets > 0) {
    onProgress('Looking up the biggest wallets on Solana');
    const profiles = [];
    for (const t of c.top.slice(0, wallets)) {
      try {
        profiles.push(await walletProfile(t.wallet));
      } catch (err) {
        profiles.push({ wallet: t.wallet, error: err.message, sigs: null, full: false, firstSeen: null, funder: null });
      }
    }
    const counts = new Map();
    for (const p of profiles) if (p.funder) counts.set(p.funder, (counts.get(p.funder) || 0) + 1);
    const busyFunders = new Set();
    for (const [f, n] of counts) if (n >= 2 && (await isBusyFunder(f).catch(() => false))) busyFunders.add(f);
    w = walletFlags(profiles, { busyFunders });
  }
  // Light timeline for the chart: one point per trade.
  const series = trades.filter((x) => !x.anomalous && x.usd > 0).map((x) => [x.t, x.wallet, x.kind === 'sell' ? -x.usd : x.usd]);
  return {
    mint,
    token,
    pool: { address: pool.address, name: pool.name, dex: pool.dex, reserveUsd: pool.reserveUsd, priceUsd: pool.priceUsd, createdAt: pool.createdAt, quote: STABLES.has(pool.quoteMint) ? 'stable' : pool.quoteMint === SOL ? 'SOL' : 'other' },
    crowd: c,
    day: d,
    wallets: w,
    story: story({ symbol: token.symbol, c, d, w }),
    series,
    generatedAt: new Date().toISOString(),
    source: { coingecko: cg.plan, coingeckoCalls: cg.calls.count },
  };
}
