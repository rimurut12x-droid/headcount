// Headcount engine: how many people are really behind a token's trading. Pure functions only.
//
// Input trades: { t (unix s), wallet, kind: 'buy'|'sell', usd, anomalous }.
// The key number is the effective headcount: 1 / Σ sᵢ², where sᵢ is each wallet's share of the
// volume (the inverse Herfindahl index). 100 wallets trading equal amounts count as 100 people;
// one wallet doing 90% of the volume and 99 tiny ones count as about 1.2.

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const pct = (x) => x * 100;

/** Round to two significant digits, so $19.80 and $19.83 look like the same order size. */
export function sizeKey(usd) {
  if (!(usd > 0)) return '0';
  const p = Math.floor(Math.log10(usd)) - 1;
  return (Math.round(usd / 10 ** p) * 10 ** p).toPrecision(2);
}

export function effectiveCount(volumes) {
  const total = sum(volumes);
  if (!(total > 0)) return 0;
  return 1 / sum(volumes.map((v) => (v / total) ** 2));
}

export function verdict(effective) {
  if (effective < 5) return { id: 'handful', label: 'A handful', text: 'A few wallets are most of the trading.' };
  if (effective < 15) return { id: 'club', label: 'A small club', text: 'A small group carries the volume.' };
  if (effective < 40) return { id: 'room', label: 'A room', text: 'Dozens of wallets share the volume.' };
  return { id: 'crowd', label: 'A crowd', text: 'Volume is spread over many wallets.' };
}

/** Everything we can say from one window of trades. */
export function crowd(tradesIn, { busyTrades = 5, metronomeRepeats = 3 } = {}) {
  const all = tradesIn.filter((x) => x && x.wallet && Number.isFinite(x.usd) && x.usd >= 0);
  const anomalous = all.filter((x) => x.anomalous).length;
  const trades = all.filter((x) => !x.anomalous && x.usd > 0);
  const by = new Map();
  for (const x of trades) {
    let w = by.get(x.wallet);
    if (!w) by.set(x.wallet, (w = { wallet: x.wallet, usd: 0, n: 0, buys: 0, sells: 0, buyUsd: 0, sellUsd: 0, first: x.t, last: x.t, sizes: new Map() }));
    w.usd += x.usd;
    w.n++;
    if (x.kind === 'sell') (w.sells++, (w.sellUsd += x.usd));
    else (w.buys++, (w.buyUsd += x.usd));
    w.first = Math.min(w.first, x.t);
    w.last = Math.max(w.last, x.t);
    const k = sizeKey(x.usd);
    w.sizes.set(k, (w.sizes.get(k) || 0) + 1);
  }
  const wallets = [...by.values()].sort((a, b) => b.usd - a.usd);
  const totalUsd = sum(wallets.map((w) => w.usd));
  const share = (ws) => (totalUsd > 0 ? pct(sum(ws.map((w) => w.usd)) / totalUsd) : 0);
  const ts = trades.map((x) => x.t);
  const roundTrip = wallets.filter((w) => w.buys > 0 && w.sells > 0);
  const busy = wallets.filter((w) => w.n >= busyTrades);
  // A "metronome" repeats the same order size again and again: the signature of a bot.
  const metronome = wallets.filter((w) => Math.max(0, ...w.sizes.values()) >= metronomeRepeats);
  const flagged = new Set([...roundTrip, ...busy, ...metronome].map((w) => w.wallet));
  const effective = effectiveCount(wallets.map((w) => w.usd));
  return {
    trades: trades.length,
    anomalous,
    wallets: wallets.length,
    windowSec: ts.length ? Math.max(...ts) - Math.min(...ts) : 0,
    from: ts.length ? Math.min(...ts) : null,
    to: ts.length ? Math.max(...ts) : null,
    totalUsd,
    effective,
    verdict: verdict(effective),
    top1SharePct: share(wallets.slice(0, 1)),
    top5SharePct: share(wallets.slice(0, 5)),
    roundTripWallets: roundTrip.length,
    roundTripSharePct: share(roundTrip),
    busyWallets: busy.length,
    busySharePct: share(busy),
    metronomeWallets: metronome.length,
    metronomeSharePct: share(metronome),
    // Volume from wallets that did none of the above: one-way, few trades, varied sizes.
    plainSharePct: 100 - share(wallets.filter((w) => flagged.has(w.wallet))),
    buyUsd: sum(wallets.map((w) => w.buyUsd)),
    sellUsd: sum(wallets.map((w) => w.sellUsd)),
    top: wallets.slice(0, 10).map((w) => ({
      wallet: w.wallet,
      usd: w.usd,
      sharePct: totalUsd > 0 ? pct(w.usd / totalUsd) : 0,
      trades: w.n,
      buys: w.buys,
      sells: w.sells,
      roundTrip: w.buys > 0 && w.sells > 0,
      repeatedSize: Math.max(0, ...w.sizes.values()),
    })),
  };
}

