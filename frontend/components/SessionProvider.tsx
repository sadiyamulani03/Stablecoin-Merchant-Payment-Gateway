"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import { clearSession, clearWalletSession, getSession, saveSession, type Session } from "../lib/auth";

type Listener = () => void;

const listeners = new Set<Listener>();
let current: Session | null = null;
let initialized = false;

function emit(): void {
  for (const listener of listeners) listener();
}

function readSession(): Session | null {
  const session = getSession();
  if (session && session.expiresAt && session.expiresAt <= Date.now()) {
    clearSession();
    return null;
  }
  return session;
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Session | null {
  if (!initialized) {
    initialized = true;
    current = readSession();
  }
  return current;
}

function getServerSnapshot(): Session | null {
  return null;
}

/// After hydration React keeps the server snapshot when both sides are null, so a signed-out
/// browser would never re-render and could never learn that its session had been resolved.
const getIsClient = () => true;
const getIsServer = () => false;

type SessionContextValue = {
  session: Session | null;
  isAuthenticated: boolean;
  isResolved: boolean;
  signIn: (input: { token: string; merchantId: string; name?: string; remember?: boolean }) => Session;
  signOut: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

/// Wallet teardown lives with the wallet providers, which are not always mounted, so signing out
/// publishes an event instead of reaching into them from here.
const signOutListeners = new Set<Listener>();

export function onSignOut(listener: Listener): () => void {
  signOutListeners.add(listener);
  return () => {
    signOutListeners.delete(listener);
  };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const session = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const hydrated = useSyncExternalStore(subscribe, getIsClient, getIsServer);

  const signIn = useCallback<SessionContextValue["signIn"]>((input) => {
    const saved = saveSession(input);
    initialized = true;
    current = saved;
    emit();
    return saved;
  }, []);

  const signOut = useCallback(() => {
    clearSession();
    // The wallet session from Google/email sign-in is a separate sign-in path; signing out must clear
    // it too, otherwise a signed-out browser would still look signed in to the gated pages.
    clearWalletSession();
    initialized = true;
    current = null;
    emit();
    for (const listener of signOutListeners) listener();
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      isAuthenticated: Boolean(session?.token),
      isResolved: hydrated,
      signIn,
      signOut
    }),
    [hydrated, session, signIn, signOut]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error("useSession must be used inside SessionProvider");
  return context;
}
