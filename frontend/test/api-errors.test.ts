import {afterEach, describe, expect, it, vi} from "vitest";
import {apiFetch, ApiError, describeApiFailure, isMissingRecord} from "../lib/api";

function response(status: number, body: string, contentType = "application/json") {
  return new Response(body, {status, headers: {"content-type": contentType}});
}

/// What the old deployed backend answers for any route it does not know.
const ROUTE_NOT_FOUND = {
  message: "Route POST:/api/auth/nonce not found",
  error: "Not Found",
  statusCode: 404
};

/// What the current backend answers when a deal really is missing.
const DEAL_NOT_FOUND = {error: "Deal not found on chain.", code: "DEAL_NOT_FOUND"};

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify(body), {status, headers: {"content-type": "application/json"}})
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("describeApiFailure", () => {
  it("explains Fastify's route-not-found 404 as an unreachable or outdated backend", async () => {
    const message = await describeApiFailure(response(404, JSON.stringify(ROUTE_NOT_FOUND)));
    expect(message).toContain("unreachable or running an older build");
    expect(message).toContain("404");
    expect(message).not.toBe("Not Found");
  });

  it("keeps the API's own DEAL_NOT_FOUND message", async () => {
    const message = await describeApiFailure(response(404, JSON.stringify(DEAL_NOT_FOUND)));
    expect(message).toBe("Deal not found on chain.");
  });

  it("uses a handler error field as the message", async () => {
    const message = await describeApiFailure(
      response(404, JSON.stringify({error: "DEAL_NOT_FOUND", statusCode: 404}))
    );
    expect(message).toBe("DEAL_NOT_FOUND");
  });

  it("explains a 404 with an HTML body as an unreachable or outdated backend", async () => {
    const message = await describeApiFailure(response(404, "<html>Not Found</html>", "text/html"));
    expect(message).toContain("unreachable or running an older build");
    expect(message).toContain("404");
    expect(message).not.toBe("Not Found");
  });

  it("explains a bare JSON 404 as an unreachable or outdated backend", async () => {
    const message = await describeApiFailure(response(404, JSON.stringify({ok: false})));
    expect(message).toContain("unreachable or running an older build");
  });

  it("explains a non-JSON gateway error", async () => {
    const message = await describeApiFailure(response(502, "Bad Gateway", "text/plain"));
    expect(message).toContain("unreachable or running an older build");
  });

  it("falls back to the status for a JSON response without an error field", async () => {
    const message = await describeApiFailure(response(418, JSON.stringify({ok: false})));
    expect(message).toBe("The request failed with status 418.");
  });
});

describe("apiFetch", () => {
  it("throws the outdated-backend hint for Fastify's route-not-found 404", async () => {
    stubFetch(404, ROUTE_NOT_FOUND);
    const error = await apiFetch("/api/auth/nonce", {method: "POST", body: {address: "0x0"}}).catch(
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toContain("unreachable or running an older build");
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).staleBackend).toBe(true);
    // The deal page must show the outage alert, not a "Deal not found" card.
    expect(isMissingRecord(error)).toBe(false);
  });

  it("keeps a real DEAL_NOT_FOUND reply and its code", async () => {
    stubFetch(404, DEAL_NOT_FOUND);
    const error = await apiFetch("/api/deals/0xabc").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("Deal not found on chain.");
    expect((error as ApiError).code).toBe("DEAL_NOT_FOUND");
    expect((error as ApiError).staleBackend).toBe(false);
    expect(isMissingRecord(error)).toBe(true);
  });

  it("treats a network failure as an unreachable backend", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const error = await apiFetch("/api/deals").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).staleBackend).toBe(true);
    expect(isMissingRecord(error)).toBe(false);
  });
});
