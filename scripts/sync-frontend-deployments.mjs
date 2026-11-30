import fs from "node:fs";
import path from "node:path";

/// The frontend cannot import files outside its own package root, so deployments/<chainId>.json
/// is copied into frontend/lib/deployments.json at dev/build time. The root files stay canonical.
const root = path.resolve(import.meta.dirname, "..");
const deploymentsDir = path.join(root, "deployments");
const out = path.join(root, "frontend", "lib", "deployments.json");

const chains = fs
  .readdirSync(deploymentsDir)
  .filter((file) => /^\d+\.json$/.test(file))
  .map((file) => JSON.parse(fs.readFileSync(path.join(deploymentsDir, file), "utf8")))
  .map((deployment) => ({
    key: deployment.key,
    chainId: deployment.chainId,
    name: deployment.name,
    nativeCurrency: deployment.nativeCurrency,
    rpcUrl: deployment.rpcUrl,
    explorer: deployment.explorer,
    token: deployment.token,
    escrow: {address: deployment.escrow.address, blockNumber: deployment.escrow.blockNumber},
  }))
  .sort((a, b) => a.chainId - b.chainId);

fs.writeFileSync(out, `${JSON.stringify({chains, generatedAt: new Date().toISOString()}, null, 2)}\n`);
console.log(`Wrote ${path.relative(root, out)} (${chains.map((c) => c.key).join(", ")})`);
