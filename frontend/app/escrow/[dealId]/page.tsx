"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import Shell from "../../../components/Shell";
import { Alert, Badge, Card, Field, KeyValue, SkeletonLines } from "../../../components/ui";
import { ToastStack, useToasts } from "../../../components/Toast";
import { useSession } from "../../../components/SessionProvider";
import { useWallet } from "../../../lib/useWallet";
import { apiFetch, errorMessage, isMissingRecord } from "../../../lib/api";
import { DEFAULT_CHAIN, DEPLOYMENTS, NETWORKS } from "../../../lib/config";
import { countdown, dealStatusMeta, formatDateTime, rolesFor, shortenAddress } from "../../../lib/format";
import {
  approveDeal,
  approveTokenForDeal,
  cancelUnfunded,
  claimAfterDeadline,
  describeContractError,
  disputeDeal,
  fundDeal,
  markShipped,
  reclaimIfNotShipped,
  resolveDispute,
  resolveTimeout
} from "../../../lib/escrow";
import type { DealDetail } from "../../../lib/types";

const EVENT_LABELS: Record<string, string> = {
  DealOpened: "Deal opened",
  DealFunded: "Escrow funded",
  DealShipped: "Shipment recorded",
  DealApproved: "Shipment approved",
  DealDisputed: "Dispute raised",
  ResolutionSigned: "Arbiter signed a split",
  DealSettled: "Funds settled",
  DealCancelled: "Deal cancelled"
};

