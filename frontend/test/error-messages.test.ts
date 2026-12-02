import {describe, expect, it} from "vitest";
import {WalletError, describeWalletError} from "../lib/wallet";
import {describeContractError} from "../lib/escrow";

describe("describeWalletError", () => {
  it("maps a rejected prompt", () => {
    expect(describeWalletError({code: 4001})).toBe("You rejected the request in your wallet.");
  });

  it("keeps a WalletError's own message", () => {
    expect(describeWalletError(new WalletError("Your wallet is locked or disconnected."))).toBe(
      "Your wallet is locked or disconnected."
    );
  });

  it("does not surface an unknown raw message", () => {
    const message = describeWalletError(new Error("could not coalesce error"));
    expect(message).not.toContain("coalesce");
    expect(message).toContain("wallet request failed");
  });
});

describe("describeContractError", () => {
  it("maps wallet-layer failures before contract decoding", () => {
    expect(describeContractError({code: 4001})).toBe("You rejected the request in your wallet.");
    expect(describeContractError(new WalletError("Your wallet is locked or disconnected."))).toBe(
      "Your wallet is locked or disconnected."
    );
  });

  it("maps ethers failure codes", () => {
    expect(describeContractError({code: "ACTION_REJECTED"})).toBe(
      "You rejected the request in your wallet."
    );
    expect(describeContractError({code: "INSUFFICIENT_FUNDS"})).toContain(
      "enough native gas token"
    );
    expect(describeContractError({code: "NETWORK_ERROR"})).toContain("Polygon Amoy");
  });

  it("does not surface an unknown raw message", () => {
    const message = describeContractError(new Error("could not coalesce error"));
    expect(message).not.toContain("coalesce");
    expect(message).toContain("could not be completed");
  });
});
