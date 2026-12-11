// Long-tail filter + deterministic 0-100 score.
// Every input is a CoinGecko field; every component is documented so a reader
// can recompute the score from the same API response. No LLM, no guessing.
import type { MarketRow } from "./coingecko.ts";

/** What counts as "long tail" for this scout. */
export const LONG_TAIL = {
  /** Minimum market cap: below this the data is usually a stub (mcap 0). */
  minMcapUsd: 250_000,
  /** Maximum market cap: above this it is no longer the long tail. */
  maxMcapUsd: 50_000_000,
  /** Minimum 24h volume: below this there is barely a market to research. */
  minVolume24hUsd: 5_000,
} as const;

/**
 * Pegged assets and wrapped majors. They are not the long tail and would
 * dominate any volume-based ranking. Matched on CoinGecko coin id.
 */
export const DENYLIST_IDS = new Set([
  "tether",
  "usd-coin",
  "dai",
  "frax",
  "true-usd",
  "usdd",
  "liquity-usd",
  "paypal-usd",
  "first-digital-usd",
  "wrapped-bitcoin",
  "coinbase-wrapped-btc",
  "weth",
  "wrapped-solana",
  "solana",
  "bitcoin",
  "ethereum",
]);

/**
 * Pegged / wrapped / RWA wrappers that the id denylist misses: stablecoins
 * ("...-stablecoin"), tokenized stocks ("...-xstock") and tokenized ETFs
 * ("...-tokenized"). This scout covers crypto-native long tail only.
 */
export function isPeggedOrWrapped(row: MarketRow): boolean {
  const id = row.id;
  return (
    id.includes("stablecoin") || id.endsWith("-xstock") || id.endsWith("-xstocks") || id.endsWith("-tokenized")
  );
}

export interface ScoreBreakdown {
  /** 0-25: 24h price momentum, -20% -> 0, +20% -> 25. */
  momentum24: number;
  /** 0-20: 7d price momentum, -30% -> 0, +30% -> 20. */
  momentum7d: number;
  /** 0-25: 24h volume / market cap, log scale from 1% to 100% turnover. */
  turnover: number;
  /** 0-15: absolute 24h volume, log scale from $5k to $10M. */
  volume: number;
  /** 0-15: distance below all-time high; 95% down -> 15, at ATH -> 0. */
  recovery: number;
  total: number;
  /** Notes about missing data (a component scored 0 for lack of data). */
  flags: string[];
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
/** Linear map of value from [lo, hi] onto [0, 1], clamped. */
const scale = (value: number, lo: number, hi: number): number =>
  clamp01((value - lo) / (hi - lo));

function num(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function scoreToken(row: MarketRow): ScoreBreakdown {
  const flags: string[] = [];

  const ch24 = num(row.price_change_percentage_24h);
  const momentum24 = ch24 === null ? 0 : scale(ch24, -20, 20) * 25;
  if (ch24 === null) flags.push("no 24h change");

  const ch7d = num(row.price_change_percentage_7d_in_currency);
  const momentum7d = ch7d === null ? 0 : scale(ch7d, -30, 30) * 20;
  if (ch7d === null) flags.push("no 7d change");

  const mcap = num(row.market_cap);
  const volume = num(row.total_volume);
  let turnover = 0;
  if (mcap !== null && mcap > 0 && volume !== null) {
    turnover = scale(Math.log10(volume / mcap), Math.log10(0.01), Math.log10(1)) * 25;
  } else {
    flags.push("no turnover (missing mcap/volume)");
  }

  const volumeScore = volume === null ? 0 : scale(Math.log10(volume), Math.log10(5_000), Math.log10(10_000_000)) * 15;
  if (volume === null) flags.push("no volume");

  const athCh = num(row.ath_change_percentage);
  const recovery = athCh === null ? 0 : scale(-athCh, 0, 95) * 15;
  if (athCh === null) flags.push("no ATH data");

  const total = momentum24 + momentum7d + turnover + volumeScore + recovery;
  return {
    momentum24: round1(momentum24),
    momentum7d: round1(momentum7d),
    turnover: round1(turnover),
    volume: round1(volumeScore),
    recovery: round1(recovery),
    total: round1(total),
    flags,
  };
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

export interface FilterResult {
  ok: boolean;
  reason?: string;
}

/** Long-tail gate. Returns the reason a token is excluded, when excluded. */
export function isLongTail(row: MarketRow): FilterResult {
  if (DENYLIST_IDS.has(row.id)) return { ok: false, reason: "denylisted (pegged/wrapped/major)" };
  if (isPeggedOrWrapped(row)) return { ok: false, reason: "pegged/RWA wrapper" };
  const price = num(row.current_price);
  if (price === null || price <= 0) return { ok: false, reason: "no price" };
  const mcap = num(row.market_cap);
  if (mcap === null || mcap < LONG_TAIL.minMcapUsd)
    return { ok: false, reason: "mcap below minimum" };
  if (mcap > LONG_TAIL.maxMcapUsd) return { ok: false, reason: "mcap above long-tail cap" };
  const volume = num(row.total_volume);
  if (volume === null || volume < LONG_TAIL.minVolume24hUsd)
    return { ok: false, reason: "volume below minimum" };
  return { ok: true };
}

export interface RankedToken {
  row: MarketRow;
  score: ScoreBreakdown;
}

/** Filter to the long tail, score, and rank highest score first. */
export function rankTokens(rows: MarketRow[]): {
  ranked: RankedToken[];
  excluded: Record<string, number>;
} {
  const ranked: RankedToken[] = [];
  const excluded: Record<string, number> = {};
  for (const row of rows) {
    const check = isLongTail(row);
    if (!check.ok) {
      const reason = check.reason ?? "unknown";
      excluded[reason] = (excluded[reason] ?? 0) + 1;
      continue;
    }
    ranked.push({ row, score: scoreToken(row) });
  }
  ranked.sort((a, b) => {
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    return (b.row.total_volume ?? 0) - (a.row.total_volume ?? 0);
  });
  return { ranked, excluded };
}
