import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The E2E suite drives the dev server over 127.0.0.1; Next blocks cross-origin dev assets by
  // default, which would stop the client bundle from hydrating.
  allowedDevOrigins: ["127.0.0.1", "localhost"]
};

export default nextConfig;
