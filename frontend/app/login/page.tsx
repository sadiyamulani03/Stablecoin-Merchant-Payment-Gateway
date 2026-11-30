"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../../components/Shell";
import WalletSignIn from "../../components/WalletSignIn";
import { Alert, Card, SkeletonLines } from "../../components/ui";
import { useSession } from "../../components/SessionProvider";
import { DEFAULT_CHAIN, NETWORKS, TOKEN_SYMBOL } from "../../lib/config";

export default function Login() {
  const router = useRouter();
  const { isAuthenticated, isResolved, sessionError } = useSession();

  useEffect(() => {
    if (isResolved && isAuthenticated) router.replace("/escrow");
  }, [isAuthenticated, isResolved, router]);

  return (
    <Shell>
      <div className="split" style={{ maxWidth: 920, margin: "0 auto", width: "100%" }}>
        <Card className="pad-lg">
          <div className="eyebrow">Merchant portal</div>
          <h1 style={{ fontSize: 28, margin: "10px 0 6px" }}>Sign in with your wallet</h1>
          <p className="muted" style={{ marginBottom: 22 }}>
            Your wallet is your account. There is no password to leak and no email to verify.
          </p>
          {sessionError ? (
            <div style={{ marginBottom: 16 }}>
              <Alert tone="danger" title="Cannot check your session">
                {sessionError}
              </Alert>
            </div>
          ) : null}
          {!isResolved ? <SkeletonLines count={4} /> : <WalletSignIn />}
          <p className="small muted" style={{ marginTop: 18 }}>
            New here? Signing in creates your merchant record automatically. You can add business
            details afterwards in{" "}
            <Link className="link" href="/register">
              onboarding
            </Link>
            .
          </p>
        </Card>

        <Card>
          <h2 style={{ fontSize: 18, marginBottom: 10 }}>Testnet workspace</h2>
          <div className="stack-sm small muted">
            <p>Network: {NETWORKS[DEFAULT_CHAIN].name} (chain {NETWORKS[DEFAULT_CHAIN].chainId}).</p>
            <p>Settlement asset: {TOKEN_SYMBOL}, a mock token with no real value.</p>
            <p>Sessions expire 12 hours after sign-in and are stored in an httpOnly cookie.</p>
          </div>
        </Card>
      </div>
    </Shell>
  );
}
