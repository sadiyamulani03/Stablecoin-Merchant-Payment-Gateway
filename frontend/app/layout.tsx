import type { Metadata } from "next";
import "./globals.css";
import { SessionProvider } from "../components/SessionProvider";
import { PrivyProviderWrapper } from "../components/PrivyProviderWrapper";

export const metadata: Metadata = {
  title: "MizanPay — Stablecoin Merchant Gateway",
  description:
    "Single-chain non-custodial export escrow on Polygon Amoy. Exporters and importers open, fund and settle deals in a mock stablecoin.",
  applicationName: "MizanPay",
  formatDetection: { telephone: false }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <PrivyProviderWrapper>
          <SessionProvider>{children}</SessionProvider>
        </PrivyProviderWrapper>
      </body>
    </html>
  );
}
