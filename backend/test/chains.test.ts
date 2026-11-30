import {describe, it, expect} from "vitest";
import fs from "node:fs";
import {CHAINS, DEFAULT_CHAIN_KEY, defaultChain, getChain} from "../src/config/chains.js";

describe("chain configuration", () => {
  it("keeps Polygon Amoy as the primary chain", () => {
    expect(DEFAULT_CHAIN_KEY).toBe("polygon-amoy");
    expect(defaultChain().chainId).toBe(80002);
  });

  it("allows Sepolia as an optional chain instead of hardcoding a single network", () => {
    expect(Object.values(CHAINS).map((c) => c.chainId)).toContain(11155111);
  });

  it("resolves by key and by chain id", () => {
    expect(getChain("polygon-amoy").chainId).toBe(80002);
    expect(getChain("80002").key).toBe("polygon-amoy");
    expect(getChain(80002).key).toBe("polygon-amoy");
  });

  it("rejects networks outside the allowlist", () => {
    expect(() => getChain("polygon-mainnet")).toThrow(/Unsupported chain/);
    expect(() => getChain(1)).toThrow(/Unsupported chain/);
  });

  it("reads addresses from deployments/<chainId>.json", () => {
    const file = JSON.parse(fs.readFileSync(new URL("../../deployments/80002.json", import.meta.url), "utf8"));
    expect(CHAINS["polygon-amoy"].escrowAddress.toLowerCase()).toBe(file.escrow.address.toLowerCase());
    expect(CHAINS["polygon-amoy"].tokenAddress.toLowerCase()).toBe(file.token.address.toLowerCase());
    expect(CHAINS["polygon-amoy"].startBlock).toBe(file.escrow.blockNumber);
  });

  it("never exposes a signing key on a chain config", () => {
    for (const chain of Object.values(CHAINS)) {
      expect(Object.keys(chain)).not.toContain("privateKey");
    }
  });
});
