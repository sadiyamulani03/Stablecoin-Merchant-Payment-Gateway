"use client";

import type { ReactNode } from "react";

/// Wallet connection now goes through the injected provider (EIP-1193) so the app works with any
/// browser wallet without a hosted wallet service. The wrapper stays as the layout's mount point.
export function AppKitProviderWrapper({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
