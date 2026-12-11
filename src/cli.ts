#!/usr/bin/env node
// Long Tail Scout — CLI.
//   node src/cli.ts scan [--limit N] [--pages N] [--json] [--offline] [--no-cache]
//   node src/cli.ts brief <coin-id> [--json] [--offline] [--out path]
//   node src/cli.ts demo [--offline]
// Run with Node >= 22.18 (TypeScript type-stripping, zero dependencies).
// API key: set COINGECKO_API_KEY (and COINGECKO_API_BASE_URL) in .env or env.
// Without a key the public CoinGecko API is used at a low rate limit.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, loadDotEnv, describeConfig } from "./config.ts";
import { CoinGeckoClient, ApiKeyError, CoinGeckoError } from "./coingecko.ts";
import type { CoinDetail, MarketRow } from "./coingecko.ts";
import { runScan } from "./scan.ts";
import { buildBrief, renderBriefMarkdown, renderBriefTerminal } from "./brief.ts";
import { LONG_TAIL } from "./score.ts";
import { fmtPct, fmtPrice, fmtUsdCompact, table } from "./render.ts";

const VERSION = "0.1.0";
const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function fixturePath(name: string): string {
  return fileURLToPath(new URL(`../test/fixtures/${name}`, import.meta.url));
}

function loadFixture<T>(name: string): T {
  return JSON.parse(readFileSync(fixturePath(name), "utf8")) as T;
}

interface Flags {
  json: boolean;
  offline: boolean;
  noCache: boolean;
  limit: number;
  pages: number;
  target: number;
  out: string | null;
}

function parseFlags(args: string[]): { flags: Flags; rest: string[] } {
  const flags: Flags = { json: false, offline: false, noCache: false, limit: 10, pages: 5, target: 20, out: null };
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--json") flags.json = true;
    else if (a === "--offline") flags.offline = true;
    else if (a === "--no-cache") flags.noCache = true;
    else if (a === "--limit") flags.limit = Number(args[++i] ?? 10) || 10;
    else if (a === "--pages") flags.pages = Number(args[++i] ?? 5) || 5;
    else if (a === "--target") flags.target = Number(args[++i] ?? 20) || 20;
    else if (a === "--out") flags.out = args[++i] ?? null;
    else if (a.startsWith("--")) throw new Error(`unknown flag: ${a}`);
    else rest.push(a);
  }
  return { flags, rest };
}

function usage(): string {
  return [
    "Long Tail Scout v" + VERSION + " — Solana long-tail research on live CoinGecko data.",
    "",
    "Usage:",
    "  node src/cli.ts scan [--limit N] [--target N] [--pages N] [--json] [--offline] [--no-cache]",
    "  node src/cli.ts brief <coin-id> [--json] [--offline] [--out path]",
    "  node src/cli.ts demo [--offline]",
    "",
    "Environment:",
    "  COINGECKO_API_KEY        optional; without it the public API is used",
    "  COINGECKO_API_BASE_URL   default https://api.coingecko.com/api/v3",
    "                           Analyst key (Pro): https://pro-api.coingecko.com/api/v3",
    "",
    `Long tail = market cap $${LONG_TAIL.minMcapUsd.toLocaleString()}–$${LONG_TAIL.maxMcapUsd.toLocaleString()}, 24h volume >= $${LONG_TAIL.minVolume24hUsd.toLocaleString()}.`,
  ].join("\n");
}

async function cmdScan(client: CoinGeckoClient, cfg: ReturnType<typeof loadConfig>, flags: Flags): Promise<void> {
  const offlineRows = flags.offline ? loadFixture<MarketRow[]>("markets.json") : null;
  const result = await runScan(client, cfg, {
    maxPages: flags.pages,
    target: flags.target,
    useCache: !flags.noCache,
    offlineRows,
  });
  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log(`Long Tail Scout — Solana long-tail scan (${result.config})`);
  console.log(`Generated ${result.generatedAt}`);
  console.log(`Universe: ${result.universe} tokens fetched, ${result.rankedCount} pass the long-tail filter.`);
  if (Object.keys(result.excluded).length > 0) {
    console.log(
      `Excluded: ${Object.entries(result.excluded).map(([r, n]) => `${r} (${n})`).join(", ")}.`,
    );
  }
  if (result.fixture) console.log("NOTE: fixture data — OFFLINE demo, not live prices.");
  console.log("");
  const top = result.ranked.slice(0, flags.limit);
  const rows = top.map((t, i) => [
    String(i + 1),
    `${t.row.name} (${t.row.symbol.toUpperCase()})`,
    t.score.total.toFixed(1),
    fmtPrice(t.row.current_price),
    fmtUsdCompact(t.row.market_cap),
    fmtUsdCompact(t.row.total_volume),
    fmtPct(t.row.price_change_percentage_24h),
    fmtPct(t.row.price_change_percentage_7d_in_currency),
  ]);
  console.log(table(["#", "Token", "Score", "Price", "Mcap", "24h vol", "24h", "7d"], rows));
  console.log("");
  console.log("Score = momentum 24h /25 + momentum 7d /20 + turnover /25 + volume /15 + recovery /15.");
  console.log(`Source: ${result.source}`);
  console.log(`Next: node src/cli.ts brief ${top[0]?.row.id ?? "<coin-id>"}`);
}

