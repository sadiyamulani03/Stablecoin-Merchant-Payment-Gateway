"use client";

import { useEffect } from "react";
import { useDisconnect } from "wagmi";
import { onSignOut } from "./SessionProvider";

/// Mounted inside the AppKit providers only. Clearing the wallet session is not enough: the wallet
/// connection survives in storage, so the login page would see a live wallet and sign the browser
/// straight back in. Signing out therefore tears the connection down as well.
export default function WalletDisconnect() {
  const { disconnectAsync } = useDisconnect();

  useEffect(() => {
    return onSignOut(() => {
      void disconnectAsync().catch(() => {
        // A wallet that is already gone has nothing left to disconnect.
      });
    });
  }, [disconnectAsync]);

  return null;
}
