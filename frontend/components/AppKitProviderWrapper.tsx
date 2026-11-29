"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { WagmiProvider, cookieStorage, createStorage, http } from "wagmi";
import { polygonAmoy } from "@reown/appkit/networks";
import WalletDisconnect from "./WalletDisconnect";
import { DEFAULT_CHAIN, NETWORKS } from "../lib/config";
import {
  APP_KIT_NETWORKS,
  REOWN_PROJECT_ID,
  appKitMetadata,
  isAppKitConfigured
} from "../lib/appkit";

let adapter: WagmiAdapter | null = null;
let appKitReady = false;

/// The adapter is built once per page load. It owns the wagmi config, the connectors and the storage
/// that keeps a wallet connected across reloads.
function getAdapter(): WagmiAdapter {
  if (!adapter) {
    adapter = new WagmiAdapter({
      networks: APP_KIT_NETWORKS,
      projectId: REOWN_PROJECT_ID,
      ssr: true,
      storage: createStorage({ storage: cookieStorage }),
      transports: {
        [polygonAmoy.id]: http(NETWORKS[DEFAULT_CHAIN].rpc)
      }
    });
  }
  return adapter;
}

/// Runs before any child renders, during the server prerender and again on the client, so the hooks
/// below always find an initialised instance. `ssr: true` on the adapter keeps the server run harmless.
function ensureAppKit(wagmiAdapter: WagmiAdapter): void {
  if (appKitReady) return;
  createAppKit({
    adapters: [wagmiAdapter],
    networks: APP_KIT_NETWORKS,
    projectId: REOWN_PROJECT_ID,
    metadata: appKitMetadata(),
    themeMode: "light",
    features: {
      email: true,
      // Google is the only social provider the merchant portal offers.
      socials: ["google"],
      emailShowWallets: true
    }
  });
  appKitReady = true;
}

function AppKitProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const wagmiAdapter = getAdapter();
  ensureAppKit(wagmiAdapter);

  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <WalletDisconnect />
        {children}
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export function AppKitProviderWrapper({ children }: { children: ReactNode }) {
  if (!isAppKitConfigured()) {
    return (
      <div className="wallet-notice">
        <p>
          Wallet sign-in is not configured. Set NEXT_PUBLIC_REOWN_PROJECT_ID to enable Google and email
          sign-in.
        </p>
        {children}
      </div>
    );
  }

  return <AppKitProviders>{children}</AppKitProviders>;
}
