import {describe,it,expect} from "vitest";
import {deadlineFromDays,dealIdFromLogs,windowFromDays} from "../lib/escrow";

const NOW = 1_800_000_000; // Fixed clock so expectations are exact.
const DAY = 86_400;

describe("deadlineFromDays",()=>{
  it("adds the deadline to the supplied clock",()=>{
    expect(deadlineFromDays("30",NOW)).toBe(BigInt(NOW + 30 * DAY));
  });

  it("sends an absolute timestamp, not a bare duration",()=>{
    // Regression guard: the deadline used to be sent as 30 * 86400 = 2592000, which the
    // contract compared against block.timestamp and rejected with "Expired".
    const deadline = deadlineFromDays("30",NOW);
    expect(deadline).toBeGreaterThan(BigInt(NOW));
    expect(deadline).not.toBe(BigInt(30 * DAY));
  });

  it("accepts fractional days",()=>{
    expect(deadlineFromDays("1.5",NOW)).toBe(BigInt(NOW + 1.5 * DAY));
  });

  it.each(["","0","-3","abc"])("rejects %j",(value)=>{
    expect(()=>deadlineFromDays(value,NOW)).toThrow(/positive number of days/);
  });
});

describe("windowFromDays",()=>{
  it("converts a window to a duration in seconds",()=>{
    expect(windowFromDays("7")).toBe(BigInt(7 * DAY));
  });

  it("allows a zero-day window",()=>{
    expect(windowFromDays("0")).toBe(BigInt(0));
  });

  it.each(["-1","abc"])("rejects %j",(value)=>{
    expect(()=>windowFromDays(value)).toThrow(/zero or more days/);
  });
});

describe("dealIdFromLogs",()=>{
  const dealId = `0x${"ab".repeat(32)}`;

  // Stands in for an ethers Interface: throws for foreign logs, decodes DealOpened otherwise.
  const iface = {
    parseLog(log: never) {
      const entry = log as unknown as { event: string; dealId?: string };
      if (entry.event === "foreign") throw new Error("no matching event");
      if (entry.event === "DealOpened") return { name: "DealOpened", args: { dealId: entry.dealId } };
      return { name: entry.event, args: {} };
    }
  };

  it("reads the deal ID from the DealOpened event",()=>{
    expect(dealIdFromLogs([{ event: "DealOpened", dealId }], iface)).toBe(dealId);
  });

  it("finds DealOpened when other logs come first",()=>{
    const logs = [{ event: "Transfer" }, { event: "DealOpened", dealId }, { event: "DealOpened", dealId: "0xother" }];
    expect(dealIdFromLogs(logs, iface)).toBe(dealId);
  });

  it("skips logs that belong to other emitters",()=>{
    const logs = [{ event: "foreign" }, { event: "DealOpened", dealId }];
    expect(dealIdFromLogs(logs, iface)).toBe(dealId);
  });

  it("returns an empty string when the receipt has no DealOpened event",()=>{
    expect(dealIdFromLogs([{ event: "Transfer" }], iface)).toBe("");
    expect(dealIdFromLogs([], iface)).toBe("");
  });
});
