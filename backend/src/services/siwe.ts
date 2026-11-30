import crypto from "node:crypto";
import {getAddress, isAddress, verifyMessage} from "ethers";
import {prisma} from "../lib/prisma.js";
import {CHAINS, DEFAULT_CHAIN_KEY} from "../config/chains.js";

export const NONCE_TTL_MS = 5 * 60 * 1000;
const MAX_MESSAGE_AGE_MS = 10 * 60 * 1000;

export type SiweFields = {
  domain: string;
  address: string;
  statement: string;
  uri: string;
  version: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
};

const SIWE_PATTERN =
  /^(?<domain>[^\s]+) wants you to sign in with your Ethereum account:\n(?<address>0x[a-fA-F0-9]{40})\n\n(?<statement>[\s\S]*?)\n\nURI: (?<uri>.+)\nVersion: (?<version>\d+)\nChain ID: (?<chainId>\d+)\nNonce: (?<nonce>[A-Za-z0-9]{8,64})\nIssued At: (?<issuedAt>[^\n]+)$/;

export function createNonce(): string {
  return crypto.randomBytes(16).toString("hex");
}

export async function issueNonce(address: string): Promise<{nonce: string; expiresAt: Date}> {
  if (!isAddress(address)) throw new Error("Invalid wallet address");
  const nonce = createNonce();
  const expiresAt = new Date(Date.now() + NONCE_TTL_MS);
  await prisma.siweNonce.create({data: {nonce, address: getAddress(address).toLowerCase(), expiresAt}});
  return {nonce, expiresAt};
}

export function parseSiweMessage(message: string): SiweFields {
  const match = SIWE_PATTERN.exec(message.trim());
  if (!match?.groups) throw new Error("Message is not a valid EIP-4361 sign-in message");
  const g = match.groups as Record<string, string>;
  return {
    domain: g.domain,
    address: g.address,
    statement: g.statement,
    uri: g.uri,
    version: g.version,
    chainId: Number(g.chainId),
    nonce: g.nonce,
    issuedAt: g.issuedAt,
  };
}

export function buildSiweMessage(input: {
  domain: string;
  address: string;
  uri: string;
  chainId: number;
  nonce: string;
  issuedAt?: string;
}): string {
  const issuedAt = input.issuedAt ?? new Date().toISOString();
  return `${input.domain} wants you to sign in with your Ethereum account:
${getAddress(input.address)}

Sign in to the Stablecoin Merchant Payment Gateway. This request does not trigger a transaction or cost gas.

URI: ${input.uri}
Version: 1
Chain ID: ${input.chainId}
Nonce: ${input.nonce}
Issued At: ${issuedAt}`;
}

export type VerifyResult = {address: string; chainId: number};

/// Verifies the signature, the domain binding, the chain allowlist, the single-use nonce and the
/// issue time. Rejects a nonce replay by consuming it with a conditional update.
export async function verifySiwe(input: {
  message: string;
  signature: string;
  expectedDomain: string;
}): Promise<VerifyResult> {
  const fields = parseSiweMessage(input.message);

  if (fields.domain.toLowerCase() !== input.expectedDomain.toLowerCase()) {
    throw new Error("Sign-in message domain does not match this API");
  }
  const chainAllowed = Object.values(CHAINS).some((chain) => chain.chainId === fields.chainId);
  if (!chainAllowed) throw new Error(`Chain ${fields.chainId} is not supported`);

  const issued = Date.parse(fields.issuedAt);
  if (!Number.isFinite(issued) || Math.abs(Date.now() - issued) > MAX_MESSAGE_AGE_MS) {
    throw new Error("Sign-in message is expired");
  }

  const consumed = await prisma.siweNonce.updateMany({
    where: {
      nonce: fields.nonce,
      address: fields.address.toLowerCase(),
      usedAt: null,
      expiresAt: {gt: new Date()},
    },
    data: {usedAt: new Date()},
  });
  if (consumed.count !== 1) throw new Error("Sign-in nonce is invalid, expired or already used");

  const recovered = verifyMessage(input.message, input.signature);
  if (recovered.toLowerCase() !== fields.address.toLowerCase()) {
    throw new Error("Signature does not match the signing address");
  }

  return {address: getAddress(fields.address), chainId: fields.chainId};
}

export function defaultDomain(): string {
  return (
    process.env.AUTH_DOMAIN ||
    (DEFAULT_CHAIN_KEY === "polygon-amoy" ? "localhost:3000" : "localhost:3000")
  );
}
