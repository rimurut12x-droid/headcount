# Headcount

**Trending counts trades. Headcount counts people.**

A Solana token with 300 trades in the last hour can be 200 traders, or 3 wallets trading
with each other. Volume, transaction counts and "trending" can't tell those apart.
Headcount can.

Paste a token. Headcount reads its latest trades from CoinGecko, weighs every wallet by its
share of the volume, and turns that into one number: the **effective headcount**, how many
equally sized traders the volume is really worth. Then it looks up the biggest wallets on
Solana: how old they are, and who sent them their first SOL.

**Demo video:** https://youtu.be/jNk_nuoGYn4

![Headcount result](docs/screenshot-result.png)

Built for **Long Tail: a CoinGecko API hackathon on Solana**, Analytics, Data & Media
track. Everything here was built from 5 Dec 2026. It is read-only: it never signs, trades or
holds funds.

## What it found on today's trending tokens

`npm run league` on CoinGecko's trending Solana pools (5 Dec 2026, 06:20 UTC, 19 tokens,
public API). For each token, its deepest pool's latest 300 trades:

- The median token's latest trades came from **149 wallets**, but its **effective headcount
  was 11.4**. The top 5 wallets did **51%** of the volume.
- **5 of 19** tokens had an effective headcount under 10. $TRUMP's USDC pool: 49 wallets,
  headcount **2.0**, the top 5 wallets 95% of the volume, nearly all of it wallets that
  bought and sold in the same window.
- **8 of the 152** biggest wallets looked up on Solana were less than a week old.
- The example in the app, a second token called QI (`9xtn…pump`): 300 trades in 2 minutes
  from 56 wallets, headcount **4.0**; 3 of its top 8 wallets are under a week old, and 6 got
  their first SOL from the same busy address, which Headcount recognises as an exchange or a
  service rather than calling it a cluster. CoinGecko counts 16,114 traders for it over 24
  hours, at $76 and 15.5 trades each.

![League](docs/screenshot-league.png)

Full table and one paragraph per token: [docs/REPORT.md](docs/REPORT.md). Auto-written X
thread: [docs/THREAD.md](docs/THREAD.md).

![Embeddable card](docs/screenshot-card.png)

## What you get

- **One number and a verdict.** Effective headcount = 1 / Σ sᵢ², where sᵢ is each wallet's
  share of the volume (the inverse Herfindahl index, the same measure economists use for
  market concentration). 100 wallets trading equal amounts count as 100. One wallet doing
  90% of the volume plus 99 small ones count as about 1.2. Verdicts: *a handful* (under 5),
  *a small club* (5 to 15), *a room* (15 to 40), *a crowd* (40 and up).
- **A paragraph a writer can paste**, generated from the numbers.
- **Who did the volume**: the top 10 wallets as blocks, and every trade on a timeline by
  wallet, so a bot's rhythm is visible.
- **Behaviour flags** for each big wallet: bought *and* sold in the same window (round
  trip), 5+ trades (busy), the same order size 3+ times (metronome).
- **Solana wallet checks** for the 8 biggest wallets: first transaction we can see (wallets
  under a week old are flagged) and the address that sent their first SOL. Two big wallets
  funded by the same address are flagged as a cluster, unless that funder sends 1,000+
  transactions in under 3 days: then it is an exchange or a service, and it is shown as
  such instead of as a red flag.
- **An embeddable card**: `/card/<mint>.svg` is a live 1200×630 image that recomputes when it
  is loaded (cached 5 minutes). Paste it into a newsletter, blog or README:
  `[![headcount](https://your-host/card/<mint>.svg)](https://your-host/?mint=<mint>)`.
- **Today's league and an automated report**: `npm run league` counts every token in
  CoinGecko's trending Solana pools and writes [docs/REPORT.md](docs/REPORT.md) (table plus
  one paragraph per token) and [docs/THREAD.md](docs/THREAD.md) (a ready-to-post X thread).

## How CoinGecko API is used

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/tokens/{mint}` | Name, symbol, image. |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Every pool for the token; the deepest one is counted. |
| `GET /onchain/networks/solana/pools/{pool}/trades` | The latest trades (up to 300): wallet, side, USD size, time, anomaly flag. This is the core of the product. |
| `GET /onchain/networks/solana/trending_pools` | Which tokens go in the league. |
| Pool `transactions.h24` (unique traders, buyers, sellers) and `volume_usd.h24` | The 24-hour view: dollars and trades per trader. |

Set `CG_API_KEY` with `CG_PLAN=pro` (the hackathon Analyst key) or `CG_PLAN=demo`. Without a
key Headcount uses CoinGecko's public onchain API (GeckoTerminal), which has the same data at
a lower rate limit; everything in this README was produced that way. Trades flagged
`is_anomalous` by CoinGecko are left out. CoinGecko is attributed next to the data in the UI
and on every card.

## How Solana is used

For the 8 biggest wallets in the window (`src/solana.mjs`):

- `getSignaturesForAddress` (up to 1,000): how active the wallet is and its first
  transaction we can see. Wallets with 1,000+ recent transactions are marked as such, not as
  new.
- `getTransaction` (jsonParsed) on that first transaction: the System Program transfer (or
  account creation) that funded the wallet, which gives the funder address. Big wallets that
  share a funder are clustered.
- `getSignaturesForAddress` on a shared funder: 1,000+ transactions in under 3 days marks it
  as an exchange or a service, so wallets it funded are not called a cluster.

## Run it

Requirements: Node 20 or newer. No dependencies.

```bash
git clone https://github.com/rimurut12x-droid/headcount
cd headcount
cp .env.example .env   # optional: add your CoinGecko key and RPC URL
npm start              # http://localhost:8791
```

Paste a token mint, or click **See an example**.

```bash
npm test                         # engine unit tests
npm run check -- <mint>          # one token in the terminal
npm run league -- 20             # league, report and thread for 20 trending tokens
```

## Limits, stated plainly

- The trades endpoint returns the latest 300 trades in the last 24 hours. For a busy token
  that is the last hour or two, so the headcount describes *right now*, not the whole day.
  The 24-hour trader count from CoinGecko is shown next to it.
- A wallet is not a person. One person can use many wallets (that pushes the headcount
  *up*), and routers or aggregators can show up as one wallet. The funder check catches some
  of the first case.
- "Funder" is whoever sent the wallet's first SOL. Exchanges fund many unrelated wallets, so
  a shared funder is a reason to look, not proof.
- Round trips, busy wallets and metronomes are patterns, not verdicts. Market makers do all
  three.

## Files

```
server.mjs          HTTP server: UI, /api/check, /api/league, /card/<mint>.svg
src/headcount.mjs   effective headcount, behaviour flags, wallet flags, the paragraph (pure, tested)
src/report.mjs      one token end to end
src/coingecko.mjs   CoinGecko onchain client (pro, demo or public), rate-limited
src/solana.mjs      wallet age and first funder
src/card.mjs        the embeddable SVG card
public/             the web app
scripts/            check CLI, league + report + thread
docs/               sample, league, report, thread, screenshots, submission draft
```

## License

MIT. Data provided by [CoinGecko](https://www.coingecko.com?utm_source=headcount&utm_medium=referral).