async function cmdBrief(
  client: CoinGeckoClient,
  cfg: ReturnType<typeof loadConfig>,
  coinId: string,
  flags: Flags,
): Promise<void> {
  const detail = flags.offline ? loadFixture<CoinDetail>("coin.json") : undefined;
  const pools = flags.offline
    ? { pools: [], available: false, source: "none" as const }
    : undefined;
  const brief = await buildBrief(client, cfg, coinId, detail, pools);
  if (flags.json) {
    console.log(JSON.stringify(brief, null, 2));
    return;
  }
  console.log(renderBriefTerminal(brief));
  const outPath = flags.out ?? join("briefs", `${brief.coinId}.md`);
  mkdirSync("briefs", { recursive: true });
  writeFileSync(outPath, renderBriefMarkdown(brief));
  console.log(`\nMarkdown brief saved to ${outPath}`);
}

async function cmdDemo(client: CoinGeckoClient, cfg: ReturnType<typeof loadConfig>, flags: Flags): Promise<void> {
  console.log("══════════════════════════════════════════════════════════════");
  console.log("  LONG TAIL SCOUT — demo");
  console.log("  Solana long-tail research agent · data: CoinGecko API");
  console.log(`  Mode: ${flags.offline ? "OFFLINE fixture (not live data)" : describeConfig(cfg)}`);
  console.log("══════════════════════════════════════════════════════════════");
  console.log("");
  await sleep(1200);
  console.log("Step 1 — Scan the Solana long tail (paging down from the majors into the $250k–$50M band)…");
  const offlineRows = flags.offline ? loadFixture<MarketRow[]>("markets.json") : null;
  const result = await runScan(client, cfg, { maxPages: 5, target: 20, useCache: !flags.noCache, offlineRows });
  console.log(`Fetched ${result.universe} tokens, ${result.rankedCount} pass the filter.`);
  await sleep(800);
  const top = result.ranked.slice(0, 5);
  const rows = top.map((t, i) => [
    String(i + 1),
    `${t.row.name} (${t.row.symbol.toUpperCase()})`,
    t.score.total.toFixed(1),
    fmtPrice(t.row.current_price),
    fmtUsdCompact(t.row.market_cap),
    fmtUsdCompact(t.row.total_volume),
    fmtPct(t.row.price_change_percentage_24h),
  ]);
  console.log(table(["#", "Token", "Score", "Price", "Mcap", "24h vol", "24h"], rows));
  console.log("");
  await sleep(1200);
  if (top.length === 0) {
    console.log("No tokens passed the filter in this run.");
    return;
  }
  console.log(`Step 2 — Research brief for the top pick: ${top[0].row.name}…`);
  const detail = flags.offline ? loadFixture<CoinDetail>("coin.json") : undefined;
  const pools = flags.offline ? { pools: [], available: false, source: "none" as const } : undefined;
  const brief = await buildBrief(client, cfg, top[0].row.id, detail, pools);
  console.log(renderBriefTerminal(brief));
  const outPath = join("briefs", `${brief.coinId}.md`);
  mkdirSync("briefs", { recursive: true });
  writeFileSync(outPath, renderBriefMarkdown(brief));
  console.log(`\nMarkdown brief saved to ${outPath}`);
  await sleep(800);
  console.log("");
  console.log("Step 3 — Done. Every number above came from the CoinGecko API;");
  console.log("nothing was invented. Set COINGECKO_API_KEY for the 500 RPM Analyst tier.");
}

async function main(): Promise<void> {
  loadDotEnv();
  const cfg = loadConfig();
  const client = new CoinGeckoClient(cfg);
  const [command, ...args] = process.argv.slice(2);

  try {
    if (!command || command === "--help" || command === "-h") {
      console.log(usage());
      return;
    }
    if (command === "--version" || command === "-v") {
      console.log(`long-tail-scout ${VERSION}`);
      return;
    }
    if (command === "scan") {
      const { flags } = parseFlags(args);
      await cmdScan(client, cfg, flags);
      return;
    }
    if (command === "brief") {
      const { flags, rest } = parseFlags(args);
      const coinId = rest[0];
      if (!coinId) throw new Error("brief needs a coin id, e.g. node src/cli.ts brief bonk");
      await cmdBrief(client, cfg, coinId, flags);
      return;
    }
    if (command === "demo") {
      const { flags } = parseFlags(args);
      await cmdDemo(client, cfg, flags);
      return;
    }
    throw new Error(`unknown command: ${command}\n\n${usage()}`);
  } catch (err) {
    if (err instanceof ApiKeyError) {
      console.error(`API key error: ${err.message}`);
    } else if (err instanceof CoinGeckoError) {
      console.error(`CoinGecko error (HTTP ${err.status}): ${err.message}`);
    } else {
      console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
    process.exitCode = 1;
  }
}

await main();
