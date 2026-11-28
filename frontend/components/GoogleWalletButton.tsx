"use client";

import { useCallback, useState } from "react";
import Shell from "./Shell";
import { Button } from "./ui";

export default function GoogleWalletButton({
  onConnect,
  children,
}: {
  onConnect?: () => void;
  children?: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleConnect = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      if (typeof window === "undefined" || !window.ethereum) {
        setError("No EVM wallet detected. Install MetaMask or another injected wallet.");
        return;
      }
      const accounts = await window.ethereum.request({
        method: "eth_requestAccounts",
        params: [],
      }) as string[];
      if (accounts?.[0]) {
        onConnect?.();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }, [onConnect]);

  return (
    <Shell>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <Button onClick={handleConnect} disabled={busy}>
          {busy ? "Connecting..." : children ?? "Connect wallet"}
        </Button>
        {error ? <p style={{ color: "red" }}>{error}</p> : null}
      </div>
    </Shell>
  );
}
