import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseOnchainPools } from "../src/coingecko.ts";

describe("parseOnchainPools", () => {
  it("parses the CoinGecko onchain shape (numeric fields, dex_id attribute)", () => {
    const pools = parseOnchainPools({
      included: [
        {
          type: "pool",
          attributes: {
            name: "AAA / USDC",
            address: "PoolAddr1",
            dex_id: "raydium",
            reserve_in_usd: 100000,
            volume_usd: { h24: 50000 },
            token_price_usd: 0.5,
          },
        },
        {
          type: "pool",
          attributes: {
            name: "AAA / SOL",
            address: "PoolAddr2",
            dex_id: "orca",
            reserve_in_usd: 200000,
            volume_usd: { h24: 10000 },
            token_price_usd: 0.5,
          },
        },
        { type: "token", attributes: { name: "not a pool" } },
      ],
    });
    // Sorted by liquidity desc, top 3, non-pool entries skipped.
    assert.equal(pools.length, 2);
    assert.equal(pools[0].dex, "orca");
    assert.equal(pools[0].liquidityUsd, 200000);
    assert.equal(pools[1].dex, "raydium");
    assert.equal(pools[1].url, "https://www.geckoterminal.com/solana/pools/PoolAddr1");
  });

  it("parses the GeckoTerminal shape (string numerics, dex in relationships)", () => {
    const pools = parseOnchainPools({
      included: [
        {
          type: "pool",
          attributes: {
            name: "AAA / USDC",
            address: "PoolAddr3",
            reserve_in_usd: "15757.7581",
            volume_usd: { h24: "816.85" },
            token_price_usd: "0.01508979",
          },
          relationships: { dex: { data: { id: "meteora" } } },
        },
      ],
    });
    assert.equal(pools.length, 1);
    assert.equal(pools[0].dex, "meteora");
    assert.equal(pools[0].liquidityUsd, 15757.7581);
    assert.equal(pools[0].volume24hUsd, 816.85);
    assert.equal(pools[0].priceUsd, 0.01508979);
  });

  it("returns [] when nothing is included", () => {
    assert.deepEqual(parseOnchainPools({}), []);
    assert.deepEqual(parseOnchainPools({ included: [] }), []);
  });
});
