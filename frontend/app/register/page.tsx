"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Shell from "../../components/Shell";
import WalletSignIn from "../../components/WalletSignIn";
import { Alert, Card, Field, SkeletonLines } from "../../components/ui";
import { useSession } from "../../components/SessionProvider";
import { apiFetch, errorMessage } from "../../lib/api";
import { profileSchema, zodFieldErrors, type FieldErrors } from "../../lib/validation";

const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
const CATEGORIES = [
  "Retail",
  "Food and beverage",
  "Transport",
  "Travel",
  "Healthcare",
  "Professional services",
  "Education",
  "Other"
];

const INITIAL = {
  name: "",
  tradeLicense: "",
  emirate: "Dubai",
  category: "Retail",
  settlementPreference: "stablecoin" as "stablecoin" | "partner-fiat"
};

export default function Register() {
  const router = useRouter();
  const { session, isResolved } = useSession();
  const [form, setForm] = useState(INITIAL);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  function update<K extends keyof typeof INITIAL>(key: K, value: (typeof INITIAL)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setFieldErrors({});
    setFormError("");
    const parsed = profileSchema.safeParse(form);
    if (!parsed.success) {
      setFieldErrors(zodFieldErrors(parsed.error));
      return;
    }
    setBusy(true);
    try {
      await apiFetch("/api/merchants/onboard", { method: "POST", body: parsed.data });
      setSaved(true);
      setTimeout(() => router.push("/escrow"), 800);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!isResolved) {
    return (
      <Shell>
        <Card>
          <SkeletonLines count={5} />
        </Card>
      </Shell>
    );
  }

  if (!session) {
    return (
      <Shell>
        <div className="pagehead">
          <div>
            <div className="eyebrow">Merchant onboarding</div>
            <h1>Sign in first</h1>
            <p>Your wallet is your merchant identity. Sign a message to create or reopen your profile.</p>
          </div>
        </div>
        <Card className="pad-lg">
          <WalletSignIn redirectTo="/register" />
        </Card>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="pagehead">
        <div>
          <div className="eyebrow">Merchant onboarding</div>
          <h1>Business profile</h1>
          <p>
            Signed in as <span className="mono">{session.walletAddress}</span>. These details are
            stored for the demo only and are not KYC-verified.
          </p>
        </div>
        <Link className="btn secondary" href="/escrow">
          Skip for now
        </Link>
      </div>

      <div className="split">
        <Card className="pad-lg">
          <form className="form" onSubmit={submit} noValidate>
            <div className="form-grid">
              <Field label="Business name" htmlFor="name" error={fieldErrors.name?.[0]}>
                <input
                  id="name"
                  value={form.name}
                  onChange={(event) => update("name", event.target.value)}
                  placeholder="Al Noor Trading LLC"
                />
              </Field>
              <Field label="Trade licence reference" htmlFor="tradeLicense" error={fieldErrors.tradeLicense?.[0]}>
                <input
                  id="tradeLicense"
                  value={form.tradeLicense}
                  onChange={(event) => update("tradeLicense", event.target.value)}
                  placeholder="DED-123456"
                />
              </Field>
              <Field label="Emirate" htmlFor="emirate">
                <select id="emirate" value={form.emirate} onChange={(event) => update("emirate", event.target.value)}>
                  {EMIRATES.map((emirate) => (
                    <option key={emirate}>{emirate}</option>
                  ))}
                </select>
              </Field>
              <Field label="Category" htmlFor="category">
                <select id="category" value={form.category} onChange={(event) => update("category", event.target.value)}>
                  {CATEGORIES.map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </Field>
            </div>

            <Field label="Settlement preference" htmlFor="settlementPreference">
              <select
                id="settlementPreference"
                value={form.settlementPreference}
                onChange={(event) =>
                  update("settlementPreference", event.target.value as "stablecoin" | "partner-fiat")
                }
              >
                <option value="stablecoin">Stablecoin (mDDSC)</option>
                <option value="partner-fiat">Licensed partner fiat — not enabled</option>
              </select>
            </Field>

            {formError ? <Alert tone="danger">{formError}</Alert> : null}
            {saved ? <Alert tone="success">Profile saved. Redirecting to your deals…</Alert> : null}

            <button className="btn" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
            </button>
          </form>
        </Card>

        <Alert tone="warning" title="Prototype limitation">
          Trade licence details are stored as supplied and are not verified against a KYC provider.
          This account is testnet-only.
        </Alert>
      </div>
    </Shell>
  );
}
