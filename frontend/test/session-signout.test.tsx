// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SessionProvider, onSignOut, useSession } from "../components/SessionProvider";
import { getWalletSession, saveWalletSession } from "../lib/auth";

function SignOutProbe() {
  const { signOut, isAuthenticated } = useSession();
  return (
    <div>
      <span>{isAuthenticated ? "signed-in" : "signed-out"}</span>
      <button type="button" onClick={signOut}>
        Sign out
      </button>
    </div>
  );
}

describe("SessionProvider sign-out", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("clears the merchant and wallet sessions and notifies wallet teardown", () => {
    window.localStorage.setItem("gateway_token", "merchant-token");
    window.localStorage.setItem("merchant_id", "7");
    saveWalletSession({ address: "0xAbC0000000000000000000000000000000000001", email: null, provider: "appkit" });

    const listener = vi.fn();
    const stopListening = onSignOut(listener);

    render(
      <SessionProvider>
        <SignOutProbe />
      </SessionProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));

    expect(window.localStorage.getItem("gateway_token")).toBeNull();
    expect(window.localStorage.getItem("merchant_id")).toBeNull();
    expect(getWalletSession()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);

    stopListening();
  });

  it("stops notifying a listener that unsubscribed", () => {
    const listener = vi.fn();
    const stopListening = onSignOut(listener);
    stopListening();

    render(
      <SessionProvider>
        <SignOutProbe />
      </SessionProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(listener).not.toHaveBeenCalled();
  });
});
