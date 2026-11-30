import type {FastifyInstance, FastifyRequest, FastifyReply} from "fastify";

export const SESSION_COOKIE = "gateway_session";

export type SessionUser = {wallet: string; merchantId: string};

export async function registerAuth(app: FastifyInstance) {
  app.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({error: "Unauthorized", code: "UNAUTHORIZED"});
    }
  });

  app.decorate("optionalAuth", async (request: FastifyRequest) => {
    try {
      await request.jwtVerify();
    } catch {
      // Anonymous reads are allowed on public deal endpoints.
    }
  });
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
    optionalAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  }
}

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: SessionUser;
    user: SessionUser;
  }
}
