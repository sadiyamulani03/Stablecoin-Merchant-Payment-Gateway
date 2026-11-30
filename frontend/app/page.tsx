import Link from "next/link";
import Shell from "../components/Shell";
import { DEFAULT_CHAIN, DEPLOYMENTS, DEPLOYMENT_ADDRESSES_MISSING, NETWORKS, TOKEN_SYMBOL } from "../lib/config";
import { shortenAddress } from "../lib/format";

const STEPS = [
  {
    eyebrow: "01 · Open",
    title: "Agree the terms",
    body: "The exporter sets the importer, amount, export deadline, dispute window and a neutral arbiter. Terms are hashed into the deal ID along with a salt, so they can be reused."
  },
  {
    eyebrow: "02 · Fund",
    title: "Importer locks the money",
    body: `The importer approves ${TOKEN_SYMBOL} once and funds the escrow in a second, guided step. The contract verifies the balance actually arrived.`
  },
  {
    eyebrow: "03 · Settle",
    title: "Ship, approve, get paid",
    body: "Approval pays the exporter immediately, minus a fee capped at 5%. A silent importer is handled by the deadline claim; a dispute is split pro-rata by the arbiter."
  }
];

export default function Home() {
  return (
    <Shell>
      <main className="hero">
        <div className="eyebrow">Export escrow · {NETWORKS[DEFAULT_CHAIN].name}</div>
        <h1>Trade escrow for cross-border exports.</h1>
        <p>
          A non-custodial escrow dApp for exporters and importers. Funds sit in a contract, not with a
          platform, and every state change is an on-chain event you can audit.
        </p>
        <div className="btn-row" style={{ marginTop: 28 }}>
          <Link className="btn" href="/escrow">
            Open the app
          </Link>
          <Link className="btn secondary" href="/login">
            Sign in with a wallet
          </Link>
        </div>
        {DEPLOYMENT_ADDRESSES_MISSING ? (
          <div className="notice" style={{ marginTop: 18 }}>
            Contracts are not configured in deployments/{NETWORKS[DEFAULT_CHAIN].chainId}.json.
          </div>
        ) : null}
      </main>

      <section className="grid" aria-label="How it works">
        {STEPS.map((step) => (
          <div className="card" key={step.eyebrow}>
            <div className="eyebrow">{step.eyebrow}</div>
            <h3 style={{ fontSize: 17, margin: "10px 0 8px" }}>{step.title}</h3>
            <p className="muted small">{step.body}</p>
          </div>
        ))}
      </section>

      <section className="grid-2" style={{ marginTop: 20 }}>
        <div className="card">
          <h2 style={{ fontSize: 17, marginBottom: 12 }}>Deployed contract</h2>
          <p className="small muted mono">{shortenAddress(DEPLOYMENTS[DEFAULT_CHAIN].escrow, 10)}</p>
          <p className="small muted" style={{ marginTop: 8 }}>
            Network: {NETWORKS[DEFAULT_CHAIN].name} (chain {NETWORKS[DEFAULT_CHAIN].chainId})
          </p>
        </div>

        <div className="card">
          <h2 style={{ fontSize: 17, marginBottom: 12 }}>What works today</h2>
          <ul className="stack-sm small muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Wallet sign-in (EIP-4361) with an httpOnly session cookie.</li>
            <li>Role-aware deals dashboard for exporter, importer and arbiter.</li>
            <li>Two-step approve + fund, evidence hashes and pro-rata dispute settlement.</li>
            <li>Event indexer, timeline and Etherscan links.</li>
          </ul>
        </div>
      </section>

      <div className="notice" style={{ marginTop: 22 }}>
        Testnet only: {TOKEN_SYMBOL} is a mock token with no real value. This is not a licensed
        payment service and does not process real AED or official DDSC.
      </div>
    </Shell>
  );
}
