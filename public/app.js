const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const f = (x, d = 0) => (x == null || !Number.isFinite(x) ? '–' : x.toFixed(d));
const usd = (x) => (x == null ? '–' : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}k` : `$${x.toFixed(x < 10 ? 2 : 0)}`);
const utc = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const hhmm = (t) => new Date(t * 1000).toISOString().slice(11, 16);
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const age = (s) => (s == null ? null : s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : s < 172800 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} days`);
const TOP = ['#5b3df5', '#12a17a', '#e2531b', '#d4a20b', '#0e7cc2'];
const SHARE = ['#5b3df5', '#7259f6', '#8a75f7', '#a191f9', '#b7aafa', '#c8befb', '#d6cefc', '#e1dbfd', '#e9e5fd', '#f0edfe'];

function busy(text) {
  $('#busy').hidden = !text;
  if (text) $('#busy-text').textContent = text;
}
function showError(msg) {
  $('#error').hidden = !msg;
  $('#error').textContent = msg || '';
}
async function getJson(url) {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  check($('#mint').value.trim()).catch(() => {});
});
$('#example').addEventListener('click', () => check('sample').catch(() => {}));

async function check(mint) {
  showError('');
  $('#result').hidden = true;
  busy('Reading the latest trades from CoinGecko, then looking up the 8 biggest wallets on Solana. About 15 seconds.');
  try {
    const r = await getJson(`/api/check?mint=${encodeURIComponent(mint)}`);
    history.replaceState(null, '', mint === 'sample' ? '?sample=1' : `?mint=${mint}`);
    render(r, mint);
  } catch (err) {
    showError(err.message);
  } finally {
    busy('');
  }
}

