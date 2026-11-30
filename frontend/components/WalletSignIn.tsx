"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "./ui";
import { useSession } from "./SessionProvider";
import { connectAccount, describeWalletError, ensureChain } from "../lib/wallet";
import { DEFAULT_CHAIN } from "../lib/config";

/// Connects the wallet, switches it to the configured chain, then signs an EIP-4361 message.
/// The API verifies the signature and sets an httpOnly session cookie.
export default function WalletSignIn({ redirectTo = "/escrow" }: { redirectTo?: string }) {
  const router = useRouter();
  const { signIn } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true);
    setError("");
    try {
      const { provider, account } = await connectAccount();
      await ensureChain(provider, DEFAULT_CHAIN);
      await signIn(account, provider);
      router.push(redirectTo);
    } catch (cause) {
      setError(describeWalletError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button className="btn block" type="button" onClick={() => void start()} disabled={busy}>
        {busy ? "Waiting for your wallet…" : "Connect wallet and sign in"}
      </button>
      {error ? (
        <div style={{ marginTop: 10 }}>
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}
      <p className="small muted" style={{ marginTop: 10 }}>
        You sign a free message (no transaction, no gas) to prove you own the wallet. The session is
        stored in a secure httpOnly cookie, never in localStorage.
      </p>
    </div>
  );
}
