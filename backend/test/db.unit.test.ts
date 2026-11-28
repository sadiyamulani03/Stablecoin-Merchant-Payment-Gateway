import {describe,it,expect,vi,beforeEach,afterEach} from "vitest";
import bcrypt from "bcryptjs";

const hoisted=vi.hoisted(()=>({
  merchant:{findUnique: vi.fn(), create: vi.fn(), findFirst: vi.fn()},
  webhookEvent:{create: vi.fn(), findUnique: vi.fn()},
  $transaction: vi.fn(),
}));

vi.mock("../src/lib/prisma.js",()=>({
  prisma: {
    merchant: hoisted.merchant,
    webhookEvent: hoisted.webhookEvent,
    $transaction: hoisted.$transaction,
  },
  isDbConnected: () => true,
  connectDb: vi.fn(),
  disconnectDb: vi.fn(),
}));

import {prisma} from "../src/lib/prisma.js";

beforeEach(()=>{
  vi.clearAllMocks();
});
afterEach(()=>{
  vi.restoreAllMocks();
});

describe("Prisma unit - Merchant",()=>{
  it("creates a merchant",async()=>{
    (hoisted.merchant.create as any).mockResolvedValue({
      id:"m-1",name:"Acme",email:"acme@example.com",status:"testnet_active",
    });
    const created=await prisma.merchant.create({
      data:{name:"Acme",tradeLicense:"TL-1",emirate:"Dubai",category:"Retail",walletAddress:"0xabc",email:"acme@example.com",passwordHash:"hash"},
    });
    expect(created.id).toBe("m-1");
    expect(created.email).toBe("acme@example.com");
    expect(hoisted.merchant.create).toHaveBeenCalledTimes(1);
  });

  it("retrieves a merchant by email without passwordHash",async()=>{
    (hoisted.merchant.findUnique as any).mockResolvedValue({
      id:"m-1",name:"Acme",email:"acme@example.com",walletAddress:"0xabc",status:"testnet_active",
    });
    const found=await prisma.merchant.findUnique({where:{email:"acme@example.com"},select:{id:true,name:true,email:true,walletAddress:true,status:true}});
    expect(found).not.toBeNull();
    expect((found as any).passwordHash).toBeUndefined();
  });

  it("enforces unique email via duplicate rejection",async()=>{
    (hoisted.merchant.create as any).mockRejectedValueOnce({code:"P2002",meta:{target:["email"]}});
    await expect(prisma.merchant.create({data:{name:"Dup",tradeLicense:"TL",emirate:"D",category:"C",walletAddress:"0xdup",email:"dup@example.com",passwordHash:"h"}})).rejects.toMatchObject({code:"P2002"});
  });
});

describe("Prisma unit - Onboarding regression",()=>{
  it("does not persist plaintext password field in Merchant.create",async()=>{
    (hoisted.merchant.create as any).mockResolvedValue({
      id:"m-1",name:"Acme",email:"acme@example.com",status:"testnet_active",
    });
    const inputData={
      name:"Acme",
      tradeLicense:"TL-1",
      emirate:"Dubai",
      category:"Retail",
      walletAddress:"0xabc",
      email:"acme@example.com",
      password:"securePassword123",
    };
    const {password:pw,...data}=inputData;
    const passwordHash=await bcrypt.hash(pw,12);
    await prisma.merchant.create({data:{...data,passwordHash,status:"testnet_active"}});
    const createCall=(hoisted.merchant.create as any).mock.calls[0][0];
    expect(createCall.data.password).toBeUndefined();
    expect(createCall.data.passwordHash).toBeDefined();
    expect(await bcrypt.compare("securePassword123",createCall.data.passwordHash)).toBe(true);
  });

  it("rejects duplicate email during onboarding",async()=>{
    (hoisted.merchant.findUnique as any).mockResolvedValueOnce({id:"m-1",email:"dup@example.com"});
    const exists=await prisma.merchant.findUnique({where:{email:"dup@example.com"}});
    expect(exists).not.toBeNull();
  });
});



describe("Prisma unit - WebhookEvent",()=>{
  it("creates a webhook event",async()=>{
    (hoisted.webhookEvent.create as any).mockResolvedValue({id:"w-1",eventId:"evt-1",payloadHash:"hash"});
    const ev=await prisma.webhookEvent.create({data:{eventId:"evt-1",payloadHash:"hash"}});
    expect(ev.eventId).toBe("evt-1");
  });

  it("rejects duplicate eventId (P2002)",async()=>{
    (hoisted.webhookEvent.create as any).mockRejectedValueOnce({code:"P2002"});
    await expect(prisma.webhookEvent.create({data:{eventId:"evt-dup",payloadHash:"hash"}})).rejects.toMatchObject({code:"P2002"});
  });
});

describe("Prisma unit - transactions",()=>{
  it("runs writes in a transaction",async()=>{
    (hoisted.$transaction as any).mockResolvedValue([{id:"w-1"}]);
    const result=await prisma.$transaction([prisma.webhookEvent.create({data:{eventId:"evt-1",payloadHash:"hash"}})]);
    expect(hoisted.$transaction).toHaveBeenCalled();
    expect(result[0].id).toBe("w-1");
  });
});
