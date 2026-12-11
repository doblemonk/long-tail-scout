import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fmtNum, fmtPct, fmtPrice, fmtUsd, fmtUsdCompact, table } from "../src/render.ts";

describe("formatting", () => {
  it("compacts USD values", () => {
    assert.equal(fmtUsdCompact(1_234_567), "$1.23M");
    assert.equal(fmtUsdCompact(456), "$456");
    assert.equal(fmtUsdCompact(2_500_000_000), "$2.50B");
    assert.equal(fmtUsdCompact(12_300), "$12.3K");
    assert.equal(fmtUsdCompact(null), "n/a");
  });

  it("formats full USD", () => {
    assert.equal(fmtUsd(1_234_567), "$1,234,567");
    assert.equal(fmtUsd(undefined), "n/a");
  });

  it("adapts price precision", () => {
    assert.equal(fmtPrice(123.456), "$123.46");
    assert.equal(fmtPrice(0.42), "$0.420000");
    assert.equal(fmtPrice(0.00001234), "$0.0000123");
    assert.equal(fmtPrice(null), "n/a");
  });

  it("signs percentages", () => {
    assert.equal(fmtPct(5.25), "+5.25%");
    assert.equal(fmtPct(-12.4), "-12.40%");
    assert.equal(fmtPct(null), "n/a");
  });

  it("formats counts", () => {
    assert.equal(fmtNum(1_234_567), "1,234,567");
  });

  it("renders a fixed-width table", () => {
    const out = table(["A", "BB"], [["1", "x"], ["22", "yy"]]);
    const lines = out.split("\n");
    assert.equal(lines[0], "A   BB");
    assert.equal(lines[1], "--  --");
    assert.equal(lines[2], "1   x");
    assert.equal(lines[3], "22  yy");
  });
});
