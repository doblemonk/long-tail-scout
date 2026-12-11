#!/usr/bin/env bash
# Reproducible demo run for Long Tail Scout.
# Runs the live demo (public CoinGecko API when no key is set) and saves the
# exact terminal output to demo/transcript.txt, which demo/render-video.py
# turns into demo.mp4.
# Usage:
#   ./demo/demo.sh            # live demo (needs network)
#   ./demo/demo.sh --offline  # fixture demo (no network, labeled OFFLINE)
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" = "--offline" ]; then
  node src/cli.ts demo --offline | tee demo/transcript.txt
else
  node src/cli.ts demo | tee demo/transcript.txt
fi

echo ""
echo "Transcript saved to demo/transcript.txt"
echo "Render the video with: python3 demo/render-video.py"