/** 24-hour pool counters from CoinGecko: volume per trader and trades per trader. */
export function day(pool) {
  const traders = pool.traders24h;
  return {
    volumeUsd: pool.volume24hUsd,
    trades: pool.txns24h,
    traders,
    usdPerTrader: traders ? pool.volume24hUsd / traders : null,
    tradesPerTrader: traders ? pool.txns24h / traders : null,
  };
}

/**
 * Wallet profiles from Solana for the biggest traders.
 * profile: { wallet, sigs, full (hit the page limit, so older than we can see), firstSeen (unix s|null), funder (address|null) }
 */
export function walletFlags(profiles, { now = Math.floor(Date.now() / 1000), youngSec = 7 * 86400, busyFunders = new Set() } = {}) {
  const funders = new Map();
  for (const p of profiles) if (p.funder) funders.set(p.funder, [...(funders.get(p.funder) || []), p.wallet]);
  // A funder that sends a thousand transactions a day is an exchange or a service, not a puppet master.
  const shared = [...funders.entries()].filter(([, ws]) => ws.length >= 2).map(([funder, ws]) => ({ funder, wallets: ws, busy: busyFunders.has(funder) }));
  const clusters = shared.filter((c) => !c.busy);
  const viaBusy = shared.filter((c) => c.busy);
  const inCluster = new Set(clusters.flatMap((c) => c.wallets));
  const out = profiles.map((p) => {
    const ageSec = !p.full && p.firstSeen ? now - p.firstSeen : null;
    return { ...p, ageSec, young: ageSec != null && ageSec < youngSec, clustered: inCluster.has(p.wallet) };
  });
  return {
    profiles: out,
    checked: out.length,
    young: out.filter((p) => p.young).length,
    clusters,
    clusteredWallets: inCluster.size,
    viaBusy,
    viaBusyWallets: viaBusy.reduce((a, c) => a + c.wallets.length, 0),
  };
}

/** One plain-English paragraph a writer can paste. */
export function story({ symbol, c, d, w }) {
  const f0 = (x) => Math.round(x).toLocaleString('en-US');
  const usd = (x) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${x.toFixed(0)}`);
  const mins = Math.max(1, Math.round(c.windowSec / 60));
  const s = [];
  s.push(`${symbol}'s last ${f0(c.trades)} trades (${usd(c.totalUsd)} over ${mins} minutes) came from ${f0(c.wallets)} wallets, but the effective headcount is ${c.effective.toFixed(1)}: ${c.verdict.label.toLowerCase()}.`);
  s.push(`The top 5 wallets did ${c.top5SharePct.toFixed(0)}% of the volume${c.top1SharePct >= 20 ? `, the biggest alone ${c.top1SharePct.toFixed(0)}%` : ''}.`);
  if (c.roundTripSharePct >= 10) s.push(`${c.roundTripSharePct.toFixed(0)}% came from wallets that bought and sold in the same window.`);
  if (w && w.checked) {
    const bits = [];
    if (w.young) bits.push(`${w.young} of the top ${w.checked} wallets are less than a week old`);
    if (w.clusters.length) bits.push(`${w.clusteredWallets} were funded by the same ${w.clusters.length === 1 ? 'address' : `${w.clusters.length} addresses`}`);
    else if (w.viaBusyWallets) bits.push(`${w.viaBusyWallets} got their first SOL from the same busy address (an exchange or a service, so not a red flag on its own)`);
    if (bits.length) s.push(`On Solana, ${bits.join(', and ')}.`);
  }
  if (d?.traders) s.push(`Over 24 hours CoinGecko counts ${f0(d.traders)} traders for ${usd(d.volumeUsd)} of volume: ${usd(d.usdPerTrader)} and ${d.tradesPerTrader.toFixed(1)} trades per trader.`);
  return s.join(' ');
}
