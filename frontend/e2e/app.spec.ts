import { test, expect, type Page } from "@playwright/test";

const API = "http://127.0.0.1:4000";
const WALLET = "0x81a4d25ae3f981a67ab6098aa8ea2b7b821d734e";
const DEAL_ID = `0x${"ab".repeat(32)}`;

/// A browser wallet good enough for connection prompts. Signing is exercised by the contract
/// tests and the on-chain demo script, not by this mocked E2E run.
async function mockWallet(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as {ethereum: unknown}).ethereum = {
      isMetaMask: true,
      request: async ({method}: {method: string}) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") {
          return ["0x81A4d25Ae3f981A67ab6098AA8Ea2b7B821d734E"];
        }
        if (method === "eth_chainId") return "0x13882";
        return null;
      },
      on: () => undefined,
      removeListener: () => undefined
    };
  });
}

const deal = {
  dealId: DEAL_ID,
  exporter: WALLET,
  importer: "0x2222222222222222222222222222222222222222",
  arbiter: "0x3333333333333333333333333333333333333333",
  treasury: "0x4444444444444444444444444444444444444444",
  amountRaw: "100000",
  amount: "1000.0",
  feeBps: 100,
  exportDeadline: Math.floor(Date.now() / 1000) + 86400 * 10,
  disputeWindow: 86400 * 7,
  shippedAt: 0,
  disputedAt: 0,
  resolutionBps: 0,
  status: 1,
  statusName: "Funded",
  evidenceHash: `0x${"0".repeat(64)}`
};

async function mockApi(page: Page, options: {signedIn?: boolean} = {}) {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: options.signedIn === false ? 401 : 200,
      contentType: "application/json",
      body: JSON.stringify({walletAddress: WALLET, merchantId: "m-1", merchant: null})
    })
  );
  await page.route("**/api/deals?**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({chainId: 80002, decimals: 2, deals: [deal]})
    })
  );
  await page.route("**/api/stats", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({chainId: 80002, decimals: 2, totalDeals: 1, byStatus: {Funded: 1}, settledVolume: "0.0", lockedVolume: "1000.0"})
    })
  );
  await page.route("**/api/deals/*", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        source: "chain",
        chainId: 80002,
        explorer: "https://amoy.polygonscan.com",
        token: {address: "0x06289D9c452369abcb9bc1b5D6Adf80982C5679C", symbol: "mDDSC", decimals: 2},
        deal,
        timeline: [
          {
            id: "0xhash-0",
            name: "DealFunded",
            blockNumber: 54206600,
            txHash: `0x${"cd".repeat(32)}`,
            logIndex: 0,
            args: {}
          }
        ]
      })
    })
  );
}

test("home page explains the escrow product", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Trade escrow");
  await expect(page.getByRole("link", { name: "Open the app" })).toBeVisible();
});

test("signed-out visitors are asked to sign in", async ({ page }) => {
  await mockApi(page, {signedIn: false});
  await page.goto("/escrow");
  await expect(page.getByRole("heading", { name: "Your deals" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" }).first()).toBeVisible();
});

test("dashboard shows the deal with the exporter role and next step", async ({ page }) => {
  await mockApi(page);
  await mockWallet(page);
  await page.goto("/escrow");

  await expect(page.getByRole("heading", { name: "Your deals" })).toBeVisible();
  await expect(page.getByText(/1000(.0)? mDDSC/).first()).toBeVisible();
  await expect(page.getByText("exporter", { exact: true })).toBeVisible();
  await expect(page.getByText("Mark shipped")).toBeVisible();
  await expect(page.getByRole("button", { name: /Test faucet/ })).toBeVisible();
});

test("deal detail renders the timeline and explorer link", async ({ page }) => {
  await mockApi(page);
  await mockWallet(page);
  await page.goto(`/escrow/${DEAL_ID}`);

  await expect(page.getByRole("heading", { name: "1000.0 mDDSC" })).toBeVisible();
  await expect(page.getByText("Escrow funded")).toBeVisible();
  await expect(page.getByText("Export deadline")).toBeVisible();
  await expect(page.locator(`a[href*="amoy.polygonscan.com/tx/"]`).first()).toBeVisible();
});

test("create-deal form validates addresses before touching the wallet", async ({ page }) => {
  await mockApi(page);
  await page.goto("/escrow/new");
  await expect(page.getByRole("heading", { name: "Open a trade deal" })).toBeVisible();

  await page.getByLabel("Importer address").fill("0xnope");
  await page.getByLabel("Arbiter address").fill("0x3333333333333333333333333333333333333333");
  await page.getByLabel("Amount (mDDSC)").fill("100");
  await page.getByRole("button", { name: "Open deal", exact: true }).click();
  await expect(page.getByText("Enter a valid importer address.")).toBeVisible();
});
