// Brief: deep research note for ONE token. Every figure names its CoinGecko
// field; missing data is shown as "n/a", never invented. The verdict is a
// deterministic rule-based summary of the same numbers, not a prediction.
import type { CoinDetail, CoinGeckoClient, MarketRow, PoolSource, TokenPoolsResult, TopPool } from "./coingecko.ts";
import { describeConfig } from "./config.ts";
import type { ScoutConfig } from "./config.ts";
import { scoreToken, type ScoreBreakdown } from "./score.ts";
import { fmtNum, fmtPct, fmtPrice, fmtUsd, fmtUsdCompact } from "./render.ts";

export interface Brief {
  coinId: string;
  name: string;
  symbol: string;
  solanaMint: string | null;
  homepage: string | null;
  generatedAt: string;
  config: string;
  price: number | null;
  marketCap: number | null;
  fdv: number | null;
  volume24h: number | null;
  high24h: number | null;
  low24h: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  ath: number | null;
  athChangePct: number | null;
  athDate: string | null;
  atl: number | null;
  atlChangePct: number | null;
  atlDate: string | null;
  lastUpdated: string | null;
  score: ScoreBreakdown;
  pools: TopPool[];
  poolsAvailable: boolean;
  poolsSource: PoolSource;
  verdict: string;
  sources: string[];
}

/** Build a markets-shaped row from /coins/{id} market_data for scoring. */
function detailToMarketRow(detail: CoinDetail): MarketRow {
  const md = detail.market_data;
  return {
    id: detail.id,
    symbol: detail.symbol,
    name: detail.name,
    current_price: md.current_price.usd,
    market_cap: md.market_cap.usd,
    market_cap_rank: null,
    fully_diluted_valuation: md.fully_diluted_valuation.usd,
    total_volume: md.total_volume.usd,
    high_24h: md.high_24h.usd,
    low_24h: md.low_24h.usd,
    price_change_percentage_24h: md.price_change_percentage_24h,
    price_change_percentage_7d_in_currency: md.price_change_percentage_7d,
    price_change_percentage_30d_in_currency: md.price_change_percentage_30d,
    circulating_supply: md.circulating_supply,
    total_supply: md.total_supply,
    max_supply: md.max_supply,
    ath: md.ath.usd,
    ath_change_percentage: md.ath_change_percentage.usd,
    ath_date: md.ath_date.usd,
    atl: md.atl.usd,
    atl_change_percentage: md.atl_change_percentage.usd,
    atl_date: md.atl_date.usd,
    last_updated: md.last_updated,
  };
}

function verdictFor(b: Omit<Brief, "verdict" | "sources">): string {
  const parts: string[] = [];
  const s = b.score;
  if (s.total >= 60) parts.push(`Scores ${s.total}/100 — the strongest long-tail signal in this scan.`);
  else if (s.total >= 40) parts.push(`Scores ${s.total}/100 — a mid-pack long-tail candidate.`);
  else parts.push(`Scores ${s.total}/100 — a weak long-tail signal on these rules.`);

  if (b.change24h !== null && b.change24h > 0 && b.change7d !== null && b.change7d > 0) {
    parts.push(`Momentum is positive on both 24h (${fmtPct(b.change24h)}) and 7d (${fmtPct(b.change7d)}).`);
  } else if (b.change24h !== null && b.change24h < -5) {
    parts.push(`Short-term momentum is negative (${fmtPct(b.change24h)} in 24h) — wait for the tape to turn.`);
  }
  if (b.volume24h !== null && b.marketCap !== null && b.marketCap > 0) {
    const turnover = b.volume24h / b.marketCap;
    if (turnover >= 0.5) parts.push(`Turnover is very high (${(turnover * 100).toFixed(0)}% of market cap traded in 24h) — attention is real, but so is the churn.`);
    else if (turnover < 0.05) parts.push(`Turnover is thin (${(turnover * 100).toFixed(1)}% of market cap in 24h) — entries and exits may move the price.`);
  }
  if (b.athChangePct !== null && b.athChangePct <= -90) {
    parts.push(`Still ${fmtPct(b.athChangePct)} below its all-time high — a recovery story, not a breakout story.`);
  }
  if (b.pools.length > 0) {
    const top = b.pools[0];
    parts.push(`Deepest Solana pool: ${top.pair} on ${top.dex} (${fmtUsdCompact(top.liquidityUsd)} liquidity).`);
  } else if (!b.poolsAvailable) {
    parts.push("Pool data was unavailable for this check — liquidity could not be verified.");
  }
  parts.push("Research signal only, not financial advice. Verify before acting.");
  return parts.join(" ");
}