export default function DealDetailPage() {
  const params = useParams<{dealId: string}>();
  const dealId = Array.isArray(params.dealId) ? params.dealId[0] : params.dealId;
  const { session } = useSession();
  const { wallet, connect, connecting, getSigner, error: walletError } = useWallet();
  const { toasts, push, update, dismiss } = useToasts();

  const [detail, setDetail] = useState<DealDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [evidence, setEvidence] = useState("");
  const [importerBps, setImporterBps] = useState("5000");
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const next = await apiFetch<DealDetail>(`/api/deals/${dealId}`);
      setDetail(next);
      setNotFound(false);
    } catch (error) {
      // A 404 from an old backend is a missing route, not a missing deal.
      if (isMissingRecord(error)) {
        setNotFound(true);
      } else {
        setNotFound(false);
        setLoadError(errorMessage(error));
      }
    } finally {
      setLoading(false);
    }
  }, [dealId]);

  useEffect(() => {
    void load();
    const poll = setInterval(() => void load(), 20_000);
    return () => clearInterval(poll);
  }, [load]);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const deal = detail?.deal;
  const status = dealStatusMeta(deal?.status);
  const roles = deal ? rolesFor(deal, wallet?.account) : [];
  const canAct = Boolean(wallet && roles.length > 0);

  const buttonDisabledReason = useMemo(() => {
    if (!wallet) return "Connect the wallet that is a party to this deal.";
    if (!canAct) return "Your connected wallet is not the exporter, importer or arbiter of this deal.";
    return "";
  }, [wallet, canAct]);

  const nowSeconds = Math.floor(now / 1000);
  const resolutionPreview = useMemo(() => {
    if (!deal) return null;
    const bps = Number(importerBps);
    if (!Number.isInteger(bps) || bps < 0 || bps > 10_000) return null;
    const amount = BigInt(deal.amountRaw);
    const grossExporter = (amount * BigInt(10_000 - bps)) / BigInt(10_000);
    const importer = amount - grossExporter;
    const fee = (grossExporter * BigInt(deal.feeBps)) / BigInt(10_000);
    const decimals = detail?.token.decimals ?? 2;
    const fmt = (value: bigint) => (Number(value) / 10 ** decimals).toFixed(decimals);
    return {exporter: fmt(grossExporter - fee), importer: fmt(importer), fee: fmt(fee)};
  }, [deal, importerBps, detail?.token.decimals]);

  async function runAction(label: string, action: (signer: Awaited<ReturnType<typeof getSigner>>) => Promise<string>) {
    if (!wallet) {
      push("danger", "Connect your wallet first");
      return;
    }
    setBusy(label);
    const toast = push("pending", `${label}…`);
    try {
      const signer = await getSigner();
      const hash = await action(signer);
      update(toast, "success", `${label} confirmed`, shortenAddress(hash, 12));
      await load();
    } catch (error) {
      update(toast, "danger", `${label} failed`, describeContractError(error));
    } finally {
      setBusy("");
    }
  }

  async function fundInTwoSteps() {
    if (!wallet) {
      push("danger", "Connect the importer wallet first");
      return;
    }
    setBusy("Fund");
    const toast = push("pending", "Step 1 of 2 · approve the token…");
    try {
      const signer = await getSigner();
      const approval = await approveTokenForDeal(signer, DEFAULT_CHAIN, dealId);
      update(
        toast,
        "pending",
        approval.skipped ? "Allowance already sufficient · step 2 of 2" : "Step 2 of 2 · funding the escrow…"
      );
      const hash = await fundDeal(signer, DEFAULT_CHAIN, dealId);
      update(toast, "success", "Escrow funded", shortenAddress(hash, 12));
      await load();
    } catch (error) {
      update(toast, "danger", "Funding failed", describeContractError(error));
    } finally {
      setBusy("");
    }
  }

  if (loading) {
    return (
      <Shell>
        <Card>
          <SkeletonLines count={7} />
        </Card>
      </Shell>
    );
  }

  if (notFound) {
    return (
      <Shell>
        <Card>
          <h1 style={{ fontSize: 22 }}>Deal not found</h1>
          <p className="muted" style={{ margin: "8px 0 14px" }}>
            The contract has no deal with id <span className="mono">{dealId}</span>.
          </p>
          <Link className="btn" href="/escrow">
            Back to deals
          </Link>
        </Card>
      </Shell>
    );
  }

  if (!detail || !deal) {
    return (
      <Shell>
        <Alert tone="danger" title="Could not load this deal">
          {loadError || "The gateway API returned no data for this deal. Refresh the page and try again."}
        </Alert>
      </Shell>
    );
  }

  const explorer = detail.explorer;
  const tokenSymbol = detail.token.symbol;
  const deadlinePassed = nowSeconds > deal.exportDeadline;
  const windowPassed = nowSeconds > deal.exportDeadline + deal.disputeWindow;
  const timeoutPassed = nowSeconds > deal.exportDeadline + 2 * deal.disputeWindow;

  return (
    <Shell>
      <ToastStack toasts={toasts} onDismiss={dismiss} />

      <div className="pagehead">
        <div>
          <div className="eyebrow">
            <Link className="link" href="/escrow">
              Deals
            </Link>{" "}
            / {shortenAddress(deal.dealId, 10)}
          </div>
          <h1>
            {deal.amount} {tokenSymbol}
          </h1>
          <div className="cluster">
            <Badge tone={status.tone}>{status.label}</Badge>
            {roles.map((role) => (
              <Badge key={role} tone="neutral">
                you are the {role}
              </Badge>
            ))}
            {detail.stale ? <Badge tone="pending">last indexed state</Badge> : null}
          </div>
        </div>
        <button className="btn secondary" type="button" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      {loadError ? (
        <div style={{ marginBottom: 14 }}>
          <Alert tone="danger" title="Could not refresh this deal">
            {loadError} The details below are the last state that loaded.
          </Alert>
        </div>
      ) : null}
      {detail.warning ? (
        <div style={{ marginBottom: 14 }}>
          <Alert tone="warning">{detail.warning}</Alert>
        </div>
      ) : null}
      {walletError ? (
        <div style={{ marginBottom: 14 }}>
          <Alert tone="danger">{walletError}</Alert>
        </div>
      ) : null}

      <div className="split">
        <div className="stack">
          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>Terms</h2>
            <KeyValue
              items={[
                {
                  label: "Exporter",
                  value: (
                    <a className="mono link" href={`${explorer}/address/${deal.exporter}`} target="_blank" rel="noreferrer">
                      {shortenAddress(deal.exporter)}
                    </a>
                  )
                },
                {
                  label: "Importer",
                  value: (
                    <a className="mono link" href={`${explorer}/address/${deal.importer}`} target="_blank" rel="noreferrer">
                      {shortenAddress(deal.importer)}
                    </a>
                  )
                },
                {
                  label: "Arbiter",
                  value: (
                    <a className="mono link" href={`${explorer}/address/${deal.arbiter}`} target="_blank" rel="noreferrer">
                      {shortenAddress(deal.arbiter)}
                    </a>
                  )
                },
                { label: "Amount", value: `${deal.amount} ${tokenSymbol}` },
                { label: "Platform fee", value: `${deal.feeBps} bps (taken only from the exporter payout)` },
                {
                  label: "Export deadline",
                  value: `${formatDateTime(deal.exportDeadline * 1000)} · ${countdown(deal.exportDeadline, now)}`
                },
                {
                  label: "Dispute window",
                  value: `${Math.round(deal.disputeWindow / 86400)} days · closes in ${countdown(
                    deal.exportDeadline + deal.disputeWindow,
                    now
                  )}`
                },
                {
                  label: "Shipped",
                  value: deal.shippedAt ? formatDateTime(deal.shippedAt * 1000) : "Not yet"
                },
                { label: "Resolution", value: deal.status === 3 ? `${deal.resolutionBps} bps to importer` : "—" },
                {
                  label: "Evidence hash",
                  value: deal.evidenceHash && deal.evidenceHash !== `0x${"0".repeat(64)}` ? (
                    <span className="mono small" title={deal.evidenceHash}>
                      {deal.evidenceHash}
                    </span>
                  ) : (
                    "Not recorded"
                  )
                }
              ]}
            />
          </Card>

          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>Actions</h2>
            {buttonDisabledReason ? <p className="small muted">{buttonDisabledReason}</p> : null}

            {!wallet ? (
              <button className="btn secondary" type="button" onClick={() => void connect()} disabled={connecting}>
                {connecting ? "Connecting…" : "Connect wallet"}
              </button>
            ) : null}

            <div className="btn-row" style={{ flexWrap: "wrap" }}>
              {deal.status === 0 && session?.walletAddress.toLowerCase() === deal.importer.toLowerCase() ? (
                <button className="btn" type="button" disabled={!canAct || busy !== ""} onClick={() => void fundInTwoSteps()}>
                  {busy === "Fund" ? "Funding…" : "Step 1: approve · Step 2: fund"}
                </button>
              ) : null}

              {deal.status === 0 && canAct ? (
                <button
                  className="btn ghost"
                  type="button"
                  disabled={busy !== ""}
                  onClick={() => void runAction("Cancel deal", (signer) => cancelUnfunded(signer, DEFAULT_CHAIN, deal.dealId))}
                >
                  Cancel unfunded deal
                </button>
              ) : null}

              {deal.status === 1 && roles.includes("exporter") ? (
                <>
                  <Field label="Shipping evidence reference" htmlFor="evidence" hint="Hashed on chain; the reference itself stays private.">
                    <input
                      id="evidence"
                      value={evidence}
                      onChange={(event) => setEvidence(event.target.value)}
                      placeholder="BL-2026-0042"
                    />
                  </Field>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy !== ""}
                    onClick={() => void runAction("Mark shipped", (signer) => markShipped(signer, DEFAULT_CHAIN, deal.dealId, evidence))}
                  >
                    Mark shipped
                  </button>
                </>
              ) : null}

              {deal.status === 1 && roles.includes("importer") ? (
                <button
                  className="btn secondary"
                  type="button"
                  disabled={busy !== "" || !deadlinePassed}
                  title={deadlinePassed ? "" : "Available after the export deadline"}
                  onClick={() => void runAction("Reclaim", (signer) => reclaimIfNotShipped(signer, DEFAULT_CHAIN, deal.dealId))}
                >
                  Reclaim (after deadline)
                </button>
              ) : null}

              {deal.status === 2 && (roles.includes("importer") || roles.includes("arbiter")) ? (
                <button
                  className="btn"
                  type="button"
                  disabled={busy !== "" || windowPassed}
                  title={windowPassed ? "The dispute window has closed" : ""}
                  onClick={() => void runAction("Approve", (signer) => approveDeal(signer, DEFAULT_CHAIN, deal.dealId))}
                >
                  Approve and pay exporter
                </button>
              ) : null}

              {deal.status === 2 && roles.length > 0 ? (
                <button
                  className="btn danger"
                  type="button"
                  disabled={busy !== "" || windowPassed}
                  onClick={() => void runAction("Raise dispute", (signer) => disputeDeal(signer, DEFAULT_CHAIN, deal.dealId))}
                >
                  Raise dispute
                </button>
              ) : null}

              {deal.status === 3 && roles.includes("arbiter") ? (
                <>
                  <Field
                    label="Importer share (basis points)"
                    htmlFor="bps"
                    hint="0 = exporter gets everything, 10000 = importer gets everything. Settles immediately."
                  >
                    <input
                      id="bps"
                      inputMode="numeric"
                      value={importerBps}
                      onChange={(event) => setImporterBps(event.target.value)}
                    />
                  </Field>
                  {resolutionPreview ? (
                    <p className="small muted">
                      Preview: exporter {resolutionPreview.exporter} {tokenSymbol} · importer{" "}
                      {resolutionPreview.importer} {tokenSymbol} · fee {resolutionPreview.fee} {tokenSymbol}
                    </p>
                  ) : (
                    <Alert tone="danger">Enter a whole number between 0 and 10000.</Alert>
                  )}
                  <button
                    className="btn"
                    type="button"
                    disabled={busy !== "" || !resolutionPreview}
                    onClick={() => void runAction("Resolve", (signer) => resolveDispute(signer, DEFAULT_CHAIN, deal.dealId, Number(importerBps)))}
                  >
                    Sign resolution and settle
                  </button>
                </>
              ) : null}

              {(deal.status === 3 || deal.status === 2) && timeoutPassed ? (
                <button
                  className="btn secondary"
                  type="button"
                  disabled={busy !== ""}
                  onClick={() => void runAction("Resolve timeout", (signer) => resolveTimeout(signer, DEFAULT_CHAIN, deal.dealId))}
                >
                  Resolve by timeout
                </button>
              ) : null}

              {roles.includes("exporter") && deal.status === 2 ? (
                <button
                  className="btn secondary"
                  type="button"
                  disabled={busy !== "" || !windowPassed}
                  title={windowPassed ? "" : "Available after the dispute window closes"}
                  onClick={() => void runAction("Claim", (signer) => claimAfterDeadline(signer, DEFAULT_CHAIN, deal.dealId))}
                >
                  Claim after window
                </button>
              ) : null}
            </div>

            {deal.status === 0 && session?.walletAddress.toLowerCase() !== deal.importer.toLowerCase() ? (
              <p className="small muted" style={{ marginTop: 10 }}>
                Only the importer can fund this deal. Share this page with{" "}
                <span className="mono">{shortenAddress(deal.importer)}</span>.
              </p>
            ) : null}
          </Card>
        </div>

        <div className="stack">
          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 12 }}>Timeline</h2>
            {detail.timeline.length === 0 ? (
              <p className="small muted">No indexed events yet. The indexer runs with a confirmation lag.</p>
            ) : (
              <ol className="timeline">
                {detail.timeline.map((event) => (
                  <li key={event.id}>
                    <div className="cluster" style={{ justifyContent: "space-between" }}>
                      <strong>{EVENT_LABELS[event.name] ?? event.name}</strong>
                      <a
                        className="small link mono"
                        href={`${explorer}/tx/${event.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        block {event.blockNumber}
                      </a>
                    </div>
                    <div className="small muted mono">{event.txHash}</div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>Contract</h2>
            <KeyValue
              items={[
                {
                  label: "TradeEscrow",
                  value: (
                    <a
                      className="mono link small"
                      href={`${explorer}/address/${DEPLOYMENTS[DEFAULT_CHAIN].escrow}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortenAddress(DEPLOYMENTS[DEFAULT_CHAIN].escrow, 10)}
                    </a>
                  )
                },
                {
                  label: "Token",
                  value: (
                    <a
                      className="mono link small"
                      href={`${explorer}/address/${detail.token.address}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortenAddress(detail.token.address, 10)}
                    </a>
                  )
                },
                { label: "Deal ID", value: <span className="mono small">{deal.dealId}</span> },
                { label: "Network", value: NETWORKS[DEFAULT_CHAIN].name }
              ]}
            />
          </Card>
        </div>
      </div>
    </Shell>
  );
}