function render(r, key) {
  const c = r.crowd;
  const w = r.wallets;
  const t = r.token;
  if (key !== 'sample') $('#mint').value = r.mint;
  $('#tok').innerHTML = `${t.image ? `<img src="${esc(t.image)}" alt="" />` : ''}<span><strong>${esc(t.symbol)}</strong> · ${esc(t.name)} · ${esc(r.pool.name)} on ${esc(r.pool.dex)} · ${key === 'sample' ? `saved example from ${utc(Date.parse(r.generatedAt) / 1000)}` : `checked ${utc(Date.parse(r.generatedAt) / 1000)}`}</span>`;
  $('#hc-num').textContent = f(c.effective, 1);
  $('#hc-verdict').textContent = c.verdict.label;
  $('#story').textContent = r.story;

  const stats = [
    { v: c.wallets, l: `wallets in the last ${c.trades} trades (${usd(c.totalUsd)}, ${Math.max(1, Math.round(c.windowSec / 60))} min)` },
    { v: `${f(c.top5SharePct)}%`, l: 'of the volume from the top 5 wallets', cls: c.top5SharePct >= 60 ? 'bad' : c.top5SharePct >= 40 ? 'warn' : '' },
    { v: `${f(c.roundTripSharePct)}%`, l: 'from wallets that bought and sold in the same window', cls: c.roundTripSharePct >= 40 ? 'warn' : '' },
    w ? { v: `${w.young}/${w.checked}`, l: `top wallets under a week old${w.clusteredWallets ? `; ${w.clusteredWallets} share a funder` : ''}`, cls: w.young + w.clusteredWallets >= 3 ? 'warn' : '' } : { v: '–', l: 'wallets not checked' },
  ];
  $('#stats').innerHTML = stats.map((s) => `<div class="stat ${s.cls || ''}"><b>${esc(s.v)}</b><span>${esc(s.l)}</span></div>`).join('');

  const restPct = Math.max(0, 100 - c.top.reduce((a, x) => a + x.sharePct, 0));
  $('#share').innerHTML = c.top.map((x, i) => `<i title="${esc(short(x.wallet))}: ${f(x.sharePct, 1)}%" style="width:${x.sharePct}%;background:${SHARE[i]}"></i>`).join('') + `<i title="everyone else: ${f(restPct, 1)}%" style="width:${restPct}%;background:#e3e2dc"></i>`;

  renderChart(r);
  renderWallets(r);

  const base = location.origin;
  const cardUrl = `${base}/card/${key === 'sample' ? 'sample' : r.mint}.svg`;
  $('#card-img').src = cardUrl;
  $('#card-link').href = cardUrl;
  $('#embed-md').textContent = `[![${t.symbol} headcount](${cardUrl})](${base}/?mint=${r.mint})`;
  $('#attr').innerHTML = `Trades, pools and 24-hour trader counts: data provided by <a href="https://www.coingecko.com?utm_source=headcount&utm_medium=referral" target="_blank" rel="noopener">CoinGecko</a> (${r.source.coingeckoCalls} API calls). Wallet age and funding: Solana RPC.`;
  $('#result').hidden = false;
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderChart(r) {
  const s = r.series;
  if (!s.length) return ($('#chart').innerHTML = '');
  const W = 940, H = 300, L = 46, R = 12, T = 12, B = 30;
  const t0 = Math.min(...s.map((x) => x[0])), t1 = Math.max(...s.map((x) => x[0])) || t0 + 1;
  const vals = s.map((x) => Math.abs(x[2]));
  const lo = Math.log10(Math.max(0.01, Math.min(...vals))), hi = Math.log10(Math.max(...vals)) + 0.01;
  const X = (t) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const Y = (v) => T + (1 - (Math.log10(Math.max(0.01, v)) - lo) / Math.max(0.01, hi - lo)) * (H - T - B);
  const top = new Map(r.crowd.top.slice(0, 5).map((x, i) => [x.wallet, TOP[i]]));
  const dots = [...s].sort((a, b) => (top.has(a[1]) ? 1 : 0) - (top.has(b[1]) ? 1 : 0)).map(([t, wallet, v]) => {
    const col = top.get(wallet) || '#c9c7bf';
    const sell = v < 0;
    return `<circle cx="${X(t).toFixed(1)}" cy="${Y(Math.abs(v)).toFixed(1)}" r="${top.has(wallet) ? 5 : 3.5}" fill="${sell ? 'none' : col}" stroke="${col}" stroke-width="${sell ? 2 : 0}" />`;
  });
  const ticks = [lo, (lo + hi) / 2, hi].map((e) => `<text x="${L - 6}" y="${Y(10 ** e) + 4}" font-size="11" text-anchor="end" fill="#62646d">${usd(10 ** e)}</text>`);
  $('#chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}">${ticks.join('')}${dots.join('')}
    <text x="${L}" y="${H - 8}" font-size="11" fill="#62646d">${hhmm(t0)} UTC</text><text x="${W - R}" y="${H - 8}" font-size="11" fill="#62646d" text-anchor="end">${hhmm(t1)} UTC</text></svg>`;
}

function renderWallets(r) {
  const prof = new Map((r.wallets?.profiles || []).map((p) => [p.wallet, p]));
  const clusters = r.wallets?.clusters || [];
  const funderIdx = new Map(clusters.map((c, i) => [c.funder, i + 1]));
  const busyF = new Set((r.wallets?.viaBusy || []).map((c) => c.funder));
  $('#wallets').innerHTML = `<tr><th>#</th><th>Wallet</th><th>Share</th><th>Volume</th><th>Trades</th><th>Buys / sells</th><th>Same size</th><th>On Solana</th></tr>` + r.crowd.top.slice(0, 8).map((x, i) => {
    const p = prof.get(x.wallet);
    const tags = [];
    if (x.roundTrip) tags.push('<span class="tag rt">round trip</span>');
    if (p?.young) tags.push('<span class="tag young">new wallet</span>');
    if (p?.clustered) tags.push(`<span class="tag cluster">funder ${funderIdx.get(p.funder)}</span>`);
    else if (p?.funder && busyF.has(p.funder)) tags.push('<span class="tag rt">funded by an exchange or service</span>');
    const sol = !p ? '–' : p.error ? 'lookup failed' : p.full ? '1,000+ recent txs' : `${p.sigs} txs, first ${age(p.ageSec) ? age(p.ageSec) + ' ago' : 'unknown'}`;
    return `<tr><td>${i < 5 ? `<span class="swatch" style="background:${TOP[i]}"></span>` : ''}${i + 1}</td><td class="mono"><a href="https://solscan.io/account/${x.wallet}" target="_blank" rel="noopener">${short(x.wallet)}</a>${tags.join('')}</td><td>${f(x.sharePct, 1)}%</td><td>${usd(x.usd)}</td><td>${x.trades}</td><td>${x.buys} / ${x.sells}</td><td>${x.repeatedSize >= 3 ? `${x.repeatedSize}×` : '–'}</td><td>${sol}</td></tr>`;
  }).join('');
  $('#wallets-note').textContent = clusters.length
    ? `Same funder: ${clusters.map((c, i) => `funder ${i + 1} (${short(c.funder)}) sent the first SOL to ${c.wallets.length} of these wallets`).join('; ')}. "New wallet": first transaction less than 7 days ago.`
    : `"New wallet": first transaction less than 7 days ago. "Same funder" would mark top wallets whose first SOL came from the same address; none here.${busyF.size ? ` ${r.wallets.viaBusyWallets} got their first SOL from the same busy address (1,000+ transactions in under 3 days: an exchange or a service), which is not a red flag on its own.` : ''}`;
}

