import {describe, it, expect, beforeAll, afterAll, beforeEach} from "vitest";
import {prisma, connectDb, disconnectDb, isDbConnected} from "../src/lib/prisma.js";

const DATABASE_URL = process.env.DATABASE_URL;
const describeMySQL = DATABASE_URL ? describe : describe.skip;

describeMySQL("MySQL integration (Prisma)", () => {
  beforeAll(async () => {
    await connectDb();
  });

  afterAll(async () => {
    if (isDbConnected()) {
      await prisma.dealEvent.deleteMany({});
      await prisma.deal.deleteMany({});
      await prisma.siweNonce.deleteMany({});
      await prisma.webhookEvent.deleteMany({});
      await prisma.merchant.deleteMany({});
      await disconnectDb();
    }
  });

  beforeEach(async () => {
    if (!isDbConnected()) return;
    await prisma.dealEvent.deleteMany({});
    await prisma.deal.deleteMany({});
    await prisma.siweNonce.deleteMany({});
    await prisma.webhookEvent.deleteMany({});
    await prisma.merchant.deleteMany({});
  });

  it("connects to MySQL and reports connected", () => {
    expect(isDbConnected()).toBe(true);
  });

  it("creates and retrieves a merchant by wallet", async () => {
    if (!isDbConnected()) return;
    const wallet = "0x81a4d25ae3f981a67ab6098aa8ea2b7b821d734e";
    const merchant = await prisma.merchant.create({
      data: {name: "Integration Merchant", tradeLicense: "TL-INT", emirate: "Dubai", category: "Retail", walletAddress: wallet},
    });
    expect(merchant.id).toBeDefined();
    const found = await prisma.merchant.findUnique({where: {walletAddress: wallet}});
    expect(found?.name).toBe("Integration Merchant");
  });

  it("enforces one merchant per wallet", async () => {
    if (!isDbConnected()) return;
    const wallet = "0x81a4d25ae3f981a67ab6098aa8ea2b7b821d734e";
    await prisma.merchant.create({data: {walletAddress: wallet}});
    await expect(prisma.merchant.create({data: {walletAddress: wallet}})).rejects.toMatchObject({code: "P2002"});
  });

  it("creates and rejects a duplicate webhook event id", async () => {
    if (!isDbConnected()) return;
    await prisma.webhookEvent.create({data: {eventId: "evt-int-1", payloadHash: "hash1"}});
    await expect(
      prisma.webhookEvent.create({data: {eventId: "evt-int-1", payloadHash: "hash2"}}),
    ).rejects.toMatchObject({code: "P2002"});
  });
});
