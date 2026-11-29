"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAccount } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import { Alert } from "./ui";
import { saveWalletSession } from "../lib/auth";

/// Google and email sign-in both end in a connected wallet, so the page waits for the connection
/// rather than for a provider-specific callback, then records the wallet session the /escrow gate reads.
export default function WalletSignIn() {
  const router = useRouter();
  const { open } = useAppKit();
  const { address, isConnected } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Only a connection this page opened counts as sign-in. A wallet that is still connected from an
  // earlier visit must not sign the browser back in on its own.
  const requested = useRef(false);

  useEffect(() => {
    if (!requested.current || !isConnected || !address) return;
    saveWalletSession({ address, email: null, provider: "appkit" });
    router.push("/escrow");
  }, [address, isConnected, router]);

  async function start() {
    requested.current = true;
    setBusy(true);
    setError("");
    try {
      await open();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open the wallet options. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ marginBottom: 18 }}>
      <button className="btn block" type="button" onClick={start} disabled={busy}>
        {busy ? "Opening wallet options…" : "Continue with Google or email"}
      </button>
      {error ? (
        <div style={{ marginTop: 8 }}>
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}
      <p className="small muted" style={{ marginTop: 8 }}>
        Opens the Reown wallet sheet. Sign in with Google or an email code and a Polygon Amoy wallet is
        created for you; browser wallets can connect from the same sheet.
      </p>
    </div>
  );
}
