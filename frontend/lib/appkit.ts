import { polygonAmoy, type AppKitNetwork } from "@reown/appkit/networks";

export const REOWN_PROJECT_ID = (process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "").trim();

/// Until the project ID is set the app still runs: the wallet sign-in button is replaced by a notice
/// and the escrow page falls back to injected browser wallets.
export function isAppKitConfigured(): boolean {
  return REOWN_PROJECT_ID.length > 0;
}

/// Single chain by design: the escrow contract and the mock stablecoin live on Polygon Amoy only.
export const APP_KIT_NETWORKS: [AppKitNetwork, ...AppKitNetwork[]] = [polygonAmoy];

const FALLBACK_ORIGIN = "https://stablecoin-merchant-payment-gateway.vercel.app";

/// Reown verifies the origin that serves the app, so the metadata URL must be the page's real origin
/// in production and on Vercel preview deployments alike.
export function appKitMetadata() {
  const origin = typeof window !== "undefined" ? window.location.origin : FALLBACK_ORIGIN;
  return {
    name: "MizanPay",
    description: "Stablecoin merchant gateway with single-chain export escrow on Polygon Amoy.",
    url: origin,
    icons: [] as string[]
  };
}
