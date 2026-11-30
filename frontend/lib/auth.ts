import type { BrowserProvider } from "ethers";
import { describeApiFailure, staleBackendMessage } from "./api";
import { API_URL, DEFAULT_CHAIN, NETWORKS } from "./config";

export type Session = { walletAddress: string; merchantId: string | null };

/// `error` is set only when the session could not be checked because the API failed; a plain
/// 401/403 is a real signed-out state and leaves it null.
export type SessionLookup = { session: Session | null; error: string | null };

type NonceResponse = { nonce: string; domain: string; chainId: number; expiresAt: string };

/// The session lives in an httpOnly cookie set by the API. Nothing auth-related is written to
/// localStorage or sessionStorage, so a script on the page cannot read the token.
export async function fetchSession(): Promise<SessionLookup> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/auth/me`, {
      credentials: "include",
      headers: { Accept: "application/json" }
    });
  } catch {
    return { session: null, error: staleBackendMessage() };
  }
  if (response.status === 401 || response.status === 403) return { session: null, error: null };
  if (!response.ok) return { session: null, error: await describeApiFailure(response) };
  const body = (await response.json().catch(() => null)) as { walletAddress?: string; merchantId?: string } | null;
  if (!body?.walletAddress) {
    return { session: null, error: "The gateway API returned an unexpected answer. It may be running an older build." };
  }
  return { session: { walletAddress: body.walletAddress, merchantId: body.merchantId ?? null }, error: null };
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
  const nonceResponse = await fetch(`${API_URL}/api/auth/nonce`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address })
  });
  if (!nonceResponse.ok) {
    throw new Error(await describeApiFailure(nonceResponse));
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
  if (!verifyResponse.ok) {
    throw new Error(await describeApiFailure(verifyResponse));
  }
  const body = (await verifyResponse.json().catch(() => ({}))) as {
    walletAddress?: string;
    merchantId?: string;
  };
  if (!body.walletAddress) {
    throw new Error("The gateway API returned an unexpected answer. It may be running an older build.");
  }
  return { walletAddress: body.walletAddress, merchantId: body.merchantId ?? null };
}

export async function signOutRequest(): Promise<void> {
  await fetch(`${API_URL}/api/auth/logout`, { method: "POST", credentials: "include" }).catch(() => undefined);
}

export function explorerAddress(chainKey: string, address: string): string {
  const network = NETWORKS[chainKey] ?? NETWORKS[DEFAULT_CHAIN];
  return `${network.explorer}/address/${address}`;
}
