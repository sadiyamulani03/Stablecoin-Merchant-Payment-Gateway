"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { BrowserProvider, isAddress, type Signer } from "ethers";
import { useAccount, useSwitchChain } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import Shell from "../../components/Shell";
import { useSession } from "../../components/SessionProvider";
import { Alert, Badge, Card, Field, KeyValue, SkeletonLines } from "../../components/ui";
import { getWalletSession } from "../../lib/auth";
import {
  DEFAULT_CHAIN,
  DEPLOYMENTS,
  ESCROW_ADDRESS,
  ESCROW_DEPLOYED,
  NETWORKS,
  TOKEN_SYMBOL
} from "../../lib/config";
import {
  approveDeal,
  cancelUnfunded,
  claimAfterDeadline,
  disputeDeal,
  fundDeal,
  markShipped,
  openDeal,
  readEscrowDeal,
  readTokenDecimals,
  readWalletBalance,
  reclaimIfNotShipped,
  resolveTimeout,
  signResolution,
  type EscrowDeal,
  type WalletBalance
} from "../../lib/escrow";
import {
  dealStatusMeta,
  explorerTxUrl,
  formatDateTime,
  formatUnitsSafe,
  shortenAddress
} from "../../lib/format";
import { isAppKitConfigured } from "../../lib/appkit";
import {
  connectAccount,
  describeWalletError,
  ensureChain,
  signerFor,
  type Eip1193Provider
} from "../../lib/wallet";

const CHAIN = DEFAULT_CHAIN;

type Wallet = { provider: BrowserProvider; account: string; walletName: string };

type WorkspaceProps = {
  wallet: Wallet | null;
  walletError: string;
  connecting: boolean;
  onConnect: () => void;
};

const INITIAL_FORM = {
  importer: "",
  amount: "",
  exportDeadlineDays: "30",
  disputeWindowDays: "7",
  arbiter: ""
};

type Message = { tone: "success" | "danger" | "info"; text: string };

