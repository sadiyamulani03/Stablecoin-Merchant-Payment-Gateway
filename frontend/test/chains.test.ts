import {describe, it, expect} from "vitest";
import {CHAIN_KEYS, DEFAULT_CHAIN, DEPLOYMENTS, NETWORKS, getChain} from "../lib/config";

describe("frontend chain configuration", () => {
  it("keeps Polygon Amoy as the primary chain", () => {
    expect(DEFAULT_CHAIN).toBe("polygon-amoy");
    expect(NETWORKS["polygon-amoy"].chainId).toBe(80002);
  });

  it("derives the allowlist from deployments, not from a hardcoded single chain", () => {
    expect(CHAIN_KEYS).toContain("polygon-amoy");
    expect(CHAIN_KEYS).toContain("ethereum-sepolia");
  });

  it("resolves a chain by key or chain id and falls back to the default", () => {
    expect(getChain("polygon-amoy")).toBe("polygon-amoy");
    expect(getChain("80002")).toBe("polygon-amoy");
    expect(getChain("nope")).toBe(DEFAULT_CHAIN);
  });

  it("exposes the deployed escrow and token from deployments/80002.json", () => {
    expect(DEPLOYMENTS[DEFAULT_CHAIN].escrow).toBe("0x5FCeCa6BF91E6b6db9c5F6602C1019132ac6e0aA");
    expect(DEPLOYMENTS[DEFAULT_CHAIN].token).toBe("0x06289D9c452369abcb9bc1b5D6Adf80982C5679C");
  });

  it("uses a working public RPC and the matching explorer", () => {
    expect(NETWORKS[DEFAULT_CHAIN].rpc).toContain("polygon-amoy");
    expect(NETWORKS[DEFAULT_CHAIN].explorer).toBe("https://amoy.polygonscan.com");
  });
});
