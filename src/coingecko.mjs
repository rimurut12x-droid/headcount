// CoinGecko onchain API client for Solana (shared with Stopgap, plus trades and trader counts).
// - CG_API_KEY + CG_PLAN=pro  -> https://pro-api.coingecko.com/api/v3/onchain (Analyst/Lite/Pro keys)
// - CG_API_KEY + CG_PLAN=demo -> https://api.coingecko.com/api/v3/onchain    (free Demo keys)
// - no key                    -> https://api.geckoterminal.com/api/v2           (CoinGecko's public onchain API)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function coingeckoConfig(env = process.env) {
  const key = env.CG_API_KEY || '';
  const plan = (env.CG_PLAN || (key ? 'pro' : 'public')).toLowerCase();
  if (key && plan === 'pro') return { base: 'https://pro-api.coingecko.com/api/v3/onchain', headers: { 'x-cg-pro-api-key': key }, plan, minGapMs: 130 };
  if (key && plan === 'demo') return { base: 'https://api.coingecko.com/api/v3/onchain', headers: { 'x-cg-demo-api-key': key }, plan, minGapMs: 2100 };
  return { base: 'https://api.geckoterminal.com/api/v2', headers: {}, plan: 'public', minGapMs: 2100 };
}

export function makeCoingecko(cfg = coingeckoConfig(), { fetchImpl = fetch, retries = 6 } = {}) {
  let last = 0;
  let queue = Promise.resolve();
  const calls = { count: 0 };

  async function get(path) {
    const run = async () => {
      for (let attempt = 0; ; attempt++) {
        const wait = last + cfg.minGapMs - Date.now();
        if (wait > 0) await sleep(wait);
        last = Date.now();
        calls.count++;
        const res = await fetchImpl(cfg.base + path, { headers: { accept: 'application/json', ...cfg.headers } });
        if (res.status === 404) return null;
        if (res.status === 429 || res.status >= 500) {
          if (attempt >= retries) throw new Error(`CoinGecko ${path}: HTTP ${res.status}`);
          await sleep(Math.min(30_000, 2000 * 2 ** attempt));
          continue;
        }
        if (!res.ok) throw new Error(`CoinGecko ${path}: HTTP ${res.status}`);
        return res.json();
      }
    };
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p;
  }

  const poolOf = (p) => {
    const a = p.attributes;
    return {
      address: a.address,
      name: a.name,
      dex: p.relationships?.dex?.data?.id || null,
      reserveUsd: Number(a.reserve_in_usd || 0),
      feePct: a.pool_fee_percentage == null ? null : Number(a.pool_fee_percentage),
      createdAt: a.pool_created_at,
      priceUsd: Number(a.base_token_price_usd || 0),
      volume24hUsd: Number(a.volume_usd?.h24 || 0),
      change24hPct: a.price_change_percentage?.h24 == null ? null : Number(a.price_change_percentage.h24),
      baseMint: p.relationships?.base_token?.data?.id?.replace(/^solana_/, '') || null,
      quoteMint: p.relationships?.quote_token?.data?.id?.replace(/^solana_/, '') || null,
      txns24h: (a.transactions?.h24?.buys || 0) + (a.transactions?.h24?.sells || 0),
      traders24h: a.transactions?.h24?.unique_traders ?? null,
      buyers24h: a.transactions?.h24?.buyers ?? null,
      sellers24h: a.transactions?.h24?.sellers ?? null,
      fdvUsd: a.fdv_usd == null ? null : Number(a.fdv_usd),
      marketCapUsd: a.market_cap_usd == null ? null : Number(a.market_cap_usd),
    };
  };

  /** Token name, symbol, price and image. */
  async function token(mint) {
    const body = await get(`/networks/solana/tokens/${mint}`);
    if (!body?.data) return null;
    const a = body.data.attributes;
    return { mint, name: a.name, symbol: a.symbol, decimals: a.decimals, priceUsd: Number(a.price_usd || 0), image: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null, reserveUsd: Number(a.total_reserve_in_usd || 0) };
  }

  /** Pools that trade this token, deepest first. */
  async function tokenPools(mint) {
    const body = await get(`/networks/solana/tokens/${mint}/pools?page=1`);
    return (body?.data || []).map(poolOf).sort((a, b) => b.reserveUsd - a.reserveUsd);
  }

  async function pool(address) {
    const body = await get(`/networks/solana/pools/${address}`);
    return body?.data ? poolOf(body.data) : null;
  }

  /**
   * Minute candles for one pool, priced in USD for `side` (base|quote), newest pages first.
   * Returns ascending candles [t, o, h, l, c, v].
   */
  async function minuteCandles(address, { pages = 3, side = 'base' } = {}) {
    const out = [];
    let before = null;
    for (let p = 0; p < pages; p++) {
      const q = `?aggregate=1&limit=1000&currency=usd&token=${side}${before ? `&before_timestamp=${before}` : ''}`;
      const body = await get(`/networks/solana/pools/${address}/ohlcv/minute${q}`);
      const list = body?.data?.attributes?.ohlcv_list || [];
      if (!list.length) break;
      out.push(...list);
      before = Math.min(...list.map((c) => c[0]));
      if (list.length < 1000) break;
    }
    const seen = new Set();
    return out.filter((c) => (seen.has(c[0]) ? false : seen.add(c[0]))).sort((a, b) => a[0] - b[0]);
  }

  /** The pool's most recent trades (up to 300 in the last 24 h), newest first. */
  async function trades(address) {
    const body = await get(`/networks/solana/pools/${address}/trades`);
    return (body?.data || []).map((x) => {
      const a = x.attributes;
      return {
        t: Math.floor(Date.parse(a.block_timestamp) / 1000),
        tx: a.tx_hash,
        wallet: a.tx_from_address,
        kind: a.kind,
        usd: Number(a.volume_in_usd || 0),
        anomalous: !!a.is_anomalous,
      };
    });
  }

  /** Trending Solana pools (for the league table). */
  async function trendingPools(page = 1) {
    const body = await get(`/networks/solana/trending_pools?page=${page}&duration=24h`);
    return (body?.data || []).map(poolOf);
  }

  return { get, token, tokenPools, pool, minuteCandles, trades, trendingPools, calls, plan: cfg.plan };
}
