// Typed CoinGecko API client.
// - Public base (no key) works out of the box at a low rate limit.
// - With COINGECKO_API_KEY set, the key is sent in the header chosen by the
//   base URL (x-cg-pro-api-key for pro-api.coingecko.com, else
//   x-cg-demo-api-key). The key value is never logged.
// - 429 responses are retried with the server's Retry-After (max 3 retries).
// - Every number the agent reports comes from these responses; nothing is
//   invented client-side.
import type { ScoutConfig } from "./config.ts";

export class CoinGeckoError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "CoinGeckoError";
    this.status = status;
  }
}

export class ApiKeyError extends CoinGeckoError {
  constructor(status: number, message: string) {
    super(status, message);
    this.name = "ApiKeyError";
  }
}

/** One row of GET /coins/markets. All numeric fields may be null in the API. */
export interface MarketRow {
  id: string;
  symbol: string;
  name: string;
  current_price: number | null;
  market_cap: number | null;
  market_cap_rank: number | null;
  fully_diluted_valuation: number | null;
  total_volume: number | null;
  high_24h: number | null;
  low_24h: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d_in_currency: number | null;
  price_change_percentage_30d_in_currency: number | null;
  circulating_supply: number | null;
  total_supply: number | null;
  max_supply: number | null;
  ath: number | null;
  ath_change_percentage: number | null;
  ath_date: string | null;
  atl: number | null;
  atl_change_percentage: number | null;
  atl_date: string | null;
  last_updated: string | null;
}

/** Subset of GET /coins/{id} used by the brief. */
export interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  platforms: Record<string, string | undefined>;
  links: { homepage: string[] };
  market_data: {
    current_price: { usd: number | null };
    market_cap: { usd: number | null };
    fully_diluted_valuation: { usd: number | null };
    total_volume: { usd: number | null };
    high_24h: { usd: number | null };
    low_24h: { usd: number | null };
    price_change_percentage_24h: number | null;
    price_change_percentage_7d: number | null;
    price_change_percentage_30d: number | null;
    circulating_supply: number | null;
    total_supply: number | null;
    max_supply: number | null;
    ath: { usd: number | null };
    ath_change_percentage: { usd: number | null };
    ath_date: { usd: string | null };
    atl: { usd: number | null };
    atl_change_percentage: { usd: number | null };
    atl_date: { usd: string | null };
    last_updated: string | null;
  };
}

/** One top DEX pool from the CoinGecko onchain API (network: solana). */
export interface TopPool {
  dex: string;
  pair: string;
  address: string;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  priceUsd: number | null;
  url: string;
}

export type PoolSource = "coingecko-onchain" | "geckoterminal" | "none";

export interface TokenPoolsResult {
  pools: TopPool[];
  available: boolean;
  source: PoolSource;
}

/** Numeric fields arrive as numbers from the CoinGecko onchain API and as
 *  strings from GeckoTerminal. Accept both. */
function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Parse `included` pools from either the CoinGecko onchain API or the
 * GeckoTerminal API (same JSON:API shape). Exported for unit tests.
 */