export async function buildBrief(
  client: CoinGeckoClient,
  cfg: ScoutConfig,
  coinId: string,
  detailOverride?: CoinDetail,
  poolsOverride?: TokenPoolsResult,
): Promise<Brief> {
  const detail = detailOverride ?? (await client.coin(coinId));
  const md = detail.market_data;
  const mint = detail.platforms["solana"] ?? null;
  const poolsRes =
    poolsOverride ?? (mint ? await client.tokenPools(mint) : { pools: [], available: false, source: "none" as const });

  const partial: Omit<Brief, "verdict" | "sources"> = {
    coinId: detail.id,
    name: detail.name,
    symbol: detail.symbol.toUpperCase(),
    solanaMint: mint,
    homepage: detail.links.homepage[0] ?? null,
    generatedAt: new Date().toISOString(),
    config: describeConfig(cfg),
    price: md.current_price.usd,
    marketCap: md.market_cap.usd,
    fdv: md.fully_diluted_valuation.usd,
    volume24h: md.total_volume.usd,
    high24h: md.high_24h.usd,
    low24h: md.low_24h.usd,
    change24h: md.price_change_percentage_24h,
    change7d: md.price_change_percentage_7d,
    change30d: md.price_change_percentage_30d,
    circulatingSupply: md.circulating_supply,
    totalSupply: md.total_supply,
    maxSupply: md.max_supply,
    ath: md.ath.usd,
    athChangePct: md.ath_change_percentage.usd,
    athDate: md.ath_date.usd,
    atl: md.atl.usd,
    atlChangePct: md.atl_change_percentage.usd,
    atlDate: md.atl_date.usd,
    lastUpdated: md.last_updated,
    score: scoreToken(detailToMarketRow(detail)),
    pools: poolsRes.pools,
    poolsAvailable: poolsRes.available,
    poolsSource: poolsRes.source,
  };
  const poolsSourceText =
    poolsRes.source === "coingecko-onchain"
      ? "GET /onchain/networks/solana/tokens/{mint}?include=top_pools (CoinGecko onchain)"
      : poolsRes.source === "geckoterminal"
        ? "GeckoTerminal public API /networks/solana/tokens/{mint}?include=top_pools (CoinGecko onchain data, no key)"
        : "pool lookup (both providers failed)";
  const sources = [
    `GET /coins/${detail.id} (CoinGecko) — market_data, fetched ${partial.generatedAt}`,
    mint
      ? `${poolsSourceText} — pools ${poolsRes.available ? "returned" : "unavailable"}`
      : "No Solana mint address on record — pool lookup skipped",
  ];
  return { ...partial, verdict: verdictFor(partial), sources };
}

