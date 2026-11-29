import { beforeEach, describe, expect, it } from "vitest";
import { getWalletSession } from "../lib/auth";

const ADDRESS = "0xAbC0000000000000000000000000000000000001";

function storeWalletSession(provider: string) {
  window.localStorage.setItem("gateway_wallet_address", ADDRESS);
  window.localStorage.setItem("gateway_wallet_email", "");
  window.localStorage.setItem("gateway_wallet_provider", provider);
}

describe("getWalletSession", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("ignores a session written by the removed Privy provider", () => {
    storeWalletSession("privy");

    expect(getWalletSession()).toBeNull();
  });

  it("still reads a session written by AppKit", () => {
    storeWalletSession("appkit");

    expect(getWalletSession()).toEqual({ address: ADDRESS, email: null, provider: "appkit" });
  });
});
