import {describe, expect, it} from "vitest";
import {AbiCoder, ZeroHash, id, type ContractRunner} from "ethers";
import {
  approveDeal,
  approveTokenForDeal,
  cancelUnfunded,
  claimAfterDeadline,
  describeContractError,
  disputeDeal,
  fundDeal,
  markShipped,
  mintTestTokens,
  reclaimIfNotShipped,
  resolveDispute,
  resolveTimeout
} from "../lib/escrow";
import {DEFAULT_CHAIN, DEPLOYMENTS} from "../lib/config";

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

async function expectFriendlyRejection(write: (runner: ContractRunner) => Promise<unknown>, runner: () => ContractRunner) {
  let failure: unknown;
  try {
    await write(runner());
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeDefined();
  const message = describeContractError(failure);
  expect(message).toBe("You rejected the request in your wallet.");
  expect(message).not.toContain("user rejected action");
}

describe("a rejected wallet signature", () => {
  it.each(WRITES)("shows the friendly message for %s", async (_name, write) => {
    await expectFriendlyRejection(write, rejectingRunner);
  });
});

const selector = (signature: string) => id(signature).slice(0, 10);
const coder = AbiCoder.defaultAbiCoder();

/// Counts the transactions the wallet was actually asked to send, so a test cannot pass on a read
/// that failed before the write was ever attempted.
let sends = 0;

/// The two-step fund flow and the faucet read state before they write, so this runner answers the
/// reads and then refuses the transaction, the way a wallet does when the prompt is dismissed.
function tokenRunner(): ContractRunner {
  sends = 0;
  const deal = coder.encode(
    [
      "address",
      "address",
      "address",
      "address",
      "uint96",
      "uint16",
      "uint64",
      "uint64",
      "uint64",
      "uint64",
      "uint16",
      "bool",
      "bool",
      "uint8",
      "bytes32"
    ],
    [
      ACCOUNT,
      `0x${"33".repeat(20)}`,
      `0x${"44".repeat(20)}`,
      `0x${"55".repeat(20)}`,
      BigInt(1_250_000000),
      75,
      BigInt(Math.floor(Date.now() / 1000) + 86_400 * 30),
      BigInt(86_400 * 7),
      BigInt(0),
      BigInt(0),
      0,
      false,
      false,
      0,
      ZeroHash
    ]
  );

  return {
    getAddress: async () => ACCOUNT,
    call: async (tx: {data?: string}) => {
      const data = tx.data ?? "";
      if (data.startsWith(selector("getDeal(bytes32)"))) return deal;
      if (data.startsWith(selector("allowance(address,address)"))) return coder.encode(["uint256"], [BigInt(0)]);
      if (data.startsWith(selector("decimals()"))) return coder.encode(["uint8"], [6]);
      throw rejection();
    },
    estimateGas: async () => BigInt(60_000),
    sendTransaction: async () => {
      sends += 1;
      throw rejection();
    },
    provider: null,
    connect: () => tokenRunner()
  } as unknown as ContractRunner;
}

describe("a rejected wallet signature on token writes", () => {
  it("shows the friendly message for the approve step of the two-step fund flow", async () => {
    expect(DEPLOYMENTS[DEFAULT_CHAIN].token).not.toBe("");
    await expectFriendlyRejection(
      (runner) => approveTokenForDeal(runner as never, DEFAULT_CHAIN, DEAL_ID),
      tokenRunner
    );
    expect(sends).toBe(1);
  });

  it("shows the friendly message for the test faucet mint", async () => {
    await expectFriendlyRejection(
      (runner) => mintTestTokens(runner as never, DEFAULT_CHAIN, ACCOUNT, "1000"),
      tokenRunner
    );
    expect(sends).toBe(1);
  });
});
