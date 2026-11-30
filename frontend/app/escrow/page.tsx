"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Shell from "../../components/Shell";
import { Alert, Badge, Card, SkeletonLines, Stat } from "../../components/ui";
import { ToastStack, useToasts } from "../../components/Toast";
import { useSession } from "../../components/SessionProvider";
import { useWallet } from "../../lib/useWallet";
import { apiFetch, errorMessage } from "../../lib/api";
import { DEFAULT_CHAIN, NETWORKS, TOKEN_SYMBOL } from "../../lib/config";
import { dealStatusMeta, countdown, rolesFor, shortenAddress } from "../../lib/format";
import { describeContractError, mintTestTokens, readWalletBalance, type WalletBalance } from "../../lib/escrow";
import type { DealSummary } from "../../lib/types";

type Role = "all" | "exporter" | "importer" | "arbiter";

type StatsResponse = {
  totalDeals: number;
  byStatus: Record<string, number>;
  settledVolume: string;
  lockedVolume: string;
};

export default function EscrowDashboard() {
  const { session, isResolved } = useSession();
  const { wallet, connect, connecting, error: walletError, getSigner } = useWallet();
  const { toasts, push, update, dismiss } = useToasts();

  const [deals, setDeals] = useState<DealSummary[]>([]);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [role, setRole] = useState<Role>("all");
  const [balance, setBalance] = useState<WalletBalance | null>(null);
  const [faucetBusy, setFaucetBusy] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setLoadError("");
    try {
      const [dealsResponse, statsResponse] = await Promise.all([
        apiFetch<{deals: DealSummary[]}>(`/api/deals?wallet=${session.walletAddress}`),
        apiFetch<StatsResponse>("/api/stats")
      ]);
      setDeals(dealsResponse.deals);
      setStats(statsResponse);
    } catch (error) {
      setLoadError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!wallet) {
      setBalance(null);
      return;
    }
    void readWalletBalance(wallet.provider, wallet.account).then(setBalance);
  }, [wallet, faucetBusy]);

  const withRole = useMemo(
    () =>
      deals.map((deal) => ({deal, roles: rolesFor(deal, session?.walletAddress)})),
    [deals, session?.walletAddress]
  );

  const visible = withRole.filter(
    (entry) => role === "all" || (entry.roles as string[]).includes(role)
  );

  const counts = {
    all: deals.length,
    exporter: withRole.filter((entry) => entry.roles.includes("exporter")).length,
    importer: withRole.filter((entry) => entry.roles.includes("importer")).length,
    arbiter: withRole.filter((entry) => entry.roles.includes("arbiter")).length
  };

  async function faucet() {
    if (!wallet) {
      await connect();
      return;
    }
    setFaucetBusy(true);
    const id = push("pending", "Minting 1,000 mDDSC…");
    try {
      const signer = await getSigner();
      const hash = await mintTestTokens(signer, DEFAULT_CHAIN, wallet.account, "1000");
      update(id, "success", "Test tokens minted", hash);
    } catch (error) {
      update(id, "danger", "Faucet failed", describeContractError(error));
    } finally {
      setFaucetBusy(false);
    }
  }

  if (!isResolved) {
    return (
      <Shell>
        <Card>
          <SkeletonLines count={5} />
        </Card>
      </Shell>
    );
  }

  if (!session) {
    return (
      <Shell>
        <div className="pagehead">
          <div>
            <div className="eyebrow">Export escrow · {NETWORKS[DEFAULT_CHAIN].name}</div>
            <h1>Your deals</h1>
            <p>Sign in with your wallet to see deals where you are the exporter, importer or arbiter.</p>
          </div>
          <Link className="btn" href="/login">
            Sign in
          </Link>
        </div>
        <Card>
          <p className="muted">
            There is no password login. A wallet signature proves ownership and sets a secure session.
          </p>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell>
      <ToastStack toasts={toasts} onDismiss={dismiss} />

      <div className="pagehead">
        <div>
          <div className="eyebrow">Export escrow · {NETWORKS[DEFAULT_CHAIN].name}</div>
          <h1>Your deals</h1>
          <p>
            Signed in as <span className="mono">{shortenAddress(session.walletAddress)}</span>. Every card
            shows the one action your role allows next.
          </p>
        </div>
        <Link className="btn" href="/escrow/new">
          New deal
        </Link>
      </div>

      {loadError ? (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="danger">{loadError}</Alert>
        </div>
      ) : null}
      {walletError ? (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="danger">{walletError}</Alert>
        </div>
      ) : null}

      <div className="grid" style={{ marginBottom: 18 }}>
        <Stat label="Deals" value={stats?.totalDeals ?? "—"} hint="indexed on this chain" />
        <Stat label="Locked in escrow" value={`${stats?.lockedVolume ?? "—"} ${TOKEN_SYMBOL}`} />
        <Stat label="Settled volume" value={`${stats?.settledVolume ?? "—"} ${TOKEN_SYMBOL}`} />
        <Card>
          <div className="stat-label">Your wallet</div>
          {wallet ? (
            <>
              <div className="stat-value mono" style={{ fontSize: 16 }}>
                {shortenAddress(wallet.account)}
              </div>
              <div className="small muted" style={{ marginTop: 6 }}>
                {balance?.readFailed
                  ? "Balance unavailable"
                  : `${balance ? Number(balance.balance) / 10 ** balance.decimals : 0} ${TOKEN_SYMBOL}`}
              </div>
            </>
          ) : (
            <button className="btn sm" type="button" onClick={() => void connect()} disabled={connecting}>
              {connecting ? "Connecting…" : "Connect wallet"}
            </button>
          )}
          <button className="btn ghost sm" type="button" style={{ marginTop: 8 }} onClick={() => void faucet()} disabled={faucetBusy}>
            {faucetBusy ? "Minting…" : "Test faucet (1,000 mDDSC)"}
          </button>
        </Card>
      </div>

      <div className="cluster" role="tablist" aria-label="Filter by role" style={{ marginBottom: 14 }}>
        {(["all", "exporter", "importer", "arbiter"] as Role[]).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={role === item}
            className={`btn sm ${role === item ? "" : "secondary"}`}
            onClick={() => setRole(item)}
          >
            {item[0].toUpperCase() + item.slice(1)} ({counts[item]})
          </button>
        ))}
      </div>

      {loading ? (
        <Card>
          <SkeletonLines count={6} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <div className="stack-sm">
            <h2 style={{ fontSize: 17 }}>No deals yet</h2>
            <p className="muted">
              Open one as the exporter, or ask the exporter for a fund link. Deals appear here once the
              indexer has seen their events (usually within a few blocks).
            </p>
            <Link className="btn" href="/escrow/new" style={{ alignSelf: "flex-start" }}>
              Open the first deal
            </Link>
          </div>
        </Card>
      ) : (
        <div className="stack">
          {visible.map(({deal, roles}) => {
            const status = dealStatusMeta(deal.status);
            const next =
              deal.status === 0
                ? "Awaiting importer funding"
                : deal.status === 1
                  ? roles.includes("exporter")
                    ? "Mark shipped"
                    : "Waiting for shipment"
                  : deal.status === 2
                    ? roles.includes("importer")
                      ? "Approve to release funds"
                      : "Awaiting approval"
                    : deal.status === 3
                      ? roles.includes("arbiter")
                        ? "Resolve dispute"
                        : "Awaiting arbiter"
                      : "No action needed";
            return (
              <Card key={deal.dealId}>
                <div className="cluster" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                  <div>
                    <div className="cluster" style={{ marginBottom: 6 }}>
                      <Badge tone={status.tone}>{status.label}</Badge>
                      {roles.map((item) => (
                        <Badge key={item} tone="neutral">
                          {item}
                        </Badge>
                      ))}
                    </div>
                    <h2 style={{ fontSize: 18 }}>
                      {deal.amount} {TOKEN_SYMBOL}
                    </h2>
                    <p className="small muted mono">{shortenAddress(deal.dealId, 10)}</p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="small muted">Next step</div>
                    <div>{next}</div>
                    {deal.status === 2 ? (
                      <div className="small muted">window closes in {countdown(deal.exportDeadline + deal.disputeWindow)}</div>
                    ) : null}
                    {deal.status === 1 ? (
                      <div className="small muted">deadline in {countdown(deal.exportDeadline)}</div>
                    ) : null}
                  </div>
                </div>
                <div className="cluster" style={{ marginTop: 14, justifyContent: "space-between" }}>
                  <span className="small muted">
                    exporter {shortenAddress(deal.exporter)} · importer {shortenAddress(deal.importer)}
                  </span>
                  <Link className="btn secondary sm" href={`/escrow/${deal.dealId}`}>
                    Open deal
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </Shell>
  );
}
