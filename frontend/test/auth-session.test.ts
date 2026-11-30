import {afterEach, describe, expect, it, vi} from "vitest";
import {fetchSession} from "../lib/auth";

function stubFetch(status: number, body: unknown, contentType = "application/json") {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(typeof body === "string" ? body : JSON.stringify(body), {
          status,
          headers: {"content-type": contentType}
        })
    )
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchSession", () => {
  it("returns the session when the API answers", async () => {
    stubFetch(200, {walletAddress: "0xabc", merchantId: "m1"});
    await expect(fetchSession()).resolves.toEqual({
      session: {walletAddress: "0xabc", merchantId: "m1"},
      error: null
    });
  });

  it("treats 401 as a real signed-out state", async () => {
    stubFetch(401, {error: "Unauthorized", code: "UNAUTHORIZED"});
    await expect(fetchSession()).resolves.toEqual({session: null, error: null});
  });

  it("reports an old backend's route-not-found 404 instead of looking signed out", async () => {
    stubFetch(404, {message: "Route GET:/api/auth/me not found", error: "Not Found", statusCode: 404});
    const result = await fetchSession();
    expect(result.session).toBeNull();
    expect(result.error).toContain("unreachable or running an older build");
  });

  it("reports an unreachable API", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    const result = await fetchSession();
    expect(result.session).toBeNull();
    expect(result.error).toContain("unreachable or running an older build");
  });
});
