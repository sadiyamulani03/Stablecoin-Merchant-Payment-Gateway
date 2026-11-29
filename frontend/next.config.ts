import type { NextConfig } from "next";

/// The optional x402 payment entry points imported by the Base Account connector. Nothing in the
/// merchant portal pays over x402, so they resolve to a stub instead of four extra packages.
const X402_STUB = "./lib/x402-unused.ts";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  turbopack: {
    resolveAlias: {
      "@x402/core/client": X402_STUB,
      "@x402/evm": X402_STUB,
      "@x402/evm/exact/client": X402_STUB,
      "@x402/evm/upto/client": X402_STUB,
      "@x402/svm/exact/client": X402_STUB
    }
  }
};

export default nextConfig;