async function league() {
  try {
    const l = await getJson('/api/league');
    const s = l.summary;
    $('#league-title').textContent = `Today's league: ${s.tokens} trending Solana tokens, fewest people first`;
    $('#league-sub').innerHTML = `CoinGecko trending pools, ${esc(utc(Date.parse(s.generatedAt) / 1000))}. Median wallets in the last trades: <b>${esc(f(s.medianWallets))}</b>. Median effective headcount: <b>${esc(f(s.medianEffective, 1))}</b>. Median top-5 share: <b>${esc(f(s.medianTop5SharePct))}%</b>. ${esc(s.youngOfChecked[0])} of ${esc(s.youngOfChecked[1])} top wallets are under a week old. Click a row to count it live.`;
    $('#league-table').innerHTML = `<tr><th>#</th><th>Token</th><th>Wallets</th><th>Headcount</th><th>Verdict</th><th>Top 5</th><th>Round trip</th><th>New top wallets</th><th>Same funder</th><th>24h traders</th></tr>` + l.rows.map((x, i) => `<tr data-mint="${esc(x.mint)}"><td>${i + 1}</td><td>${esc(x.symbol)}</td><td>${x.wallets}</td><td><b>${f(x.effective, 1)}</b></td><td>${esc(x.verdict)}</td><td>${f(x.top5SharePct)}%</td><td>${f(x.roundTripSharePct)}%</td><td>${x.youngWallets}/${x.checkedWallets}</td><td>${x.clusteredWallets || '–'}</td><td>${x.traders24h?.toLocaleString('en-US') ?? '–'}</td></tr>`).join('');
    $('#league-table').querySelectorAll('tr[data-mint]').forEach((tr) => tr.addEventListener('click', () => check(tr.dataset.mint)));
    $('#league-chips').innerHTML = l.rows.slice(0, 4).map((x) => `<button class="chip" type="button" data-mint="${esc(x.mint)}">${esc(x.symbol)}</button>`).join('');
    $('#league-chips').querySelectorAll('[data-mint]').forEach((b) => b.addEventListener('click', () => check(b.dataset.mint)));
    $('#league').hidden = false;
  } catch {
    /* no league yet */
  }
}

$('#copy-story').addEventListener('click', () => navigator.clipboard?.writeText($('#story').textContent));
$('#copy-embed').addEventListener('click', () => navigator.clipboard?.writeText($('#embed-md').textContent));

void league();
const q = new URLSearchParams(location.search);
if (q.get('sample')) check('sample');
else if (q.get('mint')) check(q.get('mint'));
