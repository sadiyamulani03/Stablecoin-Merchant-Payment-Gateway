import {describe, it, expect, vi, beforeEach} from "vitest";
import {Wallet} from "ethers";

const store = vi.hoisted(() => {
  const nonces = new Map<string, {nonce: string; address: string; expiresAt: Date; usedAt: Date | null}>();
  return {
    nonces,
    prisma: {
      siweNonce: {
        create: vi.fn(async ({data}: any) => {
          nonces.set(data.nonce, {...data, usedAt: null});
          return data;
        }),
        updateMany: vi.fn(async ({where, data}: any) => {
          const entry = nonces.get(where.nonce);
          if (
            !entry ||
            entry.address !== where.address ||
            entry.usedAt !== null ||
            entry.expiresAt.getTime() <= Date.now()
          ) {
            return {count: 0};
          }
          entry.usedAt = data.usedAt;
          return {count: 1};
        }),
      },
    },
  };
});

vi.mock("../src/lib/prisma.js", () => ({
  prisma: store.prisma,
  isDbConnected: () => true,
  connectDb: vi.fn(),
  disconnectDb: vi.fn(),
}));

import {buildSiweMessage, issueNonce, parseSiweMessage, verifySiwe} from "../src/services/siwe.js";

const DOMAIN = "localhost:3000";
const wallet = Wallet.createRandom();

async function signIn(overrides: {domain?: string; nonce?: string; issuedAt?: string} = {}) {
  const issued = await issueNonce(wallet.address);
  const message = buildSiweMessage({
    domain: overrides.domain ?? DOMAIN,
    address: wallet.address,
    uri: `http://${overrides.domain ?? DOMAIN}`,
    chainId: 80002,
    nonce: overrides.nonce ?? issued.nonce,
    issuedAt: overrides.issuedAt,
  });
  const signature = await wallet.signMessage(message);
  return {message, signature};
}

beforeEach(() => {
  store.nonces.clear();
  vi.clearAllMocks();
});

describe("SIWE", () => {
  it("round-trips a message through parse", () => {
    const message = buildSiweMessage({
      domain: DOMAIN,
      address: wallet.address,
      uri: "http://localhost:3000",
      chainId: 80002,
      nonce: "abcd1234efgh",
    });
    const fields = parseSiweMessage(message);
    expect(fields.domain).toBe(DOMAIN);
    expect(fields.address).toBe(wallet.address);
    expect(fields.chainId).toBe(80002);
    expect(fields.nonce).toBe("abcd1234efgh");
  });

  it("verifies a valid signature and returns the checksummed address", async () => {
    const {message, signature} = await signIn();
    const result = await verifySiwe({message, signature, expectedDomain: DOMAIN});
    expect(result.address).toBe(wallet.address);
  });

  it("rejects a replayed nonce", async () => {
    const {message, signature} = await signIn();
    await verifySiwe({message, signature, expectedDomain: DOMAIN});
    await expect(verifySiwe({message, signature, expectedDomain: DOMAIN})).rejects.toThrow(/nonce/);
  });

  it("rejects a domain bound to another site", async () => {
    const {message, signature} = await signIn({domain: "evil.example"});
    await expect(verifySiwe({message, signature, expectedDomain: DOMAIN})).rejects.toThrow(/domain/);
  });

  it("rejects an unknown nonce", async () => {
    const {message, signature} = await signIn({nonce: "deadbeefdeadbeef"});
    await expect(verifySiwe({message, signature, expectedDomain: DOMAIN})).rejects.toThrow(/nonce/);
  });

  it("rejects a stale issued-at time", async () => {
    const {message, signature} = await signIn({issuedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString()});
    await expect(verifySiwe({message, signature, expectedDomain: DOMAIN})).rejects.toThrow(/expired/);
  });

  it("rejects a signature from a different wallet", async () => {
    const issued = await issueNonce(wallet.address);
    const message = buildSiweMessage({
      domain: DOMAIN,
      address: wallet.address,
      uri: `http://${DOMAIN}`,
      chainId: 80002,
      nonce: issued.nonce,
    });
    const signature = await Wallet.createRandom().signMessage(message);
    await expect(verifySiwe({message, signature, expectedDomain: DOMAIN})).rejects.toThrow(/Signature/);
  });

  it("rejects a chain outside the allowlist", async () => {
    const issued = await issueNonce(wallet.address);
    const message = buildSiweMessage({
      domain: DOMAIN,
      address: wallet.address,
      uri: `http://${DOMAIN}`,
      chainId: 1,
      nonce: issued.nonce,
    });
    const signature = await wallet.signMessage(message);
    await expect(verifySiwe({message, signature, expectedDomain: DOMAIN})).rejects.toThrow(/not supported/);
  });

  it("rejects malformed messages", () => {
    expect(() => parseSiweMessage("hello")).toThrow(/EIP-4361/);
  });
});
