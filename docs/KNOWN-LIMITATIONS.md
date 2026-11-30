# Known limitations

This is a **testnet prototype**, not a payment institution.

## Product and money

- **Mock token.** `mDDSC` is a 2-decimal ERC-20 with unrestricted `mint`. It is not USDC, not the
  official DDSC, and has no value. Anyone can mint it.
- **Testnet only.** Polygon Amoy (80002) is a public testnet. Sepolia is allowlisted but has no
  deployment. Nothing here should be pointed at mainnet without an audit and a real stablecoin.
- **Single arbiter.** Each deal names one arbiter who can approve alone or resolve alone. There is no
  2-of-3 panel, no appeal and no slashing. A dishonest or unavailable arbiter is a real risk; the
  timeout backstop pays the exporter after `deadline + 2 × window`, which is not a fair substitute.
- **The platform fee is owner-controlled** within a hard 5% cap and is snapshotted per deal. There is
  no DAO, no timelock and no fee switch governed by users.
- **No upgradability.** Contracts are immutable. A bug requires a new deployment and migration.
- **No fiat rails.** There is no AED settlement, no licensed partner, no bank integration and no
  off-ramp. "Stablecoin" here means the mock ERC-20.
- **No KYC/AML.** Business profiles are stored as typed and never verified. There is no sanctions
  screening, travel-rule handling or transaction monitoring.
- **No refunds after settlement.** Once `_settle` runs, the contract has no clawback. Recovery would
  require the recipient to send funds back.

## Operations

- **Indexer dependency.** The dashboard reads indexed state. If the indexer stops, `GET /api/deals`
  goes stale while `/api/deals/:id` still returns on-chain truth. `source` / `stale` fields make this
  visible rather than silent.
- **Confirmations.** Events are indexed 5 blocks behind the head. A deal may be settled on chain
  before it appears in the list.
- **Reorgs.** The indexer rewinds on a block-hash mismatch, but very deep reorgs and RPCs that lie
  about block hashes are out of scope.
- **Single RPC.** One RPC URL per chain, no failover or quorum.
- **MySQL required for auth and lists.** Without it, auth and deal lists return 503; direct deal
  reads still work.
- **No background job runner.** The indexer runs in the API process; two API replicas would both
  index (idempotent, but wasteful) and neither coordinates the cursor beyond the last writer.

## Regulatory (India / UAE cross-border)

- A tokenised escrow for cross-border goods is likely to touch payments, stored-value or
  trade-finance regulation depending on jurisdiction. In the UAE, accepting or converting dirhams,
  custody and payment initiation are licensed activities; in India, cross-border payments and
  virtual-digital-asset handling have separate regimes (FEMA/RBI and the VDA tax rules).
- This demo deliberately does **not** handle fiat, custody or customer onboarding, because those are
  the licensed parts. A production product needs a licensed partner, legal review per corridor, KYC/AML
  and audited contracts before it holds a single dirham of real value.
- Nothing in this repository is legal, tax or investment advice.

## UX

- Wallet support is injected EVM wallets only (MetaMask and compatible). No WalletConnect, no
  embedded wallet, no account abstraction and no gas sponsorship.
- The importer needs testnet POL for gas before they can fund.
- Dispute evidence is a hash the parties compute off-chain; the dApp does not host documents.
- Error copy covers the contract's custom errors, but wallet-level failures can still surface raw
  provider messages.
