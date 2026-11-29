// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import React from "react";

// Static mocks: factory functions are hoisted, so shared state lives in vi.hoisted.
const state = vi.hoisted(() => ({ configured: true }));
const spies = vi.hoisted(() => ({
  push: vi.fn(),
  open: vi.fn().mockResolvedValue(undefined),
  signIn: vi.fn()
}));

vi.mock("wagmi", () => ({ useAccount: vi.fn() }));
vi.mock("@reown/appkit/react", () => ({ useAppKit: vi.fn() }));

vi.mock("../lib/appkit", () => ({
  isAppKitConfigured: () => state.configured
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: spies.push,
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    beforePopState: vi.fn()
  }),
  usePathname: () => "/login"
}));

vi.mock("next/link", () => ({
  default: (props: any) => React.createElement("a", props)
}));

vi.mock("../lib/api", () => ({
  apiFetch: vi.fn(),
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
}));

vi.mock("../components/SessionProvider", () => ({
  useSession: () => ({
    session: null,
    isAuthenticated: false,
    isResolved: true,
    signIn: spies.signIn,
    signOut: vi.fn()
  })
}));

vi.mock("../lib/auth", () => ({ saveWalletSession: vi.fn() }));

import { useAccount } from "wagmi";
import { useAppKit } from "@reown/appkit/react";
import Login from "../app/login/page";
import { apiFetch, ApiError } from "../lib/api";
import { saveWalletSession } from "../lib/auth";

const mockUseAccount = vi.mocked(useAccount);
const mockUseAppKit = vi.mocked(useAppKit);
const mockApiFetch = vi.mocked(apiFetch);
const mockSaveWalletSession = vi.mocked(saveWalletSession);

const CONNECTED_ADDRESS = "0x1234567890123456789012345678901234567890";

function disconnect() {
  mockUseAccount.mockReturnValue({
    address: undefined,
    isConnected: false,
    connector: undefined
  } as any);
}

function connect(address = CONNECTED_ADDRESS) {
  mockUseAccount.mockReturnValue({
    address,
    isConnected: true,
    connector: { id: "walletConnect", name: "Reown", getProvider: vi.fn() }
  } as any);
}

describe("Login page - wallet sign-in through Reown AppKit", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    state.configured = true;
    spies.open.mockResolvedValue(undefined);
    mockUseAppKit.mockReturnValue({ open: spies.open, close: vi.fn() } as any);
    disconnect();
  });

  it("offers Google and email sign-in when AppKit is configured", () => {
    render(<Login />);
    screen.getByRole("button", { name: "Continue with Google or email" });
  });

  it("opens the AppKit wallet sheet when the button is pressed", () => {
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google or email" }));
    expect(spies.open).toHaveBeenCalledTimes(1);
  });

  it("does not sign in from a wallet that was already connected", async () => {
    connect();
    render(<Login />);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mockSaveWalletSession).not.toHaveBeenCalled();
    expect(spies.push).not.toHaveBeenCalled();
    expect(spies.open).not.toHaveBeenCalled();
  });

  it("records the wallet session and opens escrow once a wallet connects", async () => {
    const { rerender } = render(<Login />);
    expect(mockSaveWalletSession).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Continue with Google or email" }));
    connect();
    rerender(<Login />);

    await waitFor(() => {
      expect(mockSaveWalletSession).toHaveBeenCalledWith({
        address: CONNECTED_ADDRESS,
        email: null,
        provider: "appkit"
      });
    });
    expect(spies.push).toHaveBeenCalledWith("/escrow");
  });

  it("hides wallet sign-in but keeps the merchant form when AppKit is not configured", () => {
    state.configured = false;
    render(<Login />);

    expect(screen.queryByRole("button", { name: "Continue with Google or email" })).toBeNull();
    screen.getByLabelText("Email");
    screen.getByRole("button", { name: "Sign in" });
  });

  it("signs a merchant in with email and password", async () => {
    mockApiFetch.mockResolvedValue({
      token: "merchant-token",
      merchantId: "42",
      name: "Aziz Trading"
    });

    render(<Login />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "merchant@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct-horse" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith("/api/auth/login", {
        method: "POST",
        body: { email: "merchant@example.com", password: "correct-horse" }
      });
    });
    expect(spies.signIn).toHaveBeenCalledWith(
      expect.objectContaining({ token: "merchant-token", merchantId: "42" })
    );
    expect(spies.push).toHaveBeenCalledWith("/escrow");
  });

  it("does not call the API when the merchant form is invalid", async () => {
    render(<Login />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "not-an-email" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    });
    expect(mockApiFetch).not.toHaveBeenCalled();
  });

  it("explains a rejected merchant password", async () => {
    mockApiFetch.mockRejectedValue(new ApiError("Invalid email or password", 401));

    render(<Login />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "merchant@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(
        screen.getByText("That email and password combination was not recognised.")
      ).toBeTruthy();
    });
  });
});
