import {describe, expect, it} from "vitest";
import {
  AbiCoder,
  AbstractSigner,
  ZeroHash,
  id,
  type TransactionRequest,
  type TransactionResponse
} from "ethers";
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

const selector = (signature: string) => id(signature).slice(0, 10);
const coder = AbiCoder.defaultAbiCoder();

const getDeal = coder.encode(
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

/// Answers the state reads the two-step fund flow and the faucet make before they write, so their
/// tests reach the transaction instead of failing on a read.
function tokenReads(data: string): string | null {
  if (data.startsWith(selector("getDeal(bytes32)"))) return getDeal;
  if (data.startsWith(selector("allowance(address,address)"))) return coder.encode(["uint256"], [BigInt(0)]);
  if (data.startsWith(selector("decimals()"))) return coder.encode(["uint8"], [6]);
  return null;
}

/// Stands in for a wallet that refuses every transaction it is asked to send. Reads go to the
/// supplied handler, or fail like the write does when the call path has no state to serve.
class RefusingWallet extends AbstractSigner {
  sends = 0;
  readonly #reads: (data: string) => string | null;

  constructor(reads: (data: string) => string | null = () => null) {
    super(null);
    this.#reads = reads;
  }

  override async getAddress(): Promise<string> {
    return ACCOUNT;
  }

  override async signTransaction(): Promise<string> {
    throw rejection();
  }

  override async signMessage(): Promise<string> {
    throw rejection();
  }

  override async signTypedData(): Promise<string> {
    throw rejection();
  }

  override connect(): AbstractSigner {
    return new RefusingWallet(this.#reads);
  }

  async call(tx: TransactionRequest): Promise<string> {
    const read = this.#reads(typeof tx.data === "string" ? tx.data : "");
    if (read !== null) return read;
    throw rejection();
  }

  async estimateGas(): Promise<bigint> {
    return BigInt(60_000);
  }

  override async sendTransaction(): Promise<TransactionResponse> {
    this.sends += 1;
    throw rejection();
  }
}

const tokenWallet = () => new RefusingWallet(tokenReads);

/// Runs the write and asserts it failed with the friendly wording, returning the wallet so a test
/// can also check the transaction was actually attempted.
async function expectFriendlyRejection(
  write: (wallet: RefusingWallet) => Promise<unknown>,
  wallet = new RefusingWallet()
): Promise<RefusingWallet> {
  let failure: unknown;
  try {
    await write(wallet);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeDefined();
  const message = describeContractError(failure);
  expect(message).toBe("You rejected the request in your wallet.");
  expect(message).not.toContain("user rejected action");
  return wallet;
}

const WRITES: [string, (wallet: RefusingWallet) => Promise<unknown>][] = [
  ["fund", (wallet) => fundDeal(wallet, DEFAULT_CHAIN, DEAL_ID)],
  ["markShipped", (wallet) => markShipped(wallet, DEFAULT_CHAIN, DEAL_ID, "BL-2026-0042")],
  ["approve", (wallet) => approveDeal(wallet, DEFAULT_CHAIN, DEAL_ID)],
  ["cancelUnfunded", (wallet) => cancelUnfunded(wallet, DEFAULT_CHAIN, DEAL_ID)],
  ["dispute", (wallet) => disputeDeal(wallet, DEFAULT_CHAIN, DEAL_ID)],
  ["resolve", (wallet) => resolveDispute(wallet, DEFAULT_CHAIN, DEAL_ID, 5_000)],
  ["resolveTimeout", (wallet) => resolveTimeout(wallet, DEFAULT_CHAIN, DEAL_ID)],
  ["claimAfterDeadline", (wallet) => claimAfterDeadline(wallet, DEFAULT_CHAIN, DEAL_ID)],
  ["reclaimIfNotShipped", (wallet) => reclaimIfNotShipped(wallet, DEFAULT_CHAIN, DEAL_ID)]
];

describe("a rejected wallet signature", () => {
  it.each(WRITES)("shows the friendly message for %s", async (_name, write) => {
    await expectFriendlyRejection(write);
  });
});

describe("a rejected wallet signature on token writes", () => {
  it("shows the friendly message for the approve step of the two-step fund flow", async () => {
    expect(DEPLOYMENTS[DEFAULT_CHAIN].token).not.toBe("");
    const wallet = await expectFriendlyRejection(
      (signer) => approveTokenForDeal(signer, DEFAULT_CHAIN, DEAL_ID),
      tokenWallet()
    );
    expect(wallet.sends).toBe(1);
  });

  it("shows the friendly message for the test faucet mint", async () => {
    const wallet = await expectFriendlyRejection(
      (signer) => mintTestTokens(signer, DEFAULT_CHAIN, ACCOUNT, "1000"),
      tokenWallet()
    );
    expect(wallet.sends).toBe(1);
  });
});
