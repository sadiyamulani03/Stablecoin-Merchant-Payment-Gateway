import {describe, expect, it} from "vitest";
import {describeApiFailure} from "../lib/api";

function response(status: number, body: string, contentType = "application/json") {
  return new Response(body, {status, headers: {"content-type": contentType}});
}

describe("describeApiFailure", () => {
  it("uses the API's own error code when the body is JSON", async () => {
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

  it("explains a non-JSON gateway error", async () => {
    const message = await describeApiFailure(response(502, "Bad Gateway", "text/plain"));
    expect(message).toContain("unreachable or running an older build");
  });

  it("falls back to the status for a JSON response without an error field", async () => {
    const message = await describeApiFailure(response(418, JSON.stringify({ok: false})));
    expect(message).toBe("The request failed with status 418.");
  });
});
