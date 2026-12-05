// Headcount league: every token in CoinGecko's trending Solana pools, ranked by how many people
// are really trading it. Writes docs/league.json, docs/REPORT.md and docs/THREAD.md.
// Usage: node scripts/league.mjs [count=20]
import { writeFileSync } from 'node:fs';
import { loadEnv } from '../src/env.mjs';
import { makeCoingecko } from '../src/coingecko.mjs';
import { analyzeToken } from '../src/report.mjs';

loadEnv();
const count = Number(process.argv[2] || 20);
const cg = makeCoingecko();
const SKIP = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

const mints = [];
for (let page = 1; page <= 3 && mints.length < count; page++) {
  for (const p of await cg.trendingPools(page)) {
    const m = SKIP.has(p.baseMint) ? p.quoteMint : p.baseMint;
    if (m && !SKIP.has(m) && !mints.includes(m)) mints.push(m);
  }
}

const rows = [];
for (const mint of mints.slice(0, count)) {
  try {
    const r = await analyzeToken({ mint, cg });
    const c = r.crowd;
    rows.push({
      mint,
      symbol: r.token.symbol,
      name: r.token.name,
      pool: r.pool.name,
      dex: r.pool.dex,
      liquidityUsd: r.pool.reserveUsd,
      trades: c.trades,
      windowMin: c.windowSec / 60,
      sampleUsd: c.totalUsd,
      wallets: c.wallets,
      effective: c.effective,
      verdict: c.verdict.label,
      top1SharePct: c.top1SharePct,
      top5SharePct: c.top5SharePct,
      roundTripSharePct: c.roundTripSharePct,
      busySharePct: c.busySharePct,
      metronomeSharePct: c.metronomeSharePct,
      plainSharePct: c.plainSharePct,
      checkedWallets: r.wallets?.checked ?? 0,
      youngWallets: r.wallets?.young ?? 0,
      clusteredWallets: r.wallets?.clusteredWallets ?? 0,
      volume24hUsd: r.day.volumeUsd,
      traders24h: r.day.traders,
      usdPerTrader: r.day.usdPerTrader,
      tradesPerTrader: r.day.tradesPerTrader,
      story: r.story,
    });
    console.log(`${r.token.symbol}: ${c.wallets} wallets, headcount ${c.effective.toFixed(1)}, top5 ${c.top5SharePct.toFixed(0)}%, young ${r.wallets?.young}/${r.wallets?.checked}, clustered ${r.wallets?.clusteredWallets}`);
  } catch (e) {
    console.log(`${mint}: skipped (${e.message})`);
  }
}

rows.sort((a, b) => a.effective - b.effective);
const med = (xs) => {
  const s = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const summary = {
  generatedAt: new Date().toISOString(),
  tokens: rows.length,
  medianWallets: med(rows.map((r) => r.wallets)),
  medianEffective: med(rows.map((r) => r.effective)),
  medianTop5SharePct: med(rows.map((r) => r.top5SharePct)),
  medianRoundTripSharePct: med(rows.map((r) => r.roundTripSharePct)),
  medianPlainSharePct: med(rows.map((r) => r.plainSharePct)),
  underTen: rows.filter((r) => r.effective < 10).length,
  withYoungTopWallets: rows.filter((r) => r.youngWallets > 0).length,
  withClusters: rows.filter((r) => r.clusteredWallets > 0).length,
  youngOfChecked: [rows.reduce((a, r) => a + r.youngWallets, 0), rows.reduce((a, r) => a + r.checkedWallets, 0)],
  fewest: rows[0] || null,
  most: rows[rows.length - 1] || null,
  source: { coingecko: cg.plan, coingeckoCalls: cg.calls.count },
};
writeFileSync(new URL('../docs/league.json', import.meta.url), JSON.stringify({ summary, rows }, null, 2));

const f = (x, d = 0) => (x == null ? '–' : Number(x).toFixed(d));
const usd = (x) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${Math.round(x)}`);
const when = summary.generatedAt.slice(0, 16).replace('T', ' ');
const md = [
  `# Headcount report: trending Solana tokens`,
  '',
  `${when} UTC. ${summary.tokens} tokens from CoinGecko's trending Solana pools. For each, the deepest pool's last trades (up to 300), the 24-hour trader count, and the 8 biggest wallets looked up on Solana.`,
  '',
  `- Median wallets in the last trades: **${f(summary.medianWallets)}**. Median effective headcount: **${f(summary.medianEffective, 1)}**.`,
  `- Median share of volume from the top 5 wallets: **${f(summary.medianTop5SharePct)}%**.`,
  `- Median share from wallets that bought and sold in the same window: **${f(summary.medianRoundTripSharePct)}%**.`,
  `- ${summary.underTen} of ${summary.tokens} tokens have an effective headcount under 10.`,
  `- ${summary.youngOfChecked[0]} of the ${summary.youngOfChecked[1]} biggest wallets checked are less than a week old; ${summary.withClusters} tokens have top wallets funded by the same address.`,
  '',
  `| # | Token | Pool | Wallets | Headcount | Verdict | Top 5 | Round trip | Young top wallets | Same funder | 24h traders | $ per trader |`,
  `|---|---|---|---|---|---|---|---|---|---|---|---|`,
  ...rows.map((r, i) => `| ${i + 1} | ${r.symbol} | ${r.pool} (${r.dex}) | ${r.wallets} | ${f(r.effective, 1)} | ${r.verdict} | ${f(r.top5SharePct)}% | ${f(r.roundTripSharePct)}% | ${r.youngWallets}/${r.checkedWallets} | ${r.clusteredWallets} | ${r.traders24h?.toLocaleString('en-US') ?? '–'} | ${r.usdPerTrader ? usd(r.usdPerTrader) : '–'} |`),
  '',
  `## What each one says`,
  '',
  ...rows.map((r) => `- **${r.symbol}**: ${r.story}`),
  '',
  `Data provided by [CoinGecko](https://www.coingecko.com?utm_source=headcount&utm_medium=referral). Wallet age and funding read from Solana. Effective headcount = 1 / sum of squared volume shares.`,
  '',
].join('\n');
writeFileSync(new URL('../docs/REPORT.md', import.meta.url), md);

const fewest = summary.fewest;
const thread = [
  `1/ How many people are really trading today's trending Solana tokens? I counted ${summary.tokens} of them with CoinGecko trade data and Solana wallet history. 🧵`,
  `2/ The median token's last trades came from ${f(summary.medianWallets)} wallets. But weighted by volume, the effective headcount is ${f(summary.medianEffective, 1)}. The top 5 wallets do ${f(summary.medianTop5SharePct)}% of the volume.`,
  fewest ? `3/ Fewest people: $${fewest.symbol}. ${fewest.wallets} wallets, effective headcount ${f(fewest.effective, 1)}. Top 5 wallets: ${f(fewest.top5SharePct)}% of the volume.` : null,
  `4/ ${summary.youngOfChecked[0]} of the ${summary.youngOfChecked[1]} biggest wallets I looked up on Solana are less than a week old.${summary.withClusters ? ` ${summary.withClusters} tokens have top wallets that got their first SOL from the same address.` : ' Where top wallets share a funder today, it is an exchange or a service, not one person.'}`,
  `5/ "Trending" counts trades. Headcount counts people. Check any token yourself: github.com/rimurut12x-droid/headcount (data: @coingecko_api, built for @superteam Long Tail).`,
].filter(Boolean);
writeFileSync(new URL('../docs/THREAD.md', import.meta.url), `# Auto-written X thread (${when} UTC)\n\n${thread.join('\n\n')}\n`);
console.log(JSON.stringify(summary, null, 1));
