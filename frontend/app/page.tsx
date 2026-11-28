import Link from "next/link";
import Shell from "../components/Shell";
import { ESCROW_DEPLOYED, NETWORKS, TOKEN_SYMBOL, type ChainKey } from "../lib/config";

const STEPS = [
  {
    eyebrow: "01 · Open",
    title: "Open a trade escrow deal",
    body: "An exporter and importer agree on an amount, deadline and arbiter, and open a deal on Polygon Amoy."
  },
  {
    eyebrow: "02 · Fund",
    title: "Fund the escrow",
    body: `The importer funds the deal in ${TOKEN_SYMBOL} test tokens, locking the amount in the TradeEscrow contract.`
  },
  {
    eyebrow: "03 · Settle",
    title: "Ship, approve and claim",
    body: "The exporter marks the deal shipped, both parties approve, and either party can claim after the export deadline."
  }
];

export default function Home() {
  return (
    <Shell>
      <main className="hero">
        <div className="eyebrow">Export escrow · Polygon Amoy</div>
        <h1>Trade escrow for cross-border exports.</h1>
        <p>
          A single-chain non-custodial escrow product on Polygon Amoy. Exporters and importers open deals,
          fund them in a mock stablecoin, and settle through explicit on-chain actions with an optional arbiter.
        </p>
        <div className="btn-row" style={{ marginTop: 28 }}>
          <Link className="btn" href="/escrow">
            Open a deal
          </Link>
          <Link className="btn secondary" href="/register">
            Create merchant account
          </Link>
        </div>
        {!ESCROW_DEPLOYED ? (
          <div className="notice" style={{ marginTop: 18 }}>
            TradeEscrow is not configured. Set NEXT_PUBLIC_POLYGON_ESCROW_ADDRESS to enable on-chain deals.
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
          <h2 style={{ fontSize: 17, marginBottom: 12 }}>Supported network</h2>
          <div className="stack-sm">
            {(Object.keys(NETWORKS) as ChainKey[]).map((chain) => (
              <div className="cluster" key={chain} style={{ justifyContent: "space-between" }}>
                <span>{NETWORKS[chain].name}</span>
                <span className="badge neutral">chain {NETWORKS[chain].chainId}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2 style={{ fontSize: 17, marginBottom: 12 }}>What works today</h2>
          <ul className="stack-sm small muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Merchant onboarding, login and session handling.</li>
            <li>Escrow deal creation and on-chain funding.</li>
            <li>Ship, approve, claim, reclaim, cancel and dispute flows.</li>
            <li>Arbiter resolution and resolution voting.</li>
          </ul>
        </div>
      </section>

      <div className="notice" style={{ marginTop: 22 }}>
        Important: this build uses {TOKEN_SYMBOL}, a mock test token. It does not process real AED,
        official DDSC, AE Coin, or fiat settlement, and no production credentials belong in it.
      </div>
    </Shell>
  );
}
