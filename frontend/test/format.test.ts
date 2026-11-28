import { describe, expect, it } from "vitest";
import { formatAmount, formatUnitsSafe, dealStatusMeta, shortenAddress } from "../lib/format";
import { NETWORKS } from "../lib/config";

describe("amount formatting", () => {
  it("formats decimal strings with two decimals", () => {
    expect(formatAmount("25")).toBe("25.00");
    expect(formatAmount("1250.5")).toBe("1,250.50");
  });

  it("falls back to zero for missing or invalid values", () => {
    expect(formatAmount(undefined)).toBe("0.00");
    expect(formatAmount("not-a-number")).toBe("0.00");
  });
});

describe("deal status mapping", () => {
  it("maps escrow deal status codes", () => {
    expect(dealStatusMeta(0).label).toBe("Unfunded");
    expect(dealStatusMeta(1).label).toBe("Funded");
    expect(dealStatusMeta(2).label).toBe("Shipped");
    expect(dealStatusMeta(3).label).toBe("Approved");
    expect(dealStatusMeta(4).label).toBe("Claimed");
    expect(dealStatusMeta(5).label).toBe("Reclaimed");
    expect(dealStatusMeta(6).label).toBe("Disputed");
    expect(dealStatusMeta(7).label).toBe("Resolved");
    expect(dealStatusMeta(8).label).toBe("Cancelled");
    expect(dealStatusMeta(9).label).toBe("Unknown");
    expect(dealStatusMeta(null).label).toBe("Not found");
    expect(dealStatusMeta("unknown").label).toBe("Unknown");
  });

  it("assigns a tone for each deal status", () => {
    expect(dealStatusMeta(0).tone).toBe("pending");
    expect(dealStatusMeta(1).tone).toBe("success");
    expect(dealStatusMeta(2).tone).toBe("info");
    expect(dealStatusMeta(6).tone).toBe("danger");
    expect(dealStatusMeta(8).tone).toBe("neutral");
  });
});

describe("address helpers", () => {
  it("shortens long addresses and keeps short values intact", () => {
    expect(shortenAddress("0x1234567890abcdef1234567890abcdef12345678")).toBe("0x1234…345678");
    expect(shortenAddress("0xabc")).toBe("0xabc");
    expect(shortenAddress(null)).toBe("—");
  });
});

describe("network configuration", () => {
  it("keeps the supported chain with the expected id", () => {
    expect(NETWORKS["polygon-amoy"].chainId).toBe(80002);
  });
});
