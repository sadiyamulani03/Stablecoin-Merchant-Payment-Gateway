import {describe, it, expect} from "vitest";
import {newDealSchema, profileSchema, zodFieldErrors} from "../lib/validation";

const valid = {
  importer: "0x2222222222222222222222222222222222222222",
  arbiter: "0x3333333333333333333333333333333333333333",
  amount: "1250.00",
  exportDeadlineDays: "30",
  disputeWindowDays: "7"
};

describe("new deal validation", () => {
  it("accepts a valid deal", () => {
    expect(newDealSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects a bad importer address", () => {
    const result = newDealSchema.safeParse({...valid, importer: "0xnope"});
    expect(result.success).toBe(false);
    if (!result.success) expect(zodFieldErrors(result.error).importer).toBeDefined();
  });

  it("rejects a zero amount", () => {
    expect(newDealSchema.safeParse({...valid, amount: "0"}).success).toBe(false);
  });

  it("enforces contract bounds on the deadline and window", () => {
    expect(newDealSchema.safeParse({...valid, exportDeadlineDays: "366"}).success).toBe(false);
    expect(newDealSchema.safeParse({...valid, disputeWindowDays: "91"}).success).toBe(false);
    expect(newDealSchema.safeParse({...valid, disputeWindowDays: "0"}).success).toBe(true);
  });
});

describe("profile validation", () => {
  it("requires a business name and licence", () => {
    expect(profileSchema.safeParse({name: "A", tradeLicense: "B", emirate: "Dubai", category: "Retail", settlementPreference: "stablecoin"}).success).toBe(false);
  });

  it("accepts a complete profile", () => {
    expect(
      profileSchema.safeParse({
        name: "Al Noor Trading",
        tradeLicense: "DED-123456",
        emirate: "Dubai",
        category: "Retail",
        settlementPreference: "stablecoin"
      }).success
    ).toBe(true);
  });
});
