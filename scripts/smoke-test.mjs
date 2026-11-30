#!/usr/bin/env node
/// Post-deploy smoke test. Usage: node scripts/smoke-test.mjs https://api.example.com [https://app.example.com]
const api = (process.argv[2] || "http://127.0.0.1:4000").replace(/\/+$/, "");
const web = (process.argv[3] || "").replace(/\/+$/, "");

let failures = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    failures++;
    console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

await check("API /health returns 200 and a chain list", async () => {
  const response = await fetch(`${api}/health`);
  assert(response.status === 200, `status ${response.status}`);
  const body = await response.json();
  assert(Array.isArray(body.chains) && body.chains.length > 0, "no chains in health payload");
  assert(body.chains.some((chain) => chain.configured), "no configured chain");
});

await check("API /ready reports readiness", async () => {
  const response = await fetch(`${api}/ready`);
  assert(response.status === 200, `status ${response.status} (database or chain not ready)`);
});

await check("API /api/chains serves deployment addresses", async () => {
  const body = await (await fetch(`${api}/api/chains`)).json();
  const primary = body.chains.find((chain) => chain.key === body.default);
  assert(/^0x[0-9a-fA-F]{40}$/.test(primary.escrowAddress), "escrow address missing");
  assert(/^0x[0-9a-fA-F]{40}$/.test(primary.tokenAddress), "token address missing");
});

await check("API /api/stats is reachable", async () => {
  const response = await fetch(`${api}/api/stats`);
  assert(response.status === 200, `status ${response.status}`);
  const body = await response.json();
  assert(typeof body.totalDeals === "number", "totalDeals missing");
});

await check("API rejects unsigned webhooks", async () => {
  const response = await fetch(`${api}/api/webhooks/chain`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-webhook-signature": "0".repeat(64) },
    body: JSON.stringify({ eventId: "smoke-test-event", event: "DealFunded", dealId: `0x${"ab".repeat(32)}`, chain: "polygon-amoy" })
  });
  assert(response.status === 401, `expected 401, got ${response.status}`);
});

if (web) {
  await check("Frontend serves the app", async () => {
    const response = await fetch(web);
    assert(response.status === 200, `status ${response.status}`);
    const html = await response.text();
    assert(/mizan|escrow/i.test(html), "app markup not found");
  });
}

if (failures > 0) {
  console.error(`${failures} smoke check(s) failed`);
  process.exit(1);
}
console.log("All smoke checks passed");