function EscrowWorkspace({ wallet, walletError, connecting, onConnect }: WorkspaceProps) {
  const deployment = DEPLOYMENTS[CHAIN];
  const configured = Boolean(deployment.token && deployment.escrow);

  const [form, setForm] = useState(INITIAL_FORM);
  const [dealId, setDealId] = useState("");
  const [deal, setDeal] = useState<EscrowDeal | null>(null);
  const [evidence, setEvidence] = useState("");
  const [resolutionBps, setResolutionBps] = useState("5000");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState<Message | null>(null);
  const [txHash, setTxHash] = useState("");
  const [tokenDecimals, setTokenDecimals] = useState<number | null>(null);
  const [walletBalance, setWalletBalance] = useState<WalletBalance | null>(null);

  const status = dealStatusMeta(deal?.status);

  const signerForWallet = useCallback(async (): Promise<Signer> => {
    if (!wallet) throw new Error("Connect a wallet first.");
    return signerFor(wallet.provider, wallet.account);
  }, [wallet]);

  // Read from the token contract so the copy matches whatever scale the deployment uses.
  useEffect(() => {
    if (!wallet) return;
    let cancelled = false;
    readTokenDecimals(CHAIN, wallet.provider)
      .then((value) => {
        if (!cancelled) setTokenDecimals(value);
      })
      .catch(() => {
        if (!cancelled) setTokenDecimals(null);
      });
    return () => {
      cancelled = true;
    };
  }, [wallet]);

  // Read the wallet's token balance along with the token's live decimals.
  useEffect(() => {
    if (!wallet) return;
    let cancelled = false;
    readWalletBalance(wallet.provider, wallet.account)
      .then((value) => {
        if (!cancelled) setWalletBalance(value);
      })
      .catch(() => {
        if (!cancelled) setWalletBalance({ balance: BigInt(0), decimals: 0, readFailed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [wallet]);

  // openDeal rejects a zero amount, so an all-zero deal means it does not exist.
  const fetchDeal = useCallback(
    async (id: string) => {
      if (!wallet) throw new Error("Connect a wallet to read a deal.");
      const loaded = await readEscrowDeal(wallet.provider, id);
      return loaded.amount === BigInt(0) ? null : loaded;
    },
    [wallet]
  );

  const loadDeal = useCallback(
    async (rawId: string) => {
      const trimmed = rawId.trim();
      if (!trimmed) {
        setMessage({ tone: "danger", text: "Enter a deal ID." });
        return;
      }
      if (!wallet) {
        setMessage({ tone: "info", text: "Connect a wallet to read a deal." });
        return;
      }
      setBusy("refresh");
      try {
        const loaded = await fetchDeal(trimmed);
        setDeal(loaded);
        if (!loaded) {
          setMessage({ tone: "danger", text: "No deal exists with that ID on Polygon Amoy." });
          return;
        }
        setDealId(trimmed);
        setMessage(null);
      } catch (error) {
        setDeal(null);
        setMessage({ tone: "danger", text: describeWalletError(error) });
      } finally {
        setBusy("");
      }
    },
    [fetchDeal, wallet]
  );

  const run = useCallback(
    async (label: string, action: (signer: Signer) => Promise<string>) => {
      setBusy(label);
      setMessage(null);
      setTxHash("");
      try {
        const signer = await signerForWallet();
        const hash = await action(signer);
        setTxHash(hash);
        setMessage({ tone: "success", text: `${label} confirmed.` });
        if (dealId.trim()) {
          try {
            setDeal(await fetchDeal(dealId));
          } catch {
            // The transaction succeeded, so keep the confirmation rather than replacing it.
          }
        }
      } catch (error) {
        setMessage({ tone: "danger", text: describeWalletError(error) });
      } finally {
        setBusy("");
      }
    },
    [dealId, fetchDeal, signerForWallet]
  );

  async function submitOpen(event: React.FormEvent) {
    event.preventDefault();
    const importer = form.importer.trim();
    const arbiter = form.arbiter.trim();

    if (!isAddress(importer)) {
      setMessage({ tone: "danger", text: "Enter a valid importer address." });
      return;
    }
    if (!isAddress(arbiter)) {
      setMessage({ tone: "danger", text: "Enter a valid arbiter address." });
      return;
    }

    setBusy("Open deal");
    setMessage(null);
    setTxHash("");
    try {
      const signer = await signerForWallet();
      const opened = await openDeal(signer, CHAIN, {
        importer,
        amount: form.amount,
        exportDeadlineDays: form.exportDeadlineDays,
        disputeWindowDays: form.disputeWindowDays,
        arbiter
      });
      setTxHash(opened.txHash);
      setMessage({
        tone: "success",
        text: "Deal opened. The importer funds it next to lock the amount in escrow."
      });
      if (opened.dealId) {
        setDealId(opened.dealId);
        try {
          setDeal(await fetchDeal(opened.dealId));
        } catch {
          // The deal is open; the panel can be refreshed with Load deal.
        }
      }
    } catch (error) {
      setMessage({ tone: "danger", text: describeWalletError(error) });
    } finally {
      setBusy("");
    }
  }

  const account = wallet?.account.toLowerCase();
  const isExporter = Boolean(account && deal && account === deal.exporterAddress.toLowerCase());
  const isImporter = Boolean(account && deal && account === deal.importerAddress.toLowerCase());
  const isArbiter = Boolean(account && deal && account === deal.arbiterAddress.toLowerCase());
  const disabled = busy !== "";

  const walletBalanceItems = (
    deployment: { token: string; escrow: string },
    balance: WalletBalance,
    account: string
  ) => [
    {
      label: "Token address",
      value: (
        <span className="mono" title={deployment.token}>
          {shortenAddress(deployment.token, 6)}
        </span>
      )
    },
    { label: "Symbol", value: TOKEN_SYMBOL },
    {
      label: "Decimals",
      value: balance.readFailed ? "—" : `${balance.decimals}`
    },
    {
      label: "Your balance",
      value: balance.readFailed
        ? "could not be read on chain"
        : `${formatUnitsSafe(balance.balance, balance.decimals)} ${TOKEN_SYMBOL}`
    }
  ];

  const walletAccount = wallet?.account ?? "";

  return (
    <Shell>
      <div className="pagehead">
        <div>
          <div className="eyebrow">Export escrow · Polygon Amoy</div>
          <h1>Trade Escrow</h1>
          <p>
            Open, fund and settle a trade deal. The importer locks {TOKEN_SYMBOL} in the contract, the
            exporter ships, and the importer approves the release.
          </p>
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <Alert tone={ESCROW_DEPLOYED ? "info" : "danger"} title="Escrow contract">
          <span className="mono">{ESCROW_ADDRESS || "Not configured"}</span>{" "}
          {ESCROW_DEPLOYED ? "· deployed" : "· set NEXT_PUBLIC_POLYGON_ESCROW_ADDRESS"}
        </Alert>
      </div>

      {!configured ? (
        <div style={{ marginBottom: 18 }}>
          <Alert tone="danger" title="Missing contract addresses">
            Set NEXT_PUBLIC_POLYGON_ESCROW_ADDRESS and NEXT_PUBLIC_POLYGON_TOKEN_ADDRESS, then redeploy the
            frontend.
          </Alert>
        </div>
      ) : null}

      {walletError ? (
        <div style={{ marginBottom: 18 }}>
          <Alert tone="danger">{walletError}</Alert>
        </div>
      ) : null}

      {message ? (
        <div style={{ marginBottom: 18 }}>
          <Alert tone={message.tone}>{message.text}</Alert>
        </div>
      ) : null}

      {txHash ? (
        <p className="small muted" style={{ marginBottom: 18 }}>
          Transaction:{" "}
          <a
            className="link mono"
            href={explorerTxUrl(CHAIN, txHash) ?? "#"}
            target="_blank"
            rel="noreferrer"
          >
            {shortenAddress(txHash, 10)}
          </a>
        </p>
      ) : null}

      <div className="split">
        <div className="stack">
          <Card>
            <div className="cluster" style={{ justifyContent: "space-between", marginBottom: 14 }}>
              <h2 style={{ fontSize: 17 }}>Your wallet</h2>
              {wallet ? <Badge tone="success">Connected</Badge> : <Badge tone="pending">Not connected</Badge>}
            </div>
            {wallet ? (
              <KeyValue
                items={[
                  { label: "Account", value: <span className="mono">{wallet.account}</span> },
                  { label: "Wallet", value: wallet.walletName },
                  { label: "Network", value: NETWORKS[CHAIN].name }
                ]}
              />
            ) : (
              <>
                <p className="small muted" style={{ marginBottom: 12 }}>
                  Connect the wallet that will open, fund or approve this deal — the wallet from Google
                  or email sign-in, or a browser wallet.
                </p>
                <button className="btn" type="button" onClick={onConnect} disabled={connecting}>
                  {connecting ? "Connecting…" : "Connect wallet"}
                </button>
              </>
            )}
          </Card>

          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 4 }}>Token</h2>
            <p className="small muted" style={{ marginBottom: 12 }}>
              The token this escrow reads on Polygon Amoy. Amounts use its live decimals from the
              contract, not a hardcoded value.
            </p>
            {walletBalance ? (
              <KeyValue
                items={[...walletBalanceItems(deployment, walletBalance, walletAccount)]}
              />
            ) : (
              <p className="small muted">Connect a wallet to read the token and your balance.</p>
            )}
          </Card>

          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 4 }}>Open a deal</h2>
            <p className="small muted" style={{ marginBottom: 14 }}>
              Runs as the exporter: the connected wallet becomes the seller. Amounts are in{" "}
              {TOKEN_SYMBOL}
              {wallet && tokenDecimals !== null ? ` (${tokenDecimals} decimals)` : ""}.
            </p>
            <form className="form" onSubmit={submitOpen} noValidate>
              <Field label="Importer address" htmlFor="importer" hint="The buyer that funds the escrow.">
                <input
                  id="importer"
                  name="importer"
                  spellCheck={false}
                  value={form.importer}
                  onChange={(event) => setForm({ ...form, importer: event.target.value })}
                  placeholder="0x…"
                />
              </Field>

              <div className="form-grid">
                <Field label={`Amount (${TOKEN_SYMBOL})`} htmlFor="amount">
                  <input
                    id="amount"
                    name="amount"
                    inputMode="decimal"
                    value={form.amount}
                    onChange={(event) => setForm({ ...form, amount: event.target.value })}
                    placeholder="1250.00"
                  />
                </Field>

                <Field label="Export deadline (days)" htmlFor="exportDeadlineDays">
                  <input
                    id="exportDeadlineDays"
                    name="exportDeadlineDays"
                    inputMode="numeric"
                    value={form.exportDeadlineDays}
                    onChange={(event) => setForm({ ...form, exportDeadlineDays: event.target.value })}
                  />
                </Field>

                <Field label="Dispute window (days)" htmlFor="disputeWindowDays">
                  <input
                    id="disputeWindowDays"
                    name="disputeWindowDays"
                    inputMode="numeric"
                    value={form.disputeWindowDays}
                    onChange={(event) => setForm({ ...form, disputeWindowDays: event.target.value })}
                  />
                </Field>

                <Field label="Arbiter address" htmlFor="arbiter" hint="Resolves disputes only.">
                  <input
                    id="arbiter"
                    name="arbiter"
                    spellCheck={false}
                    value={form.arbiter}
                    onChange={(event) => setForm({ ...form, arbiter: event.target.value })}
                    placeholder="0x…"
                  />
                </Field>
              </div>

              <button className="btn" type="submit" disabled={disabled || !wallet}>
                {busy === "Open deal" ? "Opening…" : "Open deal"}
              </button>
            </form>
          </Card>
        </div>

        <div className="stack">
          <Card>
            <h2 style={{ fontSize: 17, marginBottom: 4 }}>Find a deal</h2>
            <p className="small muted" style={{ marginBottom: 14 }}>
              Paste a deal ID to read it from the contract. Reading needs any connected wallet.
            </p>
            <div className="form">
              <Field label="Deal ID" htmlFor="dealId">
                <input
                  id="dealId"
                  name="dealId"
                  spellCheck={false}
                  className="mono"
                  value={dealId}
                  onChange={(event) => setDealId(event.target.value)}
                  placeholder="0x…"
                />
              </Field>
              <button
                className="btn secondary"
                type="button"
                onClick={() => void loadDeal(dealId)}
                disabled={disabled || !wallet}
              >
                {busy === "refresh" ? "Loading…" : "Load deal"}
              </button>
            </div>
          </Card>

          {deal ? (
            <Card>
              <div className="cluster" style={{ justifyContent: "space-between", marginBottom: 14 }}>
                <h2 style={{ fontSize: 17 }}>Deal state</h2>
                <Badge tone={status.tone}>{status.label}</Badge>
              </div>

              <KeyValue
                items={[
                  {
                    label: "Amount",
                    value: deal.tokenReadFailed
                      ? "—"
                      : `${formatUnitsSafe(deal.amount, deal.tokenDecimals)} ${TOKEN_SYMBOL}`
                  },
                  {
                    label: "Exporter",
                    value: (
                      <span className="mono" title={deal.exporterAddress}>
                        {deal.exporter}
                        {isExporter ? " (you)" : ""}
                      </span>
                    )
                  },
                  {
                    label: "Importer",
                    value: (
                      <span className="mono" title={deal.importerAddress}>
                        {deal.importer}
                        {isImporter ? " (you)" : ""}
                      </span>
                    )
                  },
                  {
                    label: "Arbiter",
                    value: (
                      <span className="mono" title={deal.arbiterAddress}>
                        {deal.arbiter}
                        {isArbiter ? " (you)" : ""}
                      </span>
                    )
                  },
                  {
                    label: "Export deadline",
                    value: formatDateTime(Number(deal.exportDeadline) * 1000)
                  },
                  {
                    label: "Dispute window",
                    value: `${Math.round(Number(deal.disputeWindow) / 86400)} days`
                  },
                  {
                    label: "Shipped at",
                    value: deal.shippedAt === BigInt(0) ? "—" : formatDateTime(Number(deal.shippedAt) * 1000)
                  },
                  { label: "Resolution", value: `${deal.resolutionBps} bps` },
                  {
                    label: "Escrow balance",
                    value: deal.tokenReadFailed
                      ? "—"
                      : `${formatUnitsSafe(deal.tokenBalance, deal.tokenDecimals)} ${TOKEN_SYMBOL}`
                  }
                ]}
              />

              {deal.status === 1 && isExporter ? (
                <div style={{ marginTop: 16 }}>
                  <Field
                    label="Shipping evidence reference"
                    htmlFor="evidence"
                    hint="Optional. Hashed and sent with the transaction, but the contract does not store it — it appears only in that transaction's calldata."
                  >
                    <input
                      id="evidence"
                      name="evidence"
                      value={evidence}
                      onChange={(event) => setEvidence(event.target.value)}
                      placeholder="BL-2026-0042"
                    />
                  </Field>
                </div>
              ) : null}

              {deal.status === 6 && isArbiter ? (
                <div style={{ marginTop: 16 }}>
                  <Field
                    label="Resolution signal (basis points)"
                    htmlFor="resolutionBps"
                    hint="Recorded as a signal only — it does not split the amount. The timeout resolution pays the whole amount to one side: above 5000 bps to the importer, otherwise to the exporter."
                  >
                    <input
                      id="resolutionBps"
                      name="resolutionBps"
                      inputMode="numeric"
                      value={resolutionBps}
                      onChange={(event) => setResolutionBps(event.target.value)}
                    />
                  </Field>
                </div>
              ) : null}

              <div className="btn-row" style={{ marginTop: 16, flexWrap: "wrap" }}>
                {deal.status === 0 && isImporter ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={disabled}
                    onClick={() => void run("Fund deal", (signer) => fundDeal(signer, CHAIN, deal.dealId))}
                  >
                    {busy === "Fund deal" ? "Funding…" : "Approve + fund"}
                  </button>
                ) : null}

                {deal.status === 0 && (isExporter || isImporter) ? (
                  <button
                    className="btn ghost"
                    type="button"
                    disabled={disabled}
                    onClick={() => void run("Cancel deal", (signer) => cancelUnfunded(signer, CHAIN, deal.dealId))}
                  >
                    Cancel deal
                  </button>
                ) : null}

                {deal.status === 1 && isExporter ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void run("Mark shipped", (signer) =>
                        markShipped(signer, CHAIN, deal.dealId, evidence.trim())
                      )
                    }
                  >
                    {busy === "Mark shipped" ? "Submitting…" : "Mark shipped"}
                  </button>
                ) : null}

                {deal.status === 1 && isImporter ? (
                  <button
                    className="btn secondary"
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void run("Reclaim", (signer) => reclaimIfNotShipped(signer, CHAIN, deal.dealId))
                    }
                  >
                    Reclaim (after deadline)
                  </button>
                ) : null}

                {deal.status === 2 && (isImporter || isArbiter) ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={disabled}
                    onClick={() => void run("Approve", (signer) => approveDeal(signer, CHAIN, deal.dealId))}
                  >
                    {busy === "Approve" ? "Approving…" : "Approve shipment"}
                  </button>
                ) : null}

                {deal.status === 2 ? (
                  <button
                    className="btn danger"
                    type="button"
                    disabled={disabled || !(isExporter || isImporter || isArbiter)}
                    onClick={() => void run("Dispute", (signer) => disputeDeal(signer, CHAIN, deal.dealId))}
                  >
                    Raise dispute
                  </button>
                ) : null}

                {deal.status === 3 && isExporter ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void run("Claim", (signer) => claimAfterDeadline(signer, CHAIN, deal.dealId))
                    }
                  >
                    Claim after window
                  </button>
                ) : null}

                {deal.status === 6 && isArbiter ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void run("Sign resolution", (signer) =>
                        signResolution(signer, CHAIN, deal.dealId, Number(resolutionBps))
                      )
                    }
                  >
                    Sign resolution
                  </button>
                ) : null}

                {deal.status === 6 ? (
                  <button
                    className="btn secondary"
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      void run("Resolve timeout", (signer) => resolveTimeout(signer, CHAIN, deal.dealId))
                    }
                  >
                    Resolve timeout
                  </button>
                ) : null}

                <button
                  className="btn ghost"
                  type="button"
                  disabled={disabled}
                  onClick={() => void loadDeal(dealId)}
                >
                  Refresh
                </button>
              </div>

              <p className="small muted" style={{ marginTop: 12 }}>
                Deal ID: <span className="mono">{deal.dealId}</span>
              </p>
            </Card>
          ) : null}
        </div>
      </div>
    </Shell>
  );
}

