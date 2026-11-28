export type { ChainKey } from "./types";
export type { ChainKey as ConfigChainKey } from "./config";

export function clearLedger(merchantId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(`gateway_ledger:${merchantId}`);
}

