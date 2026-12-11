# Demo video — how to reproduce it

The demo video is a recording of the real app running: `node src/cli.ts demo`
scans the live Solana long tail on CoinGecko, ranks it, and prints a research
brief for the top pick. Nothing is staged; the numbers are whatever
CoinGecko returns at recording time.

## Option A — re-render from the real transcript (no display needed)

```bash
./demo/demo.sh            # runs the live demo, saves demo/transcript.txt
python3 demo/render-video.py   # renders demo/demo.mp4 (1280x720, 30 fps)
```

`render-video.py` types out the exact transcript character by character in a
terminal-style frame. Runtime is about 60–90 seconds — well under the 3-minute
cap. Re-run `demo.sh` any time to refresh the numbers, then re-render.

## Option B — literal screen recording (any computer or phone)

1. Open a terminal, `cd` into the repo, run `node src/cli.ts demo`.
2. Record the terminal (macOS: QuickTime Player → New Screen Recording;
   Windows: Xbox Game Bar; Linux: `ffmpeg -f x11grab`; or point a phone
   camera at the screen).
3. Trim to the demo itself (start at the banner, end at "Step 3 — Done").
   It runs ~30–60 seconds live, plus your narration.
4. Export as MP4, 720p or higher, under 3 minutes.

## What the demo shows

1. **Scan** — the agent pages CoinGecko's Solana-ecosystem markets down
   from the majors into the $250k–$50M long-tail band and ranks the top 5.
2. **Brief** — a full research brief for the #1 token: price, market cap,
   volume, 24h/7d/30d changes, ATH drawdown, Solana mint address, top Solana
   DEX pools, and a rule-based verdict — every figure sourced.
3. **Provenance** — the exact CoinGecko endpoints behind every number.

With no API key the demo uses the public CoinGecko API (low rate limit) and
GeckoTerminal for pools. With `COINGECKO_API_KEY` set (Analyst key, Pro base
URL) it uses the 500 RPM tier and the CoinGecko onchain API for pools.
