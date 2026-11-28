export type ChainKey = "polygon-amoy";

export type MerchantStatus = "pending_kyc" | "testnet_active" | "suspended";

export type MerchantProfile = {
  _id: string;
  name: string;
  tradeLicense: string;
  emirate: string;
  category: string;
  settlementPreference: "stablecoin" | "partner-fiat";
  walletAddress: string;
  email: string;
  status: MerchantStatus;
  createdAt: string;
  updatedAt: string;
  __v: number;
};

export type MerchantSummary = {
  merchant: MerchantProfile;
};

export type AuthResponse = {
  token: string;
  merchantId: string;
  name?: string;
  walletAddress?: string;
  status?: MerchantStatus;
};

export type OnboardingFieldErrors = Partial<
  Record<
    | "name"
    | "tradeLicense"
    | "emirate"
    | "category"
    | "settlementPreference"
    | "walletAddress"
    | "email"
    | "password",
    string[]
  >
>;

export type DealView = {
  dealId: string;
  exporter: string;
  importer: string;
  arbiter: string;
  amount: string;
  exportDeadline: number;
  disputeWindow: number;
  shippedAt: number;
  disputedAt: number;
  resolutionBps: number;
  votes: number;
  importerSigned: boolean;
  exporterSigned: boolean;
  status: number;
};
