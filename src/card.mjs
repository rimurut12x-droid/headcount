// Shareable, embeddable SVG card (1200×630) for one token's headcount. Pure: report in, SVG out.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function cardSvg(r) {
  const c = r.crowd;
  const w = r.wallets;
  const usd = (x) => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${Math.round(x)}`);
  const when = r.generatedAt.slice(0, 16).replace('T', ' ') + ' UTC';
  // Stacked bar: the top 10 wallets' shares, then everyone else.
  let x = 60;
  const W = 1080;
  const colors = ['#5b3df5', '#7259f6', '#8a75f7', '#a191f9', '#b7aafa', '#c8befb', '#d6cefc', '#e1dbfd', '#e9e5fd', '#f0edfe'];
  const bars = c.top.slice(0, 10).map((t, i) => {
    const bw = (t.sharePct / 100) * W;
    const el = `<rect x="${x.toFixed(1)}" y="430" width="${Math.max(0, bw - 2).toFixed(1)}" height="56" rx="6" fill="${colors[i]}"/>`;
    x += bw;
    return el;
  });
  const rest = Math.max(0, 60 + W - x);
  bars.push(`<rect x="${x.toFixed(1)}" y="430" width="${rest.toFixed(1)}" height="56" rx="6" fill="#e3e2dc"/>`);
  const facts = [
    `${c.wallets} wallets in the last ${c.trades} trades (${usd(c.totalUsd)})`,
    `top 5 wallets: ${c.top5SharePct.toFixed(0)}% of the volume`,
    w && w.checked ? `${w.young} of the top ${w.checked} wallets under a week old${w.clusteredWallets ? `, ${w.clusteredWallets} share a funder` : ''}` : null,
  ].filter(Boolean);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Inter, 'Plus Jakarta Sans', system-ui, sans-serif">
<rect width="1200" height="630" fill="#f4f3ef"/>
<rect x="24" y="24" width="1152" height="582" rx="28" fill="#ffffff" stroke="#e3e2dc"/>
<text x="60" y="92" font-size="30" font-weight="800" fill="#17191c">Headcount</text>
<text x="1140" y="92" font-size="24" fill="#676257" text-anchor="end">${esc(r.token.symbol)} · ${esc(r.pool.name)} · ${esc(when)}</text>
<text x="60" y="250" font-size="170" font-weight="800" fill="#5b3df5">${c.effective.toFixed(1)}</text>
<text x="${60 + 105 * c.effective.toFixed(1).length}" y="190" font-size="40" font-weight="800" fill="#17191c">people, effectively,</text>
<text x="${60 + 105 * c.effective.toFixed(1).length}" y="240" font-size="40" font-weight="800" fill="#17191c">did $${esc(r.token.symbol)}'s latest trades</text>
${facts.map((t, i) => `<text x="60" y="${310 + i * 38}" font-size="28" fill="#676257">${esc(t)}</text>`).join('\n')}
${bars.join('\n')}
<text x="60" y="525" font-size="22" fill="#676257">Each block is one wallet's share of the volume. Grey: everyone else.</text>
<text x="60" y="575" font-size="22" fill="#676257">Data provided by CoinGecko · wallets read from Solana</text>
<text x="1140" y="575" font-size="22" font-weight="700" fill="#17191c" text-anchor="end">${esc(c.verdict.label)}</text>
</svg>`;
}
