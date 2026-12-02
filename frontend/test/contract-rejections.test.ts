import {describe, expect, it} from "vitest";
import type {ContractRunner} from "ethers";
import {
  approveDeal,
  cancelUnfunded,
  claimAfterDeadline,
  describeContractError,
  disputeDeal,
  fundDeal,
  markShipped,
  reclaimIfNotShipped,
  resolveDispute,
  resolveTimeout
} from "../lib/escrow";
import {DEFAULT_CHAIN} from "../lib/config";

const DEAL_ID = `0x${"ab".repeat(32)}`;
const ACCOUNT = `0x${"22".repeat(20)}`;

/// What MetaMask gives ethers when the user dismisses the signature prompt.
function rejection() {
  return Object.assign(new Error("user rejected action"), {
    code: "ACTION_REJECTED",
    info: {error: {code: 4001}}
  });
}

/// Stands in for a signer whose wallet refuses every transaction it is asked to send.
function rejectingRunner(): ContractRunner {
  return {
    getAddress: async () => ACCOUNT,
    call: async () => {
      throw rejection();
    },
    estimateGas: async () => BigInt(60_000),
    sendTransaction: async () => {
      throw rejection();
    },
    provider: null,
    connect: () => rejectingRunner()
  } as unknown as ContractRunner;
}

const WRITES: [string, (runner: ContractRunner) => Promise<unknown>][] = [
  ["fund", (runner) => fundDeal(runner as never, DEFAULT_CHAIN, DEAL_ID)],
  ["markShipped", (runner) => markShipped(runner as never, DEFAULT_CHAIN, DEAL_ID, "BL-2026-0042")],
  ["approve", (runner) => approveDeal(runner as never, DEFAULT_CHAIN, DEAL_ID)],
  ["cancelUnfunded", (runner) => cancelUnfunded(runner as never, DEFAULT_CHAIN, DEAL_ID)],
  ["dispute", (runner) => disputeDeal(runner as never, DEFAULT_CHAIN, DEAL_ID)],
  ["resolve", (runner) => resolveDispute(runner as never, DEFAULT_CHAIN, DEAL_ID, 5_000)],
  ["resolveTimeout", (runner) => resolveTimeout(runner as never, DEFAULT_CHAIN, DEAL_ID)],
  ["claimAfterDeadline", (runner) => claimAfterDeadline(runner as never, DEFAULT_CHAIN, DEAL_ID)],
  ["reclaimIfNotShipped", (runner) => reclaimIfNotShipped(runner as never, DEFAULT_CHAIN, DEAL_ID)]
];

describe("a rejected wallet signature", () => {
  it.each(WRITES)("shows the friendly message for %s", async (_name, write) => {
    let failure: unknown;
    try {
      await write(rejectingRunner());
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeDefined();
    const message = describeContractError(failure);
    expect(message).toBe("You rejected the request in your wallet.");
    expect(message).not.toContain("user rejected action");
  });
});
