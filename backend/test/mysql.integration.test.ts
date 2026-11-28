import {describe,it,expect,beforeAll,afterAll,beforeEach} from "vitest";
import {prisma,connectDb,disconnectDb,isDbConnected} from "../src/lib/prisma.js";

const DATABASE_URL=process.env.DATABASE_URL;
const describeMySQL=DATABASE_URL ? describe : describe.skip;

describeMySQL("MySQL integration (Prisma)",()=>{
  beforeAll(async()=>{
    await connectDb();
  });

  afterAll(async()=>{
    if(isDbConnected()){
      await prisma.webhookEvent.deleteMany({});
      await prisma.merchant.deleteMany({});
      await disconnectDb();
    }
  });

  beforeEach(async()=>{
    if(!isDbConnected())return;
    await prisma.webhookEvent.deleteMany({});
    await prisma.merchant.deleteMany({});
  });

  it("connects to MySQL and reports connected",()=>{
    expect(isDbConnected()).toBe(true);
  });

  it("creates and retrieves a merchant",async()=>{
    if(!isDbConnected())return;
    const merchant=await prisma.merchant.create({
      data:{name:"Integration Merchant",tradeLicense:"TL-INT",emirate:"Dubai",category:"Retail",walletAddress:"0xEDe9ca4BfA8e06A1fB832F2F19686b329863CEF0",email:"int@example.com",passwordHash:"hash"},
    });
    expect(merchant.id).toBeDefined();
    const found=await prisma.merchant.findUnique({where:{email:"int@example.com"}});
    expect(found).not.toBeNull();
    expect(found!.name).toBe("Integration Merchant");
  });

  it("enforces unique email",async()=>{
    if(!isDbConnected())return;
    await prisma.merchant.create({data:{name:"A",tradeLicense:"TL",emirate:"D",category:"C",walletAddress:"0xaaa",email:"uni@example.com",passwordHash:"h"}});
    await expect(prisma.merchant.create({data:{name:"B",tradeLicense:"TL2",emirate:"D",category:"C",walletAddress:"0xbbb",email:"uni@example.com",passwordHash:"h"}})).rejects.toMatchObject({code:"P2002"});
  });

  it("creates and rejects duplicate webhook eventId",async()=>{
    if(!isDbConnected())return;
    await prisma.webhookEvent.create({data:{eventId:"evt-int-1",payloadHash:"hash1"}});
    await expect(prisma.webhookEvent.create({data:{eventId:"evt-int-1",payloadHash:"hash2"}})).rejects.toMatchObject({code:"P2002"});
  });
});
