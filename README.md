# Long Tail Scout

A Solana long-tail research agent on live CoinGecko data — built from scratch
for the **Superteam × CoinGecko "Long Tail" hackathon, AI Agents track**.

> **Long Tail: AI Agents with Coingecko Data** — "Build agents that do real
> work with live market and onchain data: research, monitoring, decisions and
> actions on Solana. The best agents are grounded, with every number traceable
> to data rather than invented."

- Hackathon: https://superteam.fun/earn/hackathon/long-tail
- Track listing: https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/
- Submissions close **15 Dec 2026, 23:59 UTC** (16 Dec, 06:59 WIB). Results 22 Dec 2026.

## What it does

Long Tail Scout scans the Solana long tail, ranks it with a transparent
rule-based score, and writes a sourced research brief for any token.

```bash
node src/cli.ts scan              # rank the Solana long tail
node src/cli.ts brief woo-network # full research brief for one token
node src/cli.ts demo              # guided demo: scan + brief of the top pick
```

No trading, no wallet, no funds moved. Research only.

### Sample output (live run, 11 Dec 2026)

```
Long Tail Scout — Solana long-tail scan (public, no key @ https://api.coingecko.com/api/v3)
Universe: 200 tokens fetched, 52 pass the long-tail filter.

#   Token                                     Score  Price      Mcap     24h vol  24h      7d
1   WOO (WOO)                                 100.0  $0.015243  $28.30M  $32.81M  +53.73%  +71.42%
2   ApeCoin (APE)                             81.8   $0.049950  $49.95M  $53.82M  +8.05%   -2.22%
3   Zerebro (ZEREBRO)                         69.7   $0.022442  $22.44M  $5.34M   -3.68%   +10.66%
```

Every brief ends with its sources — the exact endpoints and fetch time:

```
Sources: GET /coins/woo-network (CoinGecko) — market_data, fetched 2026-12-11T05:47:26.405Z ;
GeckoTerminal public API /networks/solana/tokens/{mint}?include=top_pools (CoinGecko onchain data, no key) — pools returned
```

## How the CoinGecko API is used

CoinGecko data is the core of the product — every number in a scan or brief
comes from one of these calls:

| Endpoint | What it drives |
| --- | --- |
| `GET /coins/markets?category=solana-ecosystem&order=market_cap_desc` | The scan universe: price, market cap, 24h volume, 24h/7d/30d changes, ATH/ATL |
| `GET /coins/{id}` | The brief's market snapshot (`market_data`) |
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Top Solana DEX pools (needs an API key) |
| GeckoTerminal `GET /networks/solana/tokens/{mint}?include=top_pools` | Same pool data, public fallback when no key is set |

## How it uses Solana

- The scan universe is CoinGecko's `solana-ecosystem` category.
- Every brief shows the token's **Solana mint address** with a Solscan link.
- Pool data is scoped to network `solana` — Raydium, Orca, Meteora, PumpSwap
  pools as returned by the onchain API.
- The agent's whole subject is Solana long-tail tokens; nothing here is
  chain-agnostic.

## Quickstart

Requirements: **Node.js 22.18+** (the code is TypeScript run directly via
Node's type stripping — zero runtime dependencies).

```bash
git clone https://github.com/doblemonk/long-tail-scout.git
cd long-tail-scout
node src/cli.ts demo
```

No install step is needed to run it. For development:

```bash
npm install        # dev dependencies only (typescript, @types/node)
npm run check      # tsc --noEmit
npm test           # 23 unit tests (node:test, fixture data)
```

### API key (optional, recommended)

Without a key the agent uses the **public CoinGecko API** (low rate limit)
and GeckoTerminal for pools. With the free Analyst key emailed to registered
Long Tail builders it uses the **500 RPM tier** and the CoinGecko onchain API
for pools. The Analyst key is a Pro-plan key:

```bash
cp .env.example .env
# edit .env and set COINGECKO_API_KEY
node src/cli.ts scan
```

```env
COINGECKO_API_KEY=<your Analyst key>
COINGECKO_API_BASE_URL=https://pro-api.coingecko.com/api/v3
```

The key is read from the environment only. It is never logged, never printed,
and `.env` is gitignored. If the key is wrong or the base URL mismatches,
the CLI says so instead of failing silently.

## Methodology

**Long tail** = market cap **$250k–$50M**, 24h volume **≥ $5k**, price > 0.
Excluded: pegged assets and wrapped majors (id denylist), stablecoins /
tokenized stocks / tokenized ETFs (pattern rules), and tokens with no usable
market-cap data (the `market_cap_asc` order is unusable — thousands of dust
rows report market cap 0 — so the scan pages `market_cap_desc` and stops
once it has 20 ranked tokens, once a page's smallest market cap drops below
$250k, or at 5 pages; a typical scan costs 2 API calls).

**Score, 0–100** (each component is recomputable from the same API response):

| Component | Points | Rule |
| --- | --- | --- |
| Momentum 24h | 25 | price change 24h, −20% → 0, +20% → 25 |
| Momentum 7d | 20 | price change 7d, −30% → 0, +30% → 20 |
| Turnover | 25 | 24h volume / market cap, log scale 1% → 100% |
| Volume | 15 | absolute 24h volume, log scale $5k → $10M |
| Recovery | 15 | distance below ATH, at ATH → 0, 95% down → 15 |

Missing data scores 0 for that component and is flagged in the brief
("no 7d change", etc.) — never filled in with a guess.

**Verdict** is a deterministic, rule-based summary of the same numbers
(momentum direction, turnover, ATH drawdown, deepest pool). It is a research
signal, not financial advice — every brief says so.

## Data honesty

- Live mode: every figure is fetched from CoinGecko at run time, with the
  endpoint and fetch timestamp printed in the output.
- `--offline` mode uses bundled fixture data (hand-made values in
  `test/fixtures/`) for tests and offline demos. The output is labeled
  `OFFLINE — not live data` wherever it appears.
- The repo contains no API keys and no real user data.

## Demo video

`demo/demo.sh` runs the live demo and saves the exact terminal output to
`demo/transcript.txt`; `demo/render-video.py` renders it as a terminal-style
MP4 (1280×720, ~60–90 s, under the 3-minute cap). See
[demo/RECORDING.md](demo/RECORDING.md) for the render steps and for how to
record a literal screen capture instead.

## Team

- **Doble Monk** — [@Hujanpetir69](https://x.com/Hujanpetir69) on X
- Superteam Earn: https://superteam.fun/earn/t/bronze-silky-23

Built 11–15 Dec 2026, during the hackathon window, from scratch.

## License

MIT — see [LICENSE](LICENSE).
