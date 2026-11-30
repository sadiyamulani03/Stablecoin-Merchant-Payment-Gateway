# Pitch

## Problem

A UAE exporter selling to a first-time buyer in India faces a trust gap in both directions:

- The buyer will not wire money to a stranger and hope the goods arrive.
- The seller will not ship without a commitment.

The usual answers are a letter of credit (slow, paper-heavy, bank-intermediated) or a platform
custodian (the platform holds the money and the seller waits days for release). Both add cost and a
counterparty the parties did not choose.

## Wedge

**One corridor, one asset, one contract.** Start with UAE ↔ India SME trade settled in a regulated
dirham stablecoin, with the escrow as the only new piece of infrastructure:

1. The importer's funds sit in a contract, not with us.
2. The exporter is paid the moment the buyer approves.
3. Silence has a deadline; a dispute has a named arbiter and a numeric split.
4. Every step is a public event the buyer, seller, auditor or regulator can replay.

The demo proves the mechanics end to end on testnet: immediate approval payouts, deadline claims,
full refunds on non-shipment, pro-rata arbitration, evidence hashes and an event timeline.

## Fee model

- **100 bps (1%)** of the exporter payout, hard-capped on chain at **500 bps**.
- Snapshotted per deal, so a fee change never touches a live deal.
- Charged only on a successful export payout — **not** on refunds, not on cancellation.
- At $2M monthly GMV that is $20k/month of revenue with no balance-sheet exposure: we never hold
  customer money, so we do not need a lending or custody licence for the escrow itself.

Secondary revenue (roadmap): verified-arbiter subscriptions, document-hash storage, and an API tier
for exporters embedding the fund link in their invoices.

## Market

- Global SME trade is trillions of dollars; the underserved slice is first-time or low-volume
  counterparties where a letter of credit costs more than the margin.
- UAE–India is one of the largest corridors by value and has an active dirham/rupee settlement push,
  which is exactly where a stablecoin escrow removes a correspondent-bank hop.
- Comparable products (escrow-as-a-service, trade-finance platforms) charge 1–3% and still custody
  funds; our differentiator is non-custody plus on-chain settlement evidence.

## Why now

- Regulated dirham stablecoins are moving from pilot to issuance, giving a credible settlement asset.
- Wallets and account abstraction make a "sign in, fund, approve" flow usable without teaching crypto.
- Regulators increasingly accept on-chain audit trails as evidence — the contract emits one by design.

## Roadmap

| Stage | Milestone | What must be true |
|---|---|---|
| Now (demo) | Testnet escrow, indexer, wallet sessions | Done — see `FINAL-REPORT.md` |
| Next | Audit + mainnet-pilot on a regulated stablecoin | Audit closed, token issuer agreement, legal opinion per corridor |
| Then | 2-of-3 arbiter panel with staked arbiters | Panel contract, slashing, appeal window, insurer/partner for disputes |
| Then | Licensed partner rails + KYC/AML | Partner bank/PSP, sanctions screening, travel rule, licensing |
| Later | Multi-corridor, API for exporters, document escrow | Volume, support, compliance operations |

## Honest risks

- **Regulatory.** Escrow plus stablecoin can be a regulated payment or custody activity depending on
  jurisdiction. We start with a licensed partner and a single corridor instead of claiming to be
  unregulated.
- **Arbitration quality.** A single arbiter is a centralisation point; the roadmap replaces it with a
  staked panel and an appeal window. Until then, disputes are only as good as the named arbiter.
- **Token risk.** The demo token is a mock. A production build depends on a regulated issuer, its
  freeze/blacklist policy, and its redemption guarantees.
- **Adoption.** Exporters already have bank relationships; the product must save them time and money
  on the first deal, not ask them to change their whole workflow.
- **Regulatory change.** Stablecoin rules are still moving in both the UAE and India; the design keeps
  fiat and custody out of scope so a rule change narrows the product rather than invalidating it.

## What we are asking for

A pilot corridor with one exporter, one importer and one licensed settlement partner; a security audit
budget; and a legal review of the escrow flow in the UAE and India. The code is ready to be reviewed;
the compliance wrapper is the next build.
