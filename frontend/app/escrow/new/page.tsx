"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import Shell from "../../../components/Shell";
import { Alert, Card, Field } from "../../../components/ui";
import { ToastStack, useToasts } from "../../../components/Toast";
import { useSession } from "../../../components/SessionProvider";
import { useWallet } from "../../../lib/useWallet";
import { DEFAULT_CHAIN, NETWORKS, TOKEN_SYMBOL } from "../../../lib/config";
import { openDeal } from "../../../lib/escrow";
import { newDealSchema, zodFieldErrors, type FieldErrors } from "../../../lib/validation";
import { isAddress } from "ethers";
import { shortenAddress } from "../../../lib/format";

const INITIAL = {
  importer: "",
  arbiter: "",
  amount: "",
  exportDeadlineDays: "30",
  disputeWindowDays: "7"
};

export default function NewDealPage() {
  const router = useRouter();
  const { session, isResolved } = useSession();
  const { wallet, connect, connecting, getSigner, error: walletError } = useWallet();
  const { toasts, push, update, dismiss } = useToasts();
  const [form, setForm] = useState(INITIAL);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{dealId: string; txHash: string} | null>(null);

  const shareLink = useMemo(() => {
    if (!created || typeof window === "undefined") return "";
    return `${window.location.origin}/escrow/${created.dealId}`;
  }, [created]);

  if (isResolved && !session) {
    return (
      <Shell>
        <Card>
          <h1 style={{ fontSize: 22 }}>Sign in to open a deal</h1>
          <p className="muted" style={{ margin: "8px 0 14px" }}>
            A deal is opened by the exporter&apos;s wallet.
          </p>
          <Link className="btn" href="/login">
            Sign in
          </Link>
        </Card>
      </Shell>
    );
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setFieldErrors({});
    const parsed = newDealSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      return;
    }
    if (form.importer.toLowerCase() === form.arbiter.toLowerCase()) {
      setFieldErrors({ arbiter: ["The arbiter must be a different address from the importer."] });
      return;
    }
    const active = wallet ?? (await connect());
    if (!active) return;

    const exporter = active.account;
    for (const [field, value] of [["importer", form.importer], ["arbiter", form.arbiter]] as const) {
      if (isAddress(value) && value.toLowerCase() === exporter.toLowerCase()) {
        setFieldErrors({ [field]: ["This address is your connected wallet; choose another party."] });
        return;
      }
    }

    setBusy(true);
    const toast = push("pending", "Opening the deal…");
    try {
      const signer = await getSigner();
      const result = await openDeal(signer, DEFAULT_CHAIN, {
        importer: form.importer,
        arbiter: form.arbiter,
        amount: form.amount,
        exportDeadlineDays: form.exportDeadlineDays,
        disputeWindowDays: form.disputeWindowDays
      });
      setCreated(result);
      update(toast, "success", "Deal opened", `Transaction ${shortenAddress(result.txHash, 10)}`);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Could not open the deal.";
      setError(message);
      update(toast, "danger", "Could not open the deal", message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Shell>
        <ToastStack toasts={toasts} onDismiss={dismiss} />
        <div className="pagehead">
          <div>
            <div className="eyebrow">Step 2 of 2 · share with the importer</div>
            <h1>Deal created</h1>
            <p>The importer funds it from their own wallet. Send them this link or QR code.</p>
          </div>
        </div>

        <div className="split">
          <Card className="pad-lg">
            <Field label="Fund link" htmlFor="shareLink">
              <input id="shareLink" readOnly value={shareLink} className="mono" onFocus={(event) => event.target.select()} />
            </Field>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(shareLink);
                  push("success", "Link copied");
                }}
              >
                Copy link
              </button>
              <Link className="btn secondary" href={`/escrow/${created.dealId}`}>
                Open deal page
              </Link>
            </div>
            <p className="small muted" style={{ marginTop: 14 }}>
              Deal ID: <span className="mono">{created.dealId}</span>
            </p>
            <p className="small muted">
              Transaction:{" "}
              <a
                className="link mono"
                href={`${NETWORKS[DEFAULT_CHAIN].explorer}/tx/${created.txHash}`}
                target="_blank"
                rel="noreferrer"
              >
                {shortenAddress(created.txHash, 10)}
              </a>
            </p>
          </Card>

          <Card>
            <div className="stack-sm" style={{ alignItems: "center" }}>
              <h2 style={{ fontSize: 17 }}>Scan to fund</h2>
              <div style={{ background: "#fff", padding: 12, borderRadius: 12 }}>
                <QRCodeSVG value={shareLink} size={190} />
              </div>
              <p className="small muted" style={{ textAlign: "center" }}>
                The importer connects their wallet, approves {TOKEN_SYMBOL} once, then funds in a second
                step. Both steps are shown on the deal page.
              </p>
            </div>
          </Card>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <ToastStack toasts={toasts} onDismiss={dismiss} />
      <div className="pagehead">
        <div>
          <div className="eyebrow">Step 1 of 2 · terms</div>
          <h1>Open a trade deal</h1>
          <p>
            You are the exporter. The importer funds {TOKEN_SYMBOL} into the contract, you ship, and
            approval releases the money immediately.
          </p>
        </div>
      </div>

      {walletError ? (
        <div style={{ marginBottom: 14 }}>
          <Alert tone="danger">{walletError}</Alert>
        </div>
      ) : null}
      {error ? (
        <div style={{ marginBottom: 14 }}>
          <Alert tone="danger">{error}</Alert>
        </div>
      ) : null}

      <div className="split">
        <Card className="pad-lg">
          <form className="form" onSubmit={create} noValidate>
            <Field label="Importer address" htmlFor="importer" hint="The buyer who funds the escrow." error={fieldErrors.importer?.[0]}>
              <input
                id="importer"
                className="mono"
                spellCheck={false}
                value={form.importer}
                onChange={(event) => setForm({...form, importer: event.target.value})}
                placeholder="0x…"
              />
            </Field>

            <div className="form-grid">
              <Field label={`Amount (${TOKEN_SYMBOL})`} htmlFor="amount" error={fieldErrors.amount?.[0]}>
                <input
                  id="amount"
                  inputMode="decimal"
                  value={form.amount}
                  onChange={(event) => setForm({...form, amount: event.target.value})}
                  placeholder="12500.00"
                />
              </Field>
              <Field label="Export deadline (days)" htmlFor="deadline" hint="1–365 days from now." error={fieldErrors.exportDeadlineDays?.[0]}>
                <input
                  id="deadline"
                  inputMode="numeric"
                  value={form.exportDeadlineDays}
                  onChange={(event) => setForm({...form, exportDeadlineDays: event.target.value})}
                />
              </Field>
              <Field label="Dispute window (days)" htmlFor="window" hint="0–90 days after the deadline." error={fieldErrors.disputeWindowDays?.[0]}>
                <input
                  id="window"
                  inputMode="numeric"
                  value={form.disputeWindowDays}
                  onChange={(event) => setForm({...form, disputeWindowDays: event.target.value})}
                />
              </Field>
              <Field label="Arbiter address" htmlFor="arbiter" hint="A neutral third party, not you or the importer." error={fieldErrors.arbiter?.[0]}>
                <input
                  id="arbiter"
                  className="mono"
                  spellCheck={false}
                  value={form.arbiter}
                  onChange={(event) => setForm({...form, arbiter: event.target.value})}
                  placeholder="0x…"
                />
              </Field>
            </div>

            {!wallet ? (
              <button className="btn secondary" type="button" onClick={() => void connect()} disabled={connecting}>
                {connecting ? "Connecting…" : "Connect the exporter wallet"}
              </button>
            ) : (
              <p className="small muted">
                Exporter wallet: <span className="mono">{wallet.account}</span>
              </p>
            )}

            <button className="btn" type="submit" disabled={busy || !wallet}>
              {busy ? "Opening…" : "Open deal"}
            </button>
          </form>
        </Card>

        <div className="stack">
          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 8 }}>What happens next</h2>
            <ol className="stack-sm small muted" style={{ paddingLeft: 18, margin: 0 }}>
              <li>The importer approves {TOKEN_SYMBOL} and funds in two guided steps.</li>
              <li>You mark the shipment and attach an evidence hash.</li>
              <li>The importer approves and you are paid at once, minus the {100} bps fee.</li>
              <li>If they stay silent, you claim after the deadline plus the dispute window.</li>
            </ol>
          </Card>
          <Alert tone="info" title="Chain">
            {NETWORKS[DEFAULT_CHAIN].name} · chain {NETWORKS[DEFAULT_CHAIN].chainId}
          </Alert>
        </div>
      </div>
    </Shell>
  );
}
