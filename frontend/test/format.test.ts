import {describe, expect, it} from "vitest";
import {
  countdown,
  dealStatusMeta,
  explorerTxUrl,
  formatAmount,
  formatUnitsSafe,
  rolesFor,
  shortenAddress
} from "../lib/format";
import {DEFAULT_CHAIN, NETWORKS} from "../lib/config";

describe("amount formatting", () => {
  it("formats decimal strings with two decimals", () => {
    expect(formatAmount("25")).toBe("25.00");
    expect(formatAmount("1250.5")).toBe("1,250.50");
  });

  it("falls back to zero for missing or invalid values", () => {
    expect(formatAmount(undefined)).toBe("0.00");
    expect(formatAmount("not-a-number")).toBe("0.00");
  });

  it("formats raw base units with the token's own decimals", () => {
    expect(formatUnitsSafe(100_000n, 2)).toBe("1,000.00");
    expect(formatUnitsSafe(1_500_000n, 6)).toBe("1.500000");
  });
});

describe("deal status mapping", () => {
  it("maps the six escrow statuses", () => {
    expect(dealStatusMeta(0).label).toBe("Unfunded");
    expect(dealStatusMeta(1).label).toBe("Funded");
    expect(dealStatusMeta(2).label).toBe("Shipped");
    expect(dealStatusMeta(3).label).toBe("Disputed");
    expect(dealStatusMeta(4).label).toBe("Settled");
    expect(dealStatusMeta(5).label).toBe("Cancelled");
    expect(dealStatusMeta(9).label).toBe("Unknown");
    expect(dealStatusMeta(null).label).toBe("Not found");
  });

  it("assigns a tone for each status", () => {
    expect(dealStatusMeta(0).tone).toBe("pending");
    expect(dealStatusMeta(1).tone).toBe("success");
    expect(dealStatusMeta(2).tone).toBe("info");
    expect(dealStatusMeta(3).tone).toBe("danger");
    expect(dealStatusMeta(5).tone).toBe("neutral");
  });
});

describe("address helpers", () => {
  it("shortens long addresses and keeps short values intact", () => {
    expect(shortenAddress("0x1234567890abcdef1234567890abcdef12345678")).toBe("0x1234…345678");
    expect(shortenAddress("0xabc")).toBe("0xabc");
    expect(shortenAddress(null)).toBe("—");
  });

  it("links transactions on the configured explorer", () => {
    expect(explorerTxUrl(DEFAULT_CHAIN, "0xdead")).toBe(`${NETWORKS[DEFAULT_CHAIN].explorer}/tx/0xdead`);
    expect(explorerTxUrl(DEFAULT_CHAIN, null)).toBeNull();
  });
});

describe("role and countdown helpers", () => {
  const deal = {
    exporter: "0x1111111111111111111111111111111111111111",
    importer: "0x2222222222222222222222222222222222222222",
    arbiter: "0x3333333333333333333333333333333333333333"
  };

  it("detects each role regardless of address casing", () => {
    expect(rolesFor(deal, deal.importer.toUpperCase())).toEqual(["importer"]);
    expect(rolesFor(deal, deal.arbiter)).toEqual(["arbiter"]);
    expect(rolesFor(deal, null)).toEqual([]);
    expect(rolesFor(deal, "0x4444444444444444444444444444444444444444")).toEqual([]);
  });

  it("renders countdowns in days/hours and flags the past", () => {
    const now = 1_800_000_000;
    expect(countdown(now + 2 * 86400 + 3600, now * 1000)).toBe("2d 1h");
    expect(countdown(now + 3600 + 120, now * 1000)).toBe("1h 2m");
    expect(countdown(now - 1, now * 1000)).toBe("passed");
  });
});
