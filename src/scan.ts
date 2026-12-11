// Scan: pull the Solana-ecosystem long tail from CoinGecko, filter, score,
// rank. The scan result records exactly where every number came from.
//
// Paging is adaptive: CoinGecko's market_cap_asc order is unusable (thousands
// of dust rows with market_cap 0), so we page market_cap_desc and stop once
// we have `target` ranked tokens, once a page's smallest market cap drops
// below the long-tail floor, or at `maxPages`. A typical scan costs 2 calls.
import type { CoinGeckoClient, MarketRow } from "./coingecko.ts";
import { describeConfig } from "./config.ts";
import type { ScoutConfig } from "./config.ts";
import { FileCache } from "./cache.ts";
import { LONG_TAIL, rankTokens, type RankedToken } from "./score.ts";

export interface ScanResult {
  generatedAt: string;
  source: string;
  config: string;
  universe: number;
  pagesFetched: number;
  rankedCount: number;
  excluded: Record<string, number>;
  ranked: RankedToken[];
  /** True when the rows came from the bundled fixture (offline demo/test). */
  fixture: boolean;
}

export interface ScanOptions {
  perPage?: number;
  /** Stop once this many tokens pass the filter (default 20). */
  target?: number;
  /** Hard cap on pages fetched (default 5). */
  maxPages?: number;
  useCache?: boolean;
  offlineRows?: MarketRow[] | null;
}

export async function runScan(
  client: CoinGeckoClient,
  cfg: ScoutConfig,
  opts: ScanOptions = {},
): Promise<ScanResult> {
  const perPage = opts.perPage ?? 100;
  const target = opts.target ?? 20;
  const maxPages = opts.maxPages ?? 5;
  const cache = new FileCache(cfg.cacheDir, cfg.cacheTtlSeconds);

  let rows: MarketRow[] = [];
  let fixture = false;
  let pagesFetched = 0;
  if (opts.offlineRows) {
    rows = opts.offlineRows;
    fixture = true;
  } else {
    for (let page = 1; page <= maxPages; page++) {
      const key = `markets-solana-desc-p${page}-n${perPage}`;
      const cached = opts.useCache === false ? null : cache.get<MarketRow[]>(key);
      let pageRows: MarketRow[];
      if (cached) {
        pageRows = cached.data;
      } else {
        pageRows = await client.markets(perPage, page, "market_cap_desc");
        cache.set(key, pageRows);
      }
      pagesFetched = page;
      rows.push(...pageRows);
      const { ranked } = rankTokens(rows);
      if (ranked.length >= target) break;
      const minMcap = Math.min(...pageRows.map((r) => r.market_cap ?? 0).filter((m) => m > 0), Infinity);
      if (minMcap < LONG_TAIL.minMcapUsd) break;
      if (pageRows.length < perPage) break;
    }
  }

  const { ranked, excluded } = rankTokens(rows);
  return {
    generatedAt: new Date().toISOString(),
    source: fixture
      ? "bundled fixture (OFFLINE — not live data)"
      : "GET /coins/markets?category=solana-ecosystem&order=market_cap_desc (CoinGecko)",
    config: fixture ? "fixture" : describeConfig(cfg),
    universe: rows.length,
    pagesFetched,
    rankedCount: ranked.length,
    excluded,
    ranked,
    fixture,
  };
}
