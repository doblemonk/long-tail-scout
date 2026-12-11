import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeConfig, headerForBaseUrl, loadConfig } from "../src/config.ts";

describe("config", () => {
  it("uses the pro header for pro-api base URLs", () => {
    assert.equal(headerForBaseUrl("https://pro-api.coingecko.com/api/v3"), "x-cg-pro-api-key");
    assert.equal(headerForBaseUrl("https://api.coingecko.com/api/v3"), "x-cg-demo-api-key");
  });

  it("defaults to the public base URL with no key", () => {
    const cfg = loadConfig({ ...process.env, COINGECKO_API_KEY: "", COINGECKO_API_BASE_URL: "" });
    assert.equal(cfg.baseUrl, "https://api.coingecko.com/api/v3");
    assert.equal(cfg.apiKey, undefined);
  });

  it("describes a keyed config without ever printing the key", () => {
    const cfg = loadConfig({
      COINGECKO_API_KEY: "SECRET-KEY-VALUE",
      COINGECKO_API_BASE_URL: "https://pro-api.coingecko.com/api/v3",
    });
    const desc = describeConfig(cfg);
    assert.ok(desc.includes("x-cg-pro-api-key"));
    assert.ok(!desc.includes("SECRET-KEY-VALUE"));
  });
});
