# Submission draft: Long Tail, Analytics, Data & Media with CoinGecko Data

Listing: https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data
Deadline: 2026-12-15 23:59:59 UTC. Winners announced 2026-12-22.

## Public GitHub repository
https://github.com/rimurut12x-droid/headcount

## Demo video (up to 3 minutes)
https://youtu.be/jNk_nuoGYn4

## Project name and one-line pitch
Headcount: trending counts trades, Headcount counts people. Paste a Solana token and get its effective headcount, how many equally sized traders its volume is really worth, plus a check of the biggest wallets on Solana, a paragraph you can paste and a live card you can embed.

## What role does CoinGecko API play in your project?
CoinGecko onchain data is the raw material of every number. `tokens/{mint}/pools` finds the token's deepest pool; `pools/{pool}/trades` gives its latest trades with the wallet, side, USD size and time of each one (anomalous trades left out), which is what the effective headcount (inverse Herfindahl of volume shares), the top-5 share, round-trip, busy and same-size flags are computed from. The pool's `transactions.h24` unique-trader, buyer and seller counts and `volume_usd.h24` give the 24-hour view (dollars and trades per trader). `trending_pools` decides which tokens go into the daily league, which also writes a Markdown report and a ready-to-post X thread. CoinGecko is attributed in the UI and on every embeddable card.

## How does your project use Solana?
For the 8 biggest wallets behind a token's volume, Headcount reads Solana directly: `getSignaturesForAddress` for activity and the first transaction we can see (wallets under a week old are flagged), then `getTransaction` (jsonParsed) on that first transaction to find the System Program transfer or account creation that funded it. Big wallets funded by the same address are flagged as a cluster; a shared funder that does 1,000+ transactions in under 3 days is recognised as an exchange or a service instead of being called a red flag. Read-only: nothing is signed.

## Team members' X handles
@0xmaxzz

## Any feedback on building with CoinGecko API? (optional)
The pool trades endpoint with `tx_from_address` and `is_anomalous`, plus `unique_traders` in the pool's transaction counters, is a great base for "who is really trading" analytics; very few data sources expose either. Two requests: a way to page further back than the latest 300 trades (a `before_timestamp` like the OHLCV endpoint has), and the same trader counts per token across all its pools, so a token's crowd can be counted beyond its deepest pool.

## Live app link
<repo link; run locally with `npm start`>
