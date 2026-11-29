import { BrowserProvider, formatEther, type BigNumberish } from "ethers";
import type { Eip1193Provider } from "./wallet";
import type { ConnectedWallet } from "@privy-io/react-auth";

export const POLYGON_AMOY_FAUCET_URL =
  "https://faucet.polygon.technology/";

export function isPrivyConfigured(): boolean {
  return (process.env.NEXT_PUBLIC_PRIVY_APP_ID || "").trim().length > 0;
}

const IDENTITY_TOKEN_STORAGE_KEY = "privy:id-token";
const IDENTITY_TOKEN_COOKIE = "privy-id-token";

/// useIdentityToken() only sees a token the SDK has put into its in-memory store, which
/// is not repopulated when the session is restored from storage after an OAuth redirect.
/// The SDK persists the same token locally, so read that copy as a fallback.
export function readPersistedIdentityToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(IDENTITY_TOKEN_STORAGE_KEY);
    if (stored) return stored;
  } catch {
    // Storage can be blocked; fall through to the cookie copy.
  }
  for (const entry of document.cookie.split(";")) {
    const [name, ...value] = entry.trim().split("=");
    if (name === IDENTITY_TOKEN_COOKIE) return decodeURIComponent(value.join("="));
  }
  return null;
}

export function findEmbeddedEthereumWallet(
  wallets: ConnectedWallet[]
): ConnectedWallet | null {
  return (
    wallets.find(
      (w) =>
        w.type === "ethereum" &&
        (w.walletClientType === "privy" || w.walletClientType === "privy-v2") &&
        w.connectorType === "embedded" &&
        !w.imported
    ) ?? null
  );
}

export function isEmbeddedEthereumWallet(wallet: ConnectedWallet | null): boolean {
  if (!wallet) return false;
  return (
    wallet.type === "ethereum" &&
    (wallet.walletClientType === "privy" || wallet.walletClientType === "privy-v2") &&
    wallet.connectorType === "embedded" &&
    !wallet.imported
  );
}

export function wrapEthereumProvider(
  ethereum: Eip1193Provider | undefined | null
): BrowserProvider | null {
  if (!ethereum) return null;
  return new BrowserProvider(ethereum as unknown as Eip1193Provider);
}

export async function readPolBalance(
  provider: BrowserProvider,
  address: string
): Promise<string> {
  const balance = await provider.getBalance(address);
  return formatEther(balance);
}

export async function estimateGasFee(
  provider: BrowserProvider,
  to: string,
  data: string,
  value: BigNumberish = 0
): Promise<bigint> {
  const gas = await provider.estimateGas({ to, data, value });
  const feeData = await provider.getFeeData();
  const gasPrice = feeData.gasPrice ?? BigInt(0);
  return gas * gasPrice;
}

export type PrivyWalletInfo = {
  address: string | null;
  email: string | null;
  isAuthenticated: boolean;
};
