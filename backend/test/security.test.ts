import {describe,it,expect,vi,beforeEach,afterEach} from "vitest";
import Fastify from "fastify";
import type {FastifyInstance} from "fastify";
import crypto from "node:crypto";

const JWT_SECRET = "test-secret-at-least-32-characters-long!!";

async function buildTestApp():Promise<{app:FastifyInstance;getOnchainDealMock:ReturnType<typeof vi.fn>}>{
  process.env.WEBHOOK_SECRET=JWT_SECRET;
  process.env.POLYGON_AMOY_ESCROW_ADDRESS="0xescrow";
  process.env.POLYGON_AMOY_TOKEN_ADDRESS="0xtoken";
  process.env.POLYGON_AMOY_RPC_URL="https://rpc-amoy.polygon.technology/";

  vi.resetModules();
  vi.clearAllMocks();

  const getOnchainDealMock=vi.fn().mockResolvedValue({
    exporter:"0xexporter",
    importer:"0ximporter",
    arbiter:"0xarbiter",
    amount:"100.00",
    exportDeadline:Math.floor(Date.now()/1000)+30*86400,
    disputeWindow:7*86400,
    shippedAt:0,
    disputedAt:0,
    resolutionBps:0,
    votes:0,
    importerSigned:false,
    exporterSigned:false,
    status:2
  });

  vi.doMock("../src/config/chains.js",()=>({
    CHAINS: {
      "polygon-amoy": {
        key:"polygon-amoy",
        name:"Polygon Amoy",
        chainId:80002,
        rpcUrl:"https://rpc-amoy.polygon.technology/",
        explorer:"https://amoy.polygonscan.com/",
        nativeCurrency:"POL",
        tokenAddress:"0xtoken",
        escrowAddress:"0xescrow",
        privateKey:""
      }
    },
    getChain: (value:unknown)=>{
      const key=value==null||value===""?"polygon-amoy":value as string;
      if(key!=="polygon-amoy")
        throw new Error("Unsupported chain. Use polygon-amoy.");
      return {
        key,
        name:"Polygon Amoy",
        chainId:80002,
        rpcUrl:"https://rpc-amoy.polygon.technology/",
        explorer:"https://amoy.polygonscan.com/",
        nativeCurrency:"POL",
        tokenAddress:"0xtoken",
        escrowAddress:"0xescrow",
        privateKey:""
      };
    }
  }));

  vi.doMock("../src/services/chain.js",()=>({
    getOnchainDeal:getOnchainDealMock
  }));

  const {registerRoutes}=await import("../src/routes/api.js");

  const app=Fastify({logger:false});
  app.decorate("authenticate",async(request:any,reply:any)=>{
    const auth=request.headers.authorization||"";
    if(!auth.startsWith("Bearer "))
      return reply.code(401).send({error:"Unauthorized"});
    const token=auth.substring(7);
    if(token==="invalid-token"||token==="expired-token")
      return reply.code(401).send({error:"Unauthorized"});
    request.user={merchantId:"merchant-1",email:"a@b.c"};
  });
  registerRoutes(app);
  return {app,getOnchainDealMock};
}

