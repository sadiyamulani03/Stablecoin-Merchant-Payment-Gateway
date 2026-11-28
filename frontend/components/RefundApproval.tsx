"use client";

import { useCallback, useState } from "react";
import Shell from "./Shell";
import { Button, Card } from "./ui";

export default function RefundApproval({
  dealId,
  amount,
  onApprove,
  onCancel,
}: {
  dealId: string;
  amount: string;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleApprove = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      onApprove();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }, [onApprove]);

  return (
    <Shell>
      <Card>
        <div style={{ marginBottom: 12 }}>
          <h3>Approve refund for deal {dealId.slice(0, 10)}…</h3>
          <p className="muted small">
            This will approve a refund of {amount} tokens to the importer.
          </p>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <Button onClick={handleApprove} disabled={busy}>
            {busy ? "Processing..." : "Approve refund"}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        </div>
        {error ? <p style={{ color: "red", marginTop: 12 }}>{error}</p> : null}
      </Card>
    </Shell>
  );
}
