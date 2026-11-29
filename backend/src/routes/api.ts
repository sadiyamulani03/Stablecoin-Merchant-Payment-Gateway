import type {FastifyInstance} from "fastify";
import {z} from "zod";
import bcrypt from "bcryptjs";
import {isAddress, ZeroAddress} from "ethers";
import {prisma, isDbConnected} from "../lib/prisma.js";
import {getChain} from "../config/chains.js";
import {getOnchainDeal} from "../services/chain.js";

function requireDb(req:any,reply:any,done:any){
  if(!isDbConnected()){
    return reply.code(503).send({error:"Database unavailable",code:"DB_UNAVAILABLE"});
  }
  done();
}

const onboardSchema=z.object({
  name:z.string().min(2),
  tradeLicense:z.string().min(2),
  emirate:z.string().min(2),
  category:z.string().min(2),
  settlementPreference:z.enum(["stablecoin","partner-fiat"]).default("stablecoin"),
  walletAddress:z.string().refine(isAddress),
  email:z.string().email(),
  password:z.string().min(10)
});

const webhookEventSchema=z.object({
  eventId:z.string().min(8),
  event:z.enum([
    "DealOpened",
    "DealFunded",
    "DealShipped",
    "DealApproved",
    "DealClaimed",
    "DealReclaimed",
    "DealDisputed",
    "DealResolved",
    "DealCancelled"
  ]),
  dealId:z.string(),
  chain:z.literal("polygon-amoy")
});

export async function registerRoutes(app:FastifyInstance){
  app.post("/api/merchants/onboard",{preHandler:requireDb},async(req,reply)=>{
    const parsed=onboardSchema.safeParse(req.body);
    if(!parsed.success)return reply.code(400).send({error:"Invalid onboarding details",details:parsed.error.flatten()});
    const {password,...merchantData}=parsed.data;
    const exists=await prisma.merchant.findUnique({where:{email:merchantData.email}});
    if(exists)return reply.code(409).send({error:"Email already registered"});
    const merchant=await prisma.merchant.create({
      data:{...merchantData,passwordHash:await bcrypt.hash(password,12),status:"testnet_active"}
    });
    const token=app.jwt.sign({merchantId:String(merchant.id),email:merchant.email},{expiresIn:"12h"});
    return reply.code(201).send({merchantId:String(merchant.id),walletAddress:merchant.walletAddress,status:merchant.status,token});
  });

  app.post("/api/auth/login",{preHandler:requireDb},async(req,reply)=>{
    const body=z.object({email:z.string().email(),password:z.string()}).safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:"Invalid credentials"});
    const merchant=await prisma.merchant.findUnique({where:{email:body.data.email}});
    if(!merchant||!(await bcrypt.compare(body.data.password,merchant.passwordHash)))
      return reply.code(401).send({error:"Invalid email or password"});
    return {
      token:app.jwt.sign({merchantId:String(merchant.id),email:merchant.email},{expiresIn:"12h"}),
      merchantId:String(merchant.id),
      name:merchant.name
    };
  });

  app.get("/api/merchants/:id",{preHandler:[app.authenticate,requireDb]},async(request:any,reply)=>{
    if(request.user.merchantId!==request.params.id)return reply.code(403).send({error:"Forbidden"});
    const merchant=await prisma.merchant.findUnique({
      where:{id:request.params.id},
      select:{id:true,name:true,email:true,walletAddress:true,status:true,createdAt:true,updatedAt:true}
    });
    if(!merchant)return reply.code(404).send({error:"Merchant not found"});
    return {merchant};
  });

  app.get("/api/escrow/:dealId",{preHandler:[app.authenticate,requireDb]},async(request:any,reply)=>{
    const chainKey="polygon-amoy";
    const chain=getChain(chainKey);
    if(!chain.escrowAddress)
      return reply.code(503).send({error:"Escrow contract not configured for this chain."});
    const dealId=String(request.params.dealId);
    if(!/^0x[0-9a-fA-F]{64}$/.test(dealId))
      return reply.code(400).send({error:"dealId must be a 32-byte hex string.",code:"INVALID_DEAL_ID"});

    let deal:Awaited<ReturnType<typeof getOnchainDeal>>;
    try{
      deal=await getOnchainDeal(chainKey,dealId);
    }catch(error:unknown){
      app.log.error("getOnchainDeal failed: %s",error instanceof Error?error.message:String(error));
      return reply.code(502).send({error:"Chain RPC unavailable; deal status is unknown.",code:"CHAIN_UNAVAILABLE"});
    }
    // getDeal does not revert for an unknown id: it returns a zeroed struct. A zero exporter is
    // therefore the on-chain "no such deal" signal, and it must not be served as a real deal.
    if(!deal.exporter || deal.exporter===ZeroAddress)
      return reply.code(404).send({error:"Deal not found on chain.",code:"DEAL_NOT_FOUND"});
    return {dealId,...deal};
  });

  app.get("/api/analytics/summary",{preHandler:[app.authenticate,requireDb]},async(request:any,reply)=>{
    const merchantId=String(request.query.merchantId||"");
    if(merchantId!==request.user.merchantId)return reply.code(403).send({error:"Forbidden"});
    return {totalVolume:"0.00",txCount:0,avgTicket:"0.00",topMerchants:[]};
  });

  app.post("/api/webhooks/chain",{preHandler:requireDb},async(req,reply)=>{
    const secret=process.env.WEBHOOK_SECRET;
    if(!secret)return reply.code(503).send({error:"Webhook secret not configured"});

    const crypto=await import("node:crypto");
    const supplied=req.headers["x-webhook-signature"];
    const raw=JSON.stringify(req.body);
    const expected=crypto.createHmac("sha256",secret).update(raw).digest("hex");

    if(
      typeof supplied!=="string" ||
      supplied.length!==expected.length ||
      !crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(expected))
    ){
      return reply.code(401).send({error:"Invalid webhook signature"});
    }

    const body=webhookEventSchema.safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:"Invalid webhook payload"});

    try {
      await prisma.webhookEvent.create({
        data:{
          eventId:body.data.eventId,
          payloadHash:crypto.createHash("sha256").update(raw).digest("hex")
        }
      });
    }catch(error){
      if((error as {code?:string}).code==="P2002")
        return {accepted:true,duplicate:true,eventId:body.data.eventId};
      throw error;
    }

    return {accepted:true,eventId:body.data.eventId};
  });
}