/// Wallet state and error handling are identical for both wallet sources; only the way a provider is
/// obtained differs, so each wrapper supplies that one step.
function useWalletState() {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [walletError, setWalletError] = useState("");
  const [connecting, setConnecting] = useState(false);

  const connect = useCallback(async (acquire: () => Promise<Wallet>) => {
    setConnecting(true);
    setWalletError("");
    try {
      setWallet(await acquire());
    } catch (error) {
      setWalletError(describeWalletError(error));
    } finally {
      setConnecting(false);
    }
  }, []);

  return { wallet, walletError, connecting, connect };
}

function InjectedWalletEscrow() {
  const { wallet, walletError, connecting, connect } = useWalletState();

  const acquire = useCallback(async (): Promise<Wallet> => {
    const { provider, account } = await connectAccount();
    await ensureChain(provider, CHAIN);
    return { provider, account, walletName: "Browser wallet" };
  }, []);

  return (
    <EscrowWorkspace
      wallet={wallet}
      walletError={walletError}
      connecting={connecting}
      onConnect={() => void connect(acquire)}
    />
  );
}

function AppKitWalletEscrow() {
  const { open } = useAppKit();
  const { address, isConnected, connector } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { wallet, walletError, connecting, connect } = useWalletState();
  const acquiredFor = useRef<string | null>(null);

  // The AppKit sheet performs the connection itself, so this waits for it and then builds the same
  // provider/account pair the injected path builds by hand. Reconnecting the same account keeps the
  // wallet it already acquired; switching accounts re-runs this.
  useEffect(() => {
    if (!isConnected || !address || !connector) return;
    const key = `${connector.id}:${address.toLowerCase()}`;
    if (acquiredFor.current === key) return;
    acquiredFor.current = key;

    void connect(async () => {
      await switchChainAsync({ chainId: NETWORKS[CHAIN].chainId });
      const ethereum = (await connector.getProvider()) as Eip1193Provider;
      return {
        provider: new BrowserProvider(ethereum),
        account: address,
        walletName: connector.name
      };
    });
  }, [address, connect, connector, isConnected, switchChainAsync]);

  // A wallet disconnected in the sheet must not leave the page looking connected.
  const active = isConnected ? wallet : null;

  return (
    <EscrowWorkspace
      wallet={active}
      walletError={walletError}
      connecting={connecting || (isConnected && !active)}
      onConnect={() => void open()}
    />
  );
}

