import type { NextConfig } from "next";

/// Production serves the API under this app's own origin so the session cookie stays first-party;
/// `API_PROXY_TARGET` is a server-side variable (never NEXT_PUBLIC) pointing at the real backend.
const apiProxyTarget = (process.env.API_PROXY_TARGET || "").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The E2E suite drives the dev server over 127.0.0.1; Next blocks cross-origin dev assets by
  // default, which would stop the client bundle from hydrating.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async rewrites() {
    if (!apiProxyTarget) return [];
    return [{source: "/api/:path*", destination: `${apiProxyTarget}/api/:path*`}];
  }
};

export default nextConfig;