export function parseOnchainPools(data: {
  included?: Array<{
    type?: string;
    attributes?: Record<string, unknown>;
    relationships?: { dex?: { data?: { id?: string } } };
  }>;
}): TopPool[] {
  const pools: TopPool[] = [];
  for (const item of data.included ?? []) {
    if (item.type !== "pool") continue;
    const a = item.attributes ?? {};
    const volume = (a.volume_usd as Record<string, unknown> | undefined)?.h24;
    const dex =
      item.relationships?.dex?.data?.id ??
      (typeof a.dex_id === "string" ? a.dex_id : "unknown");
    pools.push({
      dex,
      pair: typeof a.name === "string" ? a.name : "unknown pair",
      address: typeof a.address === "string" ? a.address : "",
      liquidityUsd: asNumber(a.reserve_in_usd),
      volume24hUsd: asNumber(volume),
      priceUsd: asNumber(a.token_price_usd),
      url:
        typeof a.address === "string"
          ? `https://www.geckoterminal.com/solana/pools/${a.address}`
          : "",
    });
  }
  pools.sort((x, y) => (y.liquidityUsd ?? 0) - (x.liquidityUsd ?? 0));
  return pools.slice(0, 3);
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class CoinGeckoClient {
  private cfg: ScoutConfig;

  constructor(cfg: ScoutConfig) {
    this.cfg = cfg;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.cfg.apiKey) headers[this.cfg.apiHeader] = this.cfg.apiKey;
    return headers;
  }

  private async getJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(`${this.cfg.baseUrl}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

    let lastError: Error | undefined;
    for (let attempt = 0; attempt < 4; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, {
          headers: this.headers(),
          signal: AbortSignal.timeout(this.cfg.timeoutMs),
        });
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        await sleep(500 * (attempt + 1));
        continue;
      }
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get("retry-after") ?? 5);
        lastError = new CoinGeckoError(429, `rate limited by CoinGecko (retry-after ${retryAfter}s)`);
        await sleep(Math.min(60, Number.isFinite(retryAfter) ? retryAfter : 5) * 1000);
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        throw new ApiKeyError(
          res.status,
          `CoinGecko rejected the request (HTTP ${res.status}). ` +
            `Check COINGECKO_API_KEY and COINGECKO_API_BASE_URL — the Analyst key is a Pro key and belongs on ${"https://pro-api.coingecko.com/api/v3"}.`,
        );
      }
      if (!res.ok) {
        throw new CoinGeckoError(res.status, `CoinGecko request failed (HTTP ${res.status}) for ${path}`);
      }
      return (await res.json()) as T;
    }
    throw lastError ?? new CoinGeckoError(0, `CoinGecko request failed for ${path}`);
  }

  /** Solana-ecosystem markets, largest market cap first.
   *  The long tail ($250k-$50M) sits a few pages down: page 1 is majors,
   *  pages 2+ enter the band. Use `order: "market_cap_asc"` only if you
   *  really want the dust (mostly market_cap 0 rows). */
  async markets(perPage = 100, page = 1, order = "market_cap_desc"): Promise<MarketRow[]> {
    return this.getJson<MarketRow[]>("/coins/markets", {
      vs_currency: "usd",
      category: "solana-ecosystem",
      order,
      per_page: String(perPage),
      page: String(page),
      sparkline: "false",
      price_change_percentage: "24h,7d,30d",
    });
  }

  async coin(id: string): Promise<CoinDetail> {
    return this.getJson<CoinDetail>(`/coins/${encodeURIComponent(id)}`, {
      localization: "false",
      tickers: "false",
      market_data: "true",
      community_data: "false",
      developer_data: "false",
      sparkline: "false",
    });
  }

  /**
   * Top Solana DEX pools for a mint address.
   * Primary: CoinGecko onchain API (key-gated — the Analyst key unlocks it).
   * Fallback: GeckoTerminal public API (same data, no key) when the primary
   * rejects the request. Returns `available: false` only if both fail.
   */
  async tokenPools(mint: string): Promise<TokenPoolsResult> {
    try {
      const data = await this.getJson<{
        included?: Array<{
          type?: string;
          attributes?: Record<string, unknown>;
          relationships?: { dex?: { data?: { id?: string } } };
        }>;
      }>(`/onchain/networks/solana/tokens/${encodeURIComponent(mint)}`, {
        include: "top_pools",
      });
      return { pools: parseOnchainPools(data), available: true, source: "coingecko-onchain" };
    } catch (err) {
      if (!(err instanceof ApiKeyError) && !(err instanceof CoinGeckoError && err.status === 404)) {
        throw err;
      }
    }
    try {
      const res = await fetch(
        `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`,
        { headers: { accept: "application/json" }, signal: AbortSignal.timeout(this.cfg.timeoutMs) },
      );
      if (!res.ok) return { pools: [], available: false, source: "none" };
      const data = (await res.json()) as {
        included?: Array<{
          type?: string;
          attributes?: Record<string, unknown>;
          relationships?: { dex?: { data?: { id?: string } } };
        }>;
      };
      return { pools: parseOnchainPools(data), available: true, source: "geckoterminal" };
    } catch {
      return { pools: [], available: false, source: "none" };
    }
  }
}