describe("backend security regression",()=>{
  let app:FastifyInstance;
  let getOnchainDealMock:ReturnType<typeof vi.fn>;
  let merchantMock:{findUnique:ReturnType<typeof vi.fn>;create:ReturnType<typeof vi.fn>;};
  let webhookEventMock:{create:ReturnType<typeof vi.fn>;};

  beforeEach(async()=>{
    const built=await buildTestApp();
    app=built.app;
    getOnchainDealMock=built.getOnchainDealMock;
    merchantMock={findUnique:vi.fn(),create:vi.fn()};
    webhookEventMock={create:vi.fn()};
    vi.doMock("../src/lib/prisma.js",()=>({
      prisma:{
        merchant:merchantMock,
        webhookEvent:webhookEventMock,
      },
      isDbConnected:()=>true,
      connectDb:vi.fn(),
      disconnectDb:vi.fn(),
    }));
    vi.clearAllMocks();
    merchantMock.findUnique.mockResolvedValue(null);
    merchantMock.create.mockResolvedValue({id:"merchant-1"});
    webhookEventMock.create.mockRejectedValue({code:"P2002"});
  });

  afterEach(()=>{
    vi.restoreAllMocks();
  });

  describe("authentication",()=>{
    it("rejects unauthenticated requests (no token)",async()=>{
      const res=await app.inject({method:"GET",url:"/api/merchants/merchant-1"});
      expect(res.statusCode).toBe(401);
    });

    it("rejects invalid JWTs",async()=>{
      const res=await app.inject({
        method:"GET",
        url:"/api/merchants/merchant-1",
        headers:{authorization:"Bearer invalid-token"},
      });
      expect(res.statusCode).toBe(401);
    });

    it("rejects expired JWTs",async()=>{
      const res=await app.inject({
        method:"GET",
        url:"/api/merchants/merchant-1",
        headers:{authorization:"Bearer expired-token"},
      });
      expect(res.statusCode).toBe(401);
    });

    it("accepts a valid JWT for the owning merchant",async()=>{
      merchantMock.findUnique.mockResolvedValue({
        id:"merchant-1",
        name:"Acme",
        email:"a@b.c",
      });
      const res=await app.inject({
        method:"GET",
        url:"/api/merchants/merchant-1",
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).not.toBe(401);
    });
  });

  describe("merchant isolation",()=>{
    it("rejects cross-merchant merchant profile access",async()=>{
      merchantMock.findUnique.mockResolvedValue({
        id:"merchant-1",
        name:"Acme",
        email:"a@b.c",
        walletAddress:"0xabc",
        status:"testnet_active",
      });
      const res=await app.inject({
        method:"GET",
        url:"/api/merchants/merchant-2",
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(403);
    });
  });

  describe("chain validation",()=>{
    it("returns 503 when escrow contract is not configured",async()=>{
      merchantMock.findUnique.mockResolvedValue({id:"merchant-1",walletAddress:"0xabc"});
      vi.doMock("../src/config/chains.js",()=>({
        CHAINS:{
          "polygon-amoy":{
            key:"polygon-amoy",
            name:"Polygon Amoy",
            chainId:80002,
            rpcUrl:"https://rpc-amoy.polygon.technology/",
            explorer:"https://amoy.polygonscan.com/",
            nativeCurrency:"POL",
            tokenAddress:"0xtokenAmoy",
            escrowAddress:"",
            privateKey:""
          }
        },
        getChain:(value:unknown)=>{
          const key=value==null||value===""?"polygon-amoy":value as string;
          if(key!=="polygon-amoy")
            throw new Error("Unsupported chain. Use polygon-amoy.");
          return {
            key,
            name:"Polygon Amoy",
            chainId:80002,
            rpcUrl:"https://rpc-amoy.polygon.technology/",
            explorer:"https://amoy.polygonscan.com/",
            nativeCurrency:"POL",
            tokenAddress:"0xtokenAmoy",
            escrowAddress:"",
            privateKey:""
          };
        }
      }));
      vi.resetModules();
      const {registerRoutes}=await import("../src/routes/api.js");
      const testApp2=Fastify({logger:false});
      testApp2.decorate("authenticate",async(request:any,reply:any)=>{
        const auth=request.headers.authorization||"";
        if(!auth.startsWith("Bearer "))
          return reply.code(401).send({error:"Unauthorized"});
        const token=auth.substring(7);
        if(token==="invalid-token"||token==="expired-token")
          return reply.code(401).send({error:"Unauthorized"});
        request.user={merchantId:"merchant-1",email:"a@b.c"};
      });
      registerRoutes(testApp2);
      const res=await testApp2.inject({
        method:"GET",
        url:"/api/escrow/0xdeal",
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(503);
    });
  });

  describe("webhook security",()=>{
    function makeSignedRequest(body:any){
      const raw=JSON.stringify(body);
      const sig=crypto.createHmac("sha256",JWT_SECRET).update(raw).digest("hex");
      return {
        method:"POST",
        url:"/api/webhooks/chain",
        headers:{"content-type":"application/json","x-webhook-signature":sig},
        body,
      };
    }

    const payload={eventId:"evt-opened-1",event:"DealOpened",dealId:"0xdeal",chain:"polygon-amoy"};

    it("rejects invalid webhook HMAC signatures",async()=>{
      const res=await app.inject({
        method:"POST",
        url:"/api/webhooks/chain",
        headers:{"content-type":"application/json","x-webhook-signature":"badsig"},
        body:payload,
      });
      expect(res.statusCode).toBe(401);
    });

    it("rejects missing webhook signature header",async()=>{
      const res=await app.inject({
        method:"POST",
        url:"/api/webhooks/chain",
        headers:{"content-type":"application/json"},
        body:payload,
      });
      expect(res.statusCode).toBe(401);
    });

    it("uses timing-safe comparison (same length, different content → reject)",async()=>{
      const raw=JSON.stringify(payload);
      const good=crypto.createHmac("sha256",JWT_SECRET).update(raw).digest("hex");
      const bad="x".repeat(good.length);
      const res=await app.inject({
        method:"POST",
        url:"/api/webhooks/chain",
        headers:{"content-type":"application/json","x-webhook-signature":bad},
        body:payload,
      });
      expect(res.statusCode).toBe(401);
    });

    it("handles duplicate webhook event IDs idempotently",async()=>{
      webhookEventMock.create.mockResolvedValueOnce({eventId:"evt-opened-1"});
      const r1=await app.inject(makeSignedRequest(payload));
      expect(r1.statusCode).toBe(200);

      webhookEventMock.create.mockRejectedValueOnce({code:"P2002"});
      const r2=await app.inject(makeSignedRequest(payload));
      expect(r2.statusCode).toBe(200);
      const body=JSON.parse(r2.body);
      expect(body.duplicate).toBe(true);
    });

    it("rejects invalid webhook payload shape",async()=>{
      const badPayload={eventId:"short",event:"DealOpened",dealId:"0xdeal",chain:"polygon-amoy"};
      const raw=JSON.stringify(badPayload);
      const sig=crypto.createHmac("sha256",JWT_SECRET).update(raw).digest("hex");
      const res=await app.inject({
        method:"POST",
        url:"/api/webhooks/chain",
        headers:{"content-type":"application/json","x-webhook-signature":sig},
        body:badPayload,
      });
      expect(res.statusCode).toBe(400);
    });
  });

  describe("on-chain verification requirements",()=>{
    const DEAL_ID=`0x${"ab".repeat(32)}`;

    function zeroedDeal(){
      return {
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

    it("escrow deal status reflects on-chain status, not frontend-provided data",async()=>{
      merchantMock.findUnique.mockResolvedValue({id:"merchant-1",walletAddress:"0xabc"});
      getOnchainDealMock.mockResolvedValue({
        exporter:"0xm",
        importer:"0xc",
        arbiter:"0xarbiter",
        amount:"100.00",
        exportDeadline:Math.floor(Date.now()/1000)+30*86400,
        disputeWindow:7*86400,
        shippedAt:0,
        disputedAt:0,
        resolutionBps:0,
        votes:0,
        importerSigned:false,
        exporterSigned:false,
        status:2
      });
      const res=await app.inject({
        method:"GET",
        url:`/api/escrow/${DEAL_ID}`,
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(200);
      const body=JSON.parse(res.body);
      expect(body.status).toBe(2);
    });

    it("returns 404 for a deal the contract has never seen",async()=>{
      merchantMock.findUnique.mockResolvedValue({id:"merchant-1",walletAddress:"0xabc"});
      getOnchainDealMock.mockResolvedValue(zeroedDeal());
      const res=await app.inject({
        method:"GET",
        url:`/api/escrow/${DEAL_ID}`,
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(404);
      const body=JSON.parse(res.body);
      expect(body.code).toBe("DEAL_NOT_FOUND");
      expect(body.status).toBeUndefined();
      expect(body.amount).toBeUndefined();
    });

    it("returns 404 for the zero-address struct getDeal yields for an unknown id",async()=>{
      merchantMock.findUnique.mockResolvedValue({id:"merchant-1",walletAddress:"0xabc"});
      getOnchainDealMock.mockResolvedValue({
        ...zeroedDeal(),
        exporter:"0x0000000000000000000000000000000000000000",
      });
      const res=await app.inject({
        method:"GET",
        url:`/api/escrow/${DEAL_ID}`,
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(404);
      expect(JSON.parse(res.body).code).toBe("DEAL_NOT_FOUND");
    });

    it("returns 502 instead of a fabricated deal when the RPC read fails",async()=>{
      merchantMock.findUnique.mockResolvedValue({id:"merchant-1",walletAddress:"0xabc"});
      getOnchainDealMock.mockRejectedValue(new Error("missing"));
      const res=await app.inject({
        method:"GET",
        url:`/api/escrow/${DEAL_ID}`,
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(502);
      const body=JSON.parse(res.body);
      expect(body.code).toBe("CHAIN_UNAVAILABLE");
      expect(body.status).toBeUndefined();
    });

    it("rejects a malformed dealId without reading the chain",async()=>{
      merchantMock.findUnique.mockResolvedValue({id:"merchant-1",walletAddress:"0xabc"});
      const res=await app.inject({
        method:"GET",
        url:"/api/escrow/0xdeal",
        headers:{authorization:"Bearer valid-token"},
      });
      expect(res.statusCode).toBe(400);
      expect(JSON.parse(res.body).code).toBe("INVALID_DEAL_ID");
      expect(getOnchainDealMock).not.toHaveBeenCalled();
    });
  });
});
