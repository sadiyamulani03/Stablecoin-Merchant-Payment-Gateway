export type ChainKey = string;

export type MerchantStatus = "pending_kyc" | "testnet_active" | "suspended";

export type MerchantProfile = {
  id: string;
  name: string | null;
  tradeLicense: string | null;
  emirate: string | null;
  category: string | null;
  settlementPreference: "stablecoin" | "partner-fiat";
  walletAddress: string;
  status: MerchantStatus;
  createdAt: string;
  updatedAt: string;
};

export type DealSummary = {
  dealId: string;
  exporter: string;
  importer: string;
  arbiter: string;
  treasury: string;
  amountRaw: string;
  amount: string;
  feeBps: number;
  exportDeadline: number;
  disputeWindow: number;
  shippedAt: number;
  disputedAt: number;
  resolutionBps: number;
  status: number;
  statusName: string;
  evidenceHash: string;
};

export type DealEventView = {
  id: string;
  name: string;
  blockNumber: number;
  txHash: string;
  logIndex: number;
  args: Record<string, string | number | boolean>;
};

export type DealDetail = {
  source: "chain" | "index";
  stale?: boolean;
  warning?: string;
  chainId: number;
  explorer: string;
  token: { address: string; symbol: string; decimals: number };
  deal: DealSummary;
  timeline: DealEventView[];
};

export type OnboardingFieldErrors = Partial<
  Record<"name" | "tradeLicense" | "emirate" | "category" | "settlementPreference", string[]>
>;
