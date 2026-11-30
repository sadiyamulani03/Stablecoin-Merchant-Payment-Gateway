import type { ChainKey } from "./config";
import { NETWORKS } from "./config";
export function formatAmount(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "0.00";
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return "0.00";
  return numeric.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDateTime(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC"
  }).format(date);
}

export function formatRelative(value: string | number | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const deltaSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 7],
    ["week", 4.34524],
    ["month", 12],
    ["year", Number.POSITIVE_INFINITY]
  ];
  let duration = deltaSeconds;
  for (const [unit, size] of units) {
    if (Math.abs(duration) < size) return formatter.format(Math.round(duration), unit);
    duration /= size;
  }
  return formatter.format(Math.round(duration), "year");
}

export function shortenAddress(address: string | null | undefined, size = 6): string {
  if (!address) return "—";
  if (address.length <= size * 2 + 2) return address;
  return `${address.slice(0, size)}…${address.slice(-size)}`;
}

export function explorerTxUrl(chain: ChainKey, txHash: string | null | undefined): string | null {
  if (!txHash) return null;
  return `${NETWORKS[chain].explorer}/tx/${txHash}`;
}

export function countdown(targetSeconds: number, nowMs = Date.now()): string {
  const remaining = targetSeconds - Math.floor(nowMs / 1000);
  if (!Number.isFinite(remaining)) return "—";
  if (remaining <= 0) return "passed";
  const days = Math.floor(remaining / 86400);
  const hours = Math.floor((remaining % 86400) / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function rolesFor(
  deal: {exporter: string; importer: string; arbiter: string},
  wallet: string | null | undefined
): ("exporter" | "importer" | "arbiter")[] {
  if (!wallet) return [];
  const target = wallet.toLowerCase();
  const roles: ("exporter" | "importer" | "arbiter")[] = [];
  if (deal.exporter.toLowerCase() === target) roles.push("exporter");
  if (deal.importer.toLowerCase() === target) roles.push("importer");
  if (deal.arbiter.toLowerCase() === target) roles.push("arbiter");
  return roles;
}

export function explorerAddressUrl(chain: ChainKey, address: string | null | undefined): string | null {
  if (!address) return null;
  return `${NETWORKS[chain].explorer}/address/${address}`;
}

export type StatusTone = "pending" | "success" | "danger" | "neutral" | "info";

export function dealStatusMeta(status: number | string | null | undefined): {
  label: string;
  tone: StatusTone;
} {
  if (status == null) return { label: "Not found", tone: "neutral" };
  const n = typeof status === "string" ? Number(status) : status;
  if (!Number.isFinite(n)) return { label: "Unknown", tone: "neutral" };
  switch (n) {
    case 0:
      return { label: "Unfunded", tone: "pending" };
    case 1:
      return { label: "Funded", tone: "success" };
    case 2:
      return { label: "Shipped", tone: "info" };
    case 3:
      return { label: "Disputed", tone: "danger" };
    case 4:
      return { label: "Settled", tone: "success" };
    case 5:
      return { label: "Cancelled", tone: "neutral" };
    default:
      return { label: "Unknown", tone: "neutral" };
  }
}

export function formatUnitsSafe(value: bigint, decimals: number): string {
  const negative = value < BigInt(0);
  const absolute = negative ? -value : value;
  const base = BigInt(10) ** BigInt(decimals);
  const whole = absolute / base;
  const fraction = absolute % base;
  const fractionText = fraction.toString().padStart(decimals, "0");
  const grouped = whole.toLocaleString("en-US");
  return `${negative ? "-" : ""}${grouped}${decimals > 0 ? `.${fractionText}` : ""}`;
}

