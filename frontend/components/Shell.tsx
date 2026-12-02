"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { API_URL_CONFIGURED, DEPLOYMENT_ADDRESSES_MISSING, NETWORKS, DEFAULT_CHAIN } from "../lib/config";
import { useSession } from "./SessionProvider";
import { Alert } from "./ui";
import { shortenAddress } from "../lib/format";

const NAV_LINKS = [
  { href: "/escrow", label: "Deals" },
  { href: "/escrow/new", label: "New deal" },
  { href: "/settings", label: "Settings" }
];

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { session, isAuthenticated, signOut, sessionError } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);

  const misconfigured = !API_URL_CONFIGURED || DEPLOYMENT_ADDRESSES_MISSING;
  const isActive = (href: string) =>
    href === "/escrow" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="shell">
      <a className="skip-link" href="#main">
        Skip to main content
      </a>

      <header className="nav">
        <Link href="/" className="brand" onClick={() => setMenuOpen(false)}>
          <span className="brand-mark" aria-hidden="true">
            M
          </span>
          mizan<span>pay</span>
        </Link>

        <button
          type="button"
          className="nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? "Close" : "Menu"}
        </button>

        <div id="primary-navigation" className={`nav-panel${menuOpen ? " open" : ""}`}>
          <nav className="navlinks" aria-label="Primary">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="cluster" style={{ justifyContent: "flex-end" }}>
            {isAuthenticated && session ? (
              <>
                <span className="wallet-chip mono" title={session.walletAddress}>
                  {shortenAddress(session.walletAddress)}
                </span>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => {
                    void signOut().then(() => router.push("/login"));
                  }}
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link className="btn sm" href="/login">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* /login renders this itself, inside the sign-in card. */}
      {sessionError && pathname !== "/login" ? (
        <div style={{ margin: "16px 0 0" }}>
          <Alert tone="danger" title="Cannot check your session">
            {sessionError}
          </Alert>
        </div>
      ) : null}

      {misconfigured ? (
        <div className="notice" style={{ margin: "16px 0 0" }}>
          {!API_URL_CONFIGURED
            ? "Backend API is not configured. In production set API_PROXY_TARGET; locally set NEXT_PUBLIC_API_URL."
            : "Contract addresses are missing from deployments/<chainId>.json. Run the deploy script and sync."}
        </div>
      ) : null}

      <main className="main" id="main">
        {children}
      </main>

      <footer className="footer">
        <div className="cluster" style={{ justifyContent: "space-between" }}>
          <span>MizanPay · Testnet only · mDDSC is a mock token with no real value.</span>
          <span className="muted-soft">{NETWORKS[DEFAULT_CHAIN].name}</span>
        </div>
      </footer>
    </div>
  );
}