const subscribeToStorage = () => () => {};

/// A merchant is signed in with a merchant session (email/password) or, after Google or email
/// sign-in, with a wallet session. Nothing on this page is usable without one.
function useSignedIn(): { signedIn: boolean; isResolved: boolean } {
  const { session, isResolved } = useSession();
  const walletAddress = useSyncExternalStore(
    subscribeToStorage,
    () => getWalletSession()?.address ?? null,
    () => null
  );
  return { signedIn: Boolean(session || walletAddress), isResolved };
}

export default function EscrowPage() {
  const router = useRouter();
  const { signedIn, isResolved } = useSignedIn();

  useEffect(() => {
    if (isResolved && !signedIn) router.replace("/login");
  }, [isResolved, router, signedIn]);

  if (!isResolved || !signedIn) {
    return (
      <Shell>
        <div className="pagehead">
          <div>
            <div className="eyebrow">Export escrow · Polygon Amoy</div>
            <h1>Trade Escrow</h1>
            <p>Sign in to open and manage escrow deals.</p>
          </div>
        </div>
        <Card>
          <p className="small muted" style={{ marginBottom: 12 }}>
            Sign in with Google or email in the Reown wallet sheet, or connect a browser wallet, to
            open, fund and settle deals. The page reads token decimals and your balance from the
            contract on chain, so amounts are scaled by the real token (USDC on Polygon Amoy uses 6
            decimals), not a hardcoded value.
          </p>
          <SkeletonLines count={4} />
        </Card>
      </Shell>
    );
  }

  return isAppKitConfigured() ? <AppKitWalletEscrow /> : <InjectedWalletEscrow />;
}
