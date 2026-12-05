// Headcount for one token in the terminal.
// Usage: node scripts/check.mjs <mint> [--json out.json]
import { writeFileSync } from 'node:fs';
import { loadEnv } from '../src/env.mjs';
import { makeCoingecko } from '../src/coingecko.mjs';
import { analyzeToken } from '../src/report.mjs';

loadEnv();
const args = process.argv.slice(2);
const mint = args[0];
if (!mint) {
  console.error('Usage: node scripts/check.mjs <mint> [--json out.json]');
  process.exit(1);
}
const cg = makeCoingecko();
const r = await analyzeToken({ mint, cg, onProgress: (m) => console.error(m) });
const c = r.crowd;
console.log(`\n${r.token.symbol} (${r.token.name}) via ${r.pool.name} on ${r.pool.dex}`);
console.log(`${c.trades} trades, ${c.wallets} wallets, $${c.totalUsd.toFixed(0)} over ${(c.windowSec / 60).toFixed(0)} min`);
console.log(`Effective headcount ${c.effective.toFixed(1)} (${c.verdict.label}); top 1 ${c.top1SharePct.toFixed(0)}%, top 5 ${c.top5SharePct.toFixed(0)}%`);
console.log(`Round trip ${c.roundTripSharePct.toFixed(0)}%, busy ${c.busySharePct.toFixed(0)}%, metronome ${c.metronomeSharePct.toFixed(0)}%, plain ${c.plainSharePct.toFixed(0)}%`);
if (r.wallets) console.log(`Top wallets checked ${r.wallets.checked}: young ${r.wallets.young}, clustered ${r.wallets.clusteredWallets}`);
console.log(`\n${r.story}\n`);
const j = args.indexOf('--json');
if (j >= 0 && args[j + 1]) writeFileSync(args[j + 1], JSON.stringify(r, null, 2));
