"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Shell from "../../components/Shell";
import { Alert, Badge, Card, KeyValue, SkeletonLines } from "../../components/ui";
import { useSession } from "../../components/SessionProvider";
import { apiFetch } from "../../lib/api";
import { CHAIN_KEYS, DEFAULT_CHAIN, DEPLOYMENTS, NETWORKS, TOKEN_SYMBOL } from "../../lib/config";
import { formatDateTime, shortenAddress } from "../../lib/format";
import type { MerchantProfile } from "../../lib/types";

export default function Settings() {
  const router = useRouter();
  const { session, isResolved } = useSession();
  const [profile, setProfile] = useState<MerchantProfile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isResolved) return;
    if (!session) {
      router.replace("/login");
      return;
    }
    void apiFetch<{merchant: MerchantProfile | null}>("/api/auth/me")
      .then((response) => setProfile(response.merchant))
      .catch((loadError: unknown) =>
        setError(loadError instanceof Error ? loadError.message : "Could not load your profile.")
      );
  }, [isResolved, router, session]);

  if (!isResolved || !session) {
    return (
      <Shell>
        <Card>
          <SkeletonLines count={5} />
        </Card>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="pagehead">
        <div>
          <div className="eyebrow">Merchant configuration</div>
          <h1>Settings</h1>
          <p>Your wallet session, business profile and the chain deployments this build knows about.</p>
        </div>
      </div>

      {error ? (
        <div style={{ marginBottom: 18 }}>
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}

      <div className="split">
        <div className="stack">
          <Card>
            <div className="cluster" style={{ justifyContent: "space-between", marginBottom: 14 }}>
              <h2 style={{ fontSize: 17 }}>Merchant profile</h2>
              {profile ? <Badge tone="success">{profile.status}</Badge> : null}
            </div>
            {profile ? (
              <KeyValue
                items={[
                  { label: "Business name", value: profile.name || "Not set" },
                  { label: "Trade licence", value: profile.tradeLicense || "Not set" },
                  { label: "Emirate", value: profile.emirate || "Not set" },
                  { label: "Category", value: profile.category || "Not set" },
                  { label: "Settlement preference", value: profile.settlementPreference },
                  {
                    label: "Wallet",
                    value: <span className="mono">{profile.walletAddress}</span>
                  },
                  { label: "Created", value: formatDateTime(profile.createdAt) }
                ]}
              />
            ) : (
              <SkeletonLines count={6} />
            )}
          </Card>

          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>Session</h2>
            <KeyValue
              items={[
                { label: "Signed in as", value: <span className="mono">{session.walletAddress}</span> },
                { label: "Transport", value: "httpOnly, SameSite=Lax session cookie" },
                { label: "Lifetime", value: "12 hours" },
                { label: "localStorage token", value: "None — nothing auth-related is stored in JS-readable storage" }
              ]}
            />
          </Card>
        </div>

        <div className="stack">
          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>Networks</h2>
            <div className="stack">
              {CHAIN_KEYS.map((chain) => {
                const deployment = DEPLOYMENTS[chain];
                const configured = Boolean(deployment.token && deployment.escrow);
                return (
                  <div key={chain} className="stack-sm" style={{ paddingBottom: 14, borderBottom: "1px solid var(--line)" }}>
                    <div className="cluster" style={{ justifyContent: "space-between" }}>
                      <strong>
                        {NETWORKS[chain].name}
                        {chain === DEFAULT_CHAIN ? " · primary" : ""}
                      </strong>
                      <span className="badge neutral">chain {NETWORKS[chain].chainId}</span>
                    </div>
                    {configured ? (
                      <div className="stack-sm small muted">
                        <span>
                          Token ({TOKEN_SYMBOL}): <span className="mono">{shortenAddress(deployment.token)}</span>
                        </span>
                        <span>
                          TradeEscrow: <span className="mono">{shortenAddress(deployment.escrow)}</span>
                        </span>
                        <div className="btn-row">
                          <a
                            className="btn ghost sm"
                            href={`${NETWORKS[chain].explorer}/address/${deployment.escrow}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Escrow on explorer
                          </a>
                          <a
                            className="btn ghost sm"
                            href={`${NETWORKS[chain].explorer}/address/${deployment.token}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Token on explorer
                          </a>
                        </div>
                      </div>
                    ) : (
                      <p className="small muted">Configured in the allowlist, but not deployed.</p>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 10 }}>Security notes</h2>
            <ul className="stack-sm small muted" style={{ paddingLeft: 18, margin: 0 }}>
              <li>Private keys never belong in this frontend or in merchant settings.</li>
              <li>{TOKEN_SYMBOL} is a mock token; balances have no real value.</li>
              <li>The API watches events and never signs a transaction for you.</li>
            </ul>
          </Card>
        </div>
      </div>
    </Shell>
  );
}
