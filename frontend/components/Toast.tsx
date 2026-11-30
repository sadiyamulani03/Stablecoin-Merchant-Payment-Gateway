"use client";

import { useCallback, useState } from "react";

export type ToastTone = "pending" | "success" | "danger";
export type Toast = { id: number; tone: ToastTone; title: string; detail?: string };

let nextId = 1;

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((tone: ToastTone, title: string, detail?: string) => {
    const id = nextId++;
    setToasts((current) => [...current, { id, tone, title, detail }]);
    if (tone !== "pending") {
      setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 7000);
    }
    return id;
  }, []);

  const update = useCallback((id: number, tone: ToastTone, title: string, detail?: string) => {
    setToasts((current) =>
      current.map((toast) => (toast.id === id ? {...toast, tone, title, detail} : toast))
    );
    if (tone !== "pending") {
      setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 7000);
    }
  }, []);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return { toasts, push, update, dismiss };
}

export function ToastStack({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.tone}`}>
          <div>
            <strong>{toast.title}</strong>
            {toast.detail ? <div className="small muted">{toast.detail}</div> : null}
          </div>
          <button type="button" className="btn ghost sm" onClick={() => onDismiss(toast.id)} aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
