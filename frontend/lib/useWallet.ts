"use client";

import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, type JsonRpcSigner } from "ethers";
import { DEFAULT_CHAIN, NETWORKS } from "./config";
import {
  connectAccount,
  currentChainId,
  describeWalletError,
  ensureChain,
  onAccountsChanged,
  signerFor
} from "./wallet";

export type WalletState = {
  provider: BrowserProvider;
  account: string;
  walletName: string;
};

export function useWallet() {
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [error, setError] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [chainId, setChainId] = useState<number | null>(null);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError("");
    try {
      const { provider, account } = await connectAccount();
      await ensureChain(provider, DEFAULT_CHAIN);
      setChainId(await currentChainId(provider));
      setWallet({ provider, account, walletName: "Browser wallet" });
      return { provider, account };
    } catch (cause) {
      setError(describeWalletError(cause));
      return null;
    } finally {
      setConnecting(false);
    }
  }, []);

  const disconnect = useCallback(() => setWallet(null), []);

  const getSigner = useCallback(async (): Promise<JsonRpcSigner> => {
    if (!wallet) throw new Error("Connect a wallet first.");
    return signerFor(wallet.provider, wallet.account);
  }, [wallet]);

  useEffect(() => onAccountsChanged((accounts) => {
    if (accounts.length === 0) setWallet(null);
    else if (wallet && accounts[0].toLowerCase() !== wallet.account.toLowerCase()) setWallet(null);
  }), [wallet]);

  const wrongNetwork = chainId !== null && chainId !== NETWORKS[DEFAULT_CHAIN].chainId;

  return { wallet, error, connecting, chainId, wrongNetwork, connect, disconnect, getSigner };
}
