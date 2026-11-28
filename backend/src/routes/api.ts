import type {FastifyInstance} from "fastify";
import {z} from "zod";
import bcrypt from "bcryptjs";
import {isAddress} from "ethers";
import {createRemoteJWKSet} from "jose";
import {verifyAccessToken, verifyIdentityToken, InvalidAuthTokenError} from "@privy-io/node";
import {prisma, isDbConnected} from "../lib/prisma.js";
import {getChain} from "../config/chains.js";
import {getOnchainDeal} from "../services/chain.js";

type DealView = {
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

const privyAppId = process.env.PRIVY_APP_ID || "";
const privyApiUrl = (process.env.PRIVY_API_URL || "https://auth.privy.io").replace(/\/$/, "");

const privyJwks = createRemoteJWKSet(
  new URL(`${privyApiUrl}/v1/apps/${privyAppId}/jwks.json`),
  { headers: { "privy-app-id": privyAppId } }
) as unknown as Parameters<typeof verifyAccessToken>[0]["verification_key"];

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

  app.post("/api/auth/privy/verify",{preHandler:requireDb},async(req,reply)=>{
    if(!privyAppId)return reply.code(503).send({error:"Privy is not configured on the backend.",code:"PRIVY_NOT_CONFIGURED"});
    const body=z.object({idToken:z.string().min(1),identityToken:z.string().min(1)}).safeParse(req.body);
    if(!body.success)return reply.code(400).send({error:"Invalid request body"});

    let accessPayload;
    try{
      const result=await verifyAccessToken({
        access_token: body.data.idToken,
        app_id: privyAppId,
        verification_key: privyJwks,
      });
      accessPayload = result;
    }catch(error){
      if(error instanceof InvalidAuthTokenError){
        return reply.code(401).send({error:"Invalid Privy access token.",code:"INVALID_PRIVY_TOKEN"});
      }
      return reply.code(401).send({error:"Invalid Privy access token.",code:"INVALID_PRIVY_TOKEN"});
    }

    const userId=accessPayload.user_id;
    if(!userId)return reply.code(401).send({error:"Invalid Privy access token: missing subject.",code:"INVALID_PRIVY_TOKEN"});

    let identityPayload;
    try{
      const user=await verifyIdentityToken({
        identity_token: body.data.identityToken,
        app_id: privyAppId,
        verification_key: privyJwks,
      });
      identityPayload = user;
    }catch(error){
      if(error instanceof InvalidAuthTokenError){
        return reply.code(401).send({error:"Invalid Privy identity token.",code:"INVALID_PRIVY_IDENTITY_TOKEN"});
      }
      return reply.code(401).send({error:"Invalid Privy identity token.",code:"INVALID_PRIVY_IDENTITY_TOKEN"});
    }

    const linkedWallets=(identityPayload.linked_accounts ?? [])
      .filter((a:any)=>a.type==="wallet" && a.chain_type==="ethereum");
    const embeddedWallet=linkedWallets
      .find((w:any)=>w.wallet_client_type==="privy" && w.connector_type==="embedded") ?? null;
    if(!embeddedWallet)
      return reply.code(401).send({error:"No embedded Ethereum wallet found for user.",code:"NO_EMBEDDED_WALLET"});

    const emailAccount=(identityPayload.linked_accounts ?? []).find((a:any)=>a.type==="email");
    return {
      userId,
      email:(emailAccount as any)?.address ?? null,
      walletAddress:(embeddedWallet as any).address,
      walletChainType:(embeddedWallet as any).chain_type ?? null,
      walletType:(embeddedWallet as any).type ?? null,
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
    let deal:DealView;
    try{
      deal=await getOnchainDeal(chainKey,request.params.dealId);
    }catch(error:unknown){
      if(!(error instanceof Error)||error.message!=="missing"){
        const errMsg=error instanceof Error?error.message:String(error);
        app.log.error("getOnchainDeal failed: %s",errMsg);
      }
      deal={
        exporter:"",
        importer:"",
        arbiter:"",
        amount:"0.00",
        exportDeadline:0,
        disputeWindow:0,
        shippedAt:0,
        disputedAt:0,
        resolutionBps:0,
        votes:0,
        importerSigned:false,
        exporterSigned:false,
        status:0
      };
    }
    return {dealId:request.params.dealId,...deal};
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
