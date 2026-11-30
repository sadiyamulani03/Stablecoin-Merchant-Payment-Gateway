import { isAddress } from "ethers";
import { z } from "zod";

export type FieldErrors = Record<string, string[]>;

export function zodFieldErrors(error: z.ZodError): FieldErrors {
  const flattened = error.flatten().fieldErrors as Record<string, string[] | undefined>;
  return Object.fromEntries(
    Object.entries(flattened).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]))
  );
}

export const newDealSchema = z.object({
  importer: z.string().refine(isAddress, "Enter a valid importer address."),
  arbiter: z.string().refine(isAddress, "Enter a valid arbiter address."),
  amount: z
    .string()
    .min(1, "Enter an amount.")
    .refine((value) => Number(value) > 0 && Number.isFinite(Number(value)), "The amount must be greater than zero."),
  exportDeadlineDays: z
    .string()
    .refine((value) => Number(value) > 0 && Number(value) <= 365, "Choose between 1 and 365 days."),
  disputeWindowDays: z
    .string()
    .refine((value) => Number(value) >= 0 && Number(value) <= 90, "Choose between 0 and 90 days.")
});

export const profileSchema = z.object({
  name: z.string().min(2, "Enter your business name."),
  tradeLicense: z.string().min(2, "Enter the trade licence reference."),
  emirate: z.string().min(2),
  category: z.string().min(2),
  settlementPreference: z.enum(["stablecoin", "partner-fiat"])
});