export function renderBriefMarkdown(b: Brief): string {
  const lines: string[] = [];
  lines.push(`# Research brief: ${b.name} (${b.symbol})`);
  lines.push("");
  lines.push(`Generated ${b.generatedAt} — ${b.config}. All figures from CoinGecko.`);
  lines.push("");
  lines.push(`**Score: ${b.score.total}/100** (momentum 24h ${b.score.momentum24}/25, 7d ${b.score.momentum7d}/20, turnover ${b.score.turnover}/25, volume ${b.score.volume}/15, recovery ${b.score.recovery}/15).`);
  if (b.score.flags.length > 0) lines.push(`Data notes: ${b.score.flags.join("; ")}.`);
  lines.push("");
  lines.push("## Market snapshot");
  lines.push("");
  lines.push(`| Field | Value |`);
  lines.push(`| --- | --- |`);
  lines.push(`| Price | ${fmtPrice(b.price)} |`);
  lines.push(`| Market cap | ${fmtUsd(b.marketCap)} |`);
  lines.push(`| Fully diluted valuation | ${fmtUsd(b.fdv)} |`);
  lines.push(`| 24h volume | ${fmtUsd(b.volume24h)} |`);
  lines.push(`| 24h range | ${fmtPrice(b.low24h)} – ${fmtPrice(b.high24h)} |`);
  lines.push(`| Change 24h / 7d / 30d | ${fmtPct(b.change24h)} / ${fmtPct(b.change7d)} / ${fmtPct(b.change30d)} |`);
  lines.push(`| Circulating / total / max supply | ${fmtNum(b.circulatingSupply)} / ${fmtNum(b.totalSupply)} / ${fmtNum(b.maxSupply)} |`);
  lines.push(`| ATH | ${fmtPrice(b.ath)} (${fmtPct(b.athChangePct)}, ${b.athDate ?? "n/a"}) |`);
  lines.push(`| ATL | ${fmtPrice(b.atl)} (${fmtPct(b.atlChangePct)}, ${b.atlDate ?? "n/a"}) |`);
  lines.push(`| Last updated (CoinGecko) | ${b.lastUpdated ?? "n/a"} |`);
  lines.push("");
  lines.push("## Solana");
  lines.push("");
  lines.push(`- Mint: \`${b.solanaMint ?? "n/a"}\``);
  if (b.solanaMint) lines.push(`- Solscan: https://solscan.io/token/${b.solanaMint}`);
  if (b.homepage) lines.push(`- Homepage: ${b.homepage}`);
  lines.push(`- CoinGecko: https://www.coingecko.com/en/coins/${b.coinId}`);
  lines.push("");
  lines.push("## Top Solana DEX pools");
  lines.push("");
  if (b.pools.length > 0) {
    for (const p of b.pools) {
      lines.push(`- **${p.pair}** (${p.dex}) — liquidity ${fmtUsdCompact(p.liquidityUsd)}, 24h volume ${fmtUsdCompact(p.volume24hUsd)}, price ${fmtPrice(p.priceUsd)} — ${p.url}`);
    }
  } else {
    lines.push(b.poolsAvailable ? "- No pools returned." : "- Pool data unavailable for this check.");
  }
  lines.push("");
  lines.push("## Verdict");
  lines.push("");
  lines.push(b.verdict);
  lines.push("");
  lines.push("## Sources");
  lines.push("");
  for (const s of b.sources) lines.push(`- ${s}`);
  lines.push("");
  lines.push("_Research signal only, not financial advice. Figures are only as fresh as the CoinGecko fetch above._");
  return lines.join("\n");
}

export function renderBriefTerminal(b: Brief): string {
  const lines: string[] = [];
  lines.push(`── Research brief: ${b.name} (${b.symbol}) ──────────────────────────`);
  lines.push(`Score ${b.score.total}/100  |  price ${fmtPrice(b.price)}  |  mcap ${fmtUsdCompact(b.marketCap)}  |  24h vol ${fmtUsdCompact(b.volume24h)}`);
  lines.push(`24h ${fmtPct(b.change24h)}  |  7d ${fmtPct(b.change7d)}  |  30d ${fmtPct(b.change30d)}  |  ATH ${fmtPct(b.athChangePct)} (${b.athDate ?? "n/a"})`);
  lines.push(`Mint: ${b.solanaMint ?? "n/a"}`);
  if (b.pools.length > 0) {
    lines.push("Top pools (Solana):");
    for (const p of b.pools) {
      lines.push(`  - ${p.pair} (${p.dex}): liq ${fmtUsdCompact(p.liquidityUsd)}, 24h vol ${fmtUsdCompact(p.volume24hUsd)}`);
    }
  } else {
    lines.push("Top pools: unavailable for this check.");
  }
  lines.push(`Verdict: ${b.verdict}`);
  lines.push(`Sources: ${b.sources.join(" ; ")}`);
  return lines.join("\n");
}
