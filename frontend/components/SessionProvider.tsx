"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { BrowserProvider } from "ethers";
import { fetchSession, signInWithWallet, signOutRequest, type Session } from "../lib/auth";

type SessionContextValue = {
  session: Session | null;
  isAuthenticated: boolean;
  isResolved: boolean;
  signIn: (address: string, provider: BrowserProvider) => Promise<Session>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isResolved, setIsResolved] = useState(false);

  const refresh = useCallback(async () => {
    const next = await fetchSession();
    setSession(next);
    setIsResolved(true);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (address: string, provider: BrowserProvider) => {
    const next = await signInWithWallet(address, provider);
    setSession(next);
    setIsResolved(true);
    return next;
  }, []);

  const signOut = useCallback(async () => {
    await signOutRequest();
    setSession(null);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ session, isAuthenticated: Boolean(session), isResolved, signIn, signOut, refresh }),
    [session, isResolved, signIn, signOut, refresh]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}
