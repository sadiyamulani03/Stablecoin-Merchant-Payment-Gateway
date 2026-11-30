import type { BrowserProvider } from "ethers";
import { API_URL, DEFAULT_CHAIN, NETWORKS } from "./config";

export type Session = { walletAddress: string; merchantId: string | null };

type NonceResponse = { nonce: string; domain: string; chainId: number; expiresAt: string };

/// The session lives in an httpOnly cookie set by the API. Nothing auth-related is written to
/// localStorage or sessionStorage, so a script on the page cannot read the token.
export async function fetchSession(): Promise<Session | null> {
  if (!API_URL) return null;
  try {
    const response = await fetch(`${API_URL}/api/auth/me`, { credentials: "include" });
    if (!response.ok) return null;
    const body = (await response.json()) as { walletAddress: string; merchantId?: string };
    return { walletAddress: body.walletAddress, merchantId: body.merchantId ?? null };
  } catch {
    return null;
  }
}

export function buildSiweMessage(input: {
  domain: string;
  address: string;
  uri: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
}): string {
  return `${input.domain} wants you to sign in with your Ethereum account:
${input.address}

Sign in to the Stablecoin Merchant Payment Gateway. This request does not trigger a transaction or cost gas.

URI: ${input.uri}
Version: 1
Chain ID: ${input.chainId}
Nonce: ${input.nonce}
Issued At: ${input.issuedAt}`;
}

export async function signInWithWallet(address: string, provider: BrowserProvider): Promise<Session> {
  if (!API_URL) throw new Error("The gateway API URL is not configured.");
  const nonceResponse = await fetch(`${API_URL}/api/auth/nonce`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address })
  });
  if (!nonceResponse.ok) {
    const body = (await nonceResponse.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "Could not start the sign-in challenge.");
  }
  const { nonce, domain, chainId } = (await nonceResponse.json()) as NonceResponse;

  const signer = await provider.getSigner(address);
  const message = buildSiweMessage({
    domain,
    address,
    uri: typeof window === "undefined" ? `http://${domain}` : window.location.origin,
    chainId,
    nonce,
    issuedAt: new Date().toISOString()
  });
  const signature = await signer.signMessage(message);

  const verifyResponse = await fetch(`${API_URL}/api/auth/verify`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, signature })
  });
  const body = (await verifyResponse.json().catch(() => ({}))) as {
    walletAddress?: string;
    merchantId?: string;
    error?: string;
  };
  if (!verifyResponse.ok || !body.walletAddress) {
    throw new Error(body.error || "Signature verification failed.");
  }
  return { walletAddress: body.walletAddress, merchantId: body.merchantId ?? null };
}

export async function signOutRequest(): Promise<void> {
  if (!API_URL) return;
  await fetch(`${API_URL}/api/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined);
}

export function explorerAddress(chainKey: string, address: string): string {
  const network = NETWORKS[chainKey] ?? NETWORKS[DEFAULT_CHAIN];
  return `${network.explorer}/address/${address}`;
}
