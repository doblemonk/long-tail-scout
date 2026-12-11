import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isLongTail, rankTokens, scoreToken } from "../src/score.ts";
import type { MarketRow } from "../src/coingecko.ts";

const fixtureRows = JSON.parse(
  readFileSync(fileURLToPath(new URL("./fixtures/markets.json", import.meta.url)), "utf8"),
) as MarketRow[];

function baseRow(overrides: Partial<MarketRow> = {}): MarketRow {
  return {
    id: "test-coin",
    symbol: "test",
    name: "Test Coin",
    current_price: 1,
    market_cap: 10_000_000,
    market_cap_rank: null,
    fully_diluted_valuation: 20_000_000,
    total_volume: 500_000,
    high_24h: 1.1,
    low_24h: 0.9,
    price_change_percentage_24h: 0,
    price_change_percentage_7d_in_currency: 0,
    price_change_percentage_30d_in_currency: 0,
    circulating_supply: 10_000_000,
    total_supply: 20_000_000,
    max_supply: 20_000_000,
    ath: 2,
    ath_change_percentage: -50,
    ath_date: "2025-01-01T00:00:00.000Z",
    atl: 0.5,
    atl_change_percentage: 100,
    atl_date: "2025-06-01T00:00:00.000Z",
    last_updated: "2026-12-11T05:00:00.000Z",
    ...overrides,
  };
}

describe("scoreToken", () => {
  it("maps 24h momentum -20% -> 0, 0% -> 12.5, +20% -> 25", () => {
    assert.equal(scoreToken(baseRow({ price_change_percentage_24h: -20 })).momentum24, 0);
    assert.equal(scoreToken(baseRow({ price_change_percentage_24h: 0 })).momentum24, 12.5);
    assert.equal(scoreToken(baseRow({ price_change_percentage_24h: 20 })).momentum24, 25);
    assert.equal(scoreToken(baseRow({ price_change_percentage_24h: 100 })).momentum24, 25);
  });

  it("scores missing change data as 0 and flags it", () => {
    const s = scoreToken(baseRow({ price_change_percentage_24h: null }));
    assert.equal(s.momentum24, 0);
    assert.ok(s.flags.includes("no 24h change"));
  });

  it("maps turnover 1% -> 0, 100% -> 25 (log scale)", () => {
    const at1pct = scoreToken(baseRow({ market_cap: 10_000_000, total_volume: 100_000 }));
    assert.equal(at1pct.turnover, 0);
    const at100pct = scoreToken(baseRow({ market_cap: 10_000_000, total_volume: 10_000_000 }));
    assert.equal(at100pct.turnover, 25);
  });

  it("maps recovery: at ATH -> 0, 95% below ATH -> 15", () => {
    assert.equal(scoreToken(baseRow({ ath_change_percentage: 0 })).recovery, 0);
    assert.equal(scoreToken(baseRow({ ath_change_percentage: -95 })).recovery, 15);
  });

  it("total stays within 0-100", () => {
    const s = scoreToken(baseRow({ price_change_percentage_24h: 100, price_change_percentage_7d_in_currency: 100 }));
    assert.ok(s.total >= 0 && s.total <= 100);
  });
});

describe("isLongTail", () => {
  it("accepts a normal long-tail token", () => {
    assert.equal(isLongTail(baseRow()).ok, true);
  });

  it("rejects denylisted pegged/wrapped/major ids", () => {
    assert.equal(isLongTail(baseRow({ id: "tether" })).ok, false);
    assert.equal(isLongTail(baseRow({ id: "usd-coin" })).ok, false);
    assert.equal(isLongTail(baseRow({ id: "solana" })).ok, false);
  });

  it("rejects market caps outside $250k-$50M", () => {
    assert.equal(isLongTail(baseRow({ market_cap: 249_999 })).ok, false);
    assert.equal(isLongTail(baseRow({ market_cap: 50_000_001 })).ok, false);
    assert.equal(isLongTail(baseRow({ market_cap: 0 })).ok, false);
    assert.equal(isLongTail(baseRow({ market_cap: null })).ok, false);
  });

  it("rejects pegged/RWA wrappers the id list misses", () => {
    assert.equal(isLongTail(baseRow({ id: "zarp-stablecoin" })).ok, false);
    assert.equal(isLongTail(baseRow({ id: "spacex-xstocks" })).ok, false);
    assert.equal(isLongTail(baseRow({ id: "ishares-etf-ondo-tokenized" })).ok, false);
  });

  it("rejects volume below $5k", () => {
    assert.equal(isLongTail(baseRow({ total_volume: 4_999 })).ok, false);
  });
});

describe("rankTokens on the fixture", () => {
  it("ranks alpha > gamma > beta and counts exclusions", () => {
    const { ranked, excluded } = rankTokens(fixtureRows);
    assert.deepEqual(
      ranked.map((t) => t.row.id),
      ["fixture-alpha", "fixture-gamma", "fixture-beta"],
    );
    assert.equal(ranked[0].score.total > ranked[1].score.total, true);
    assert.equal(excluded["denylisted (pegged/wrapped/major)"], 1);
    assert.equal(excluded["mcap above long-tail cap"], 1);
    assert.equal(excluded["mcap below minimum"], 1);
  });
});
