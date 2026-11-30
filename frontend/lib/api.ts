import { API_URL } from "./config";
import type { OnboardingFieldErrors } from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly fieldErrors: OnboardingFieldErrors;

  constructor(message: string, status: number, options?: { code?: string; fieldErrors?: OnboardingFieldErrors }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = options?.code;
    this.fieldErrors = options?.fieldErrors ?? {};
  }
}

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

type ErrorBody = {
  error?: string;
  message?: string;
  code?: string;
  details?: { formErrors?: string[]; fieldErrors?: OnboardingFieldErrors };
};

function staleBackendMessage(status: number): string {
  return `The gateway API is unreachable or running an older build (HTTP ${status}). Deploy the current backend, then try again.`;
}

/// Fastify answers an unknown route with `{"message":"Route POST:/api/auth/nonce not found","error":"Not Found"}`.
/// That reply comes from the framework, not from our handlers, so it means the deployed build predates
/// the route. Handler 404s (`DEAL_NOT_FOUND`) carry their own message and are passed through untouched.
function isFrameworkNotFound(status: number, body: ErrorBody | null): boolean {
  if (status !== 404) return false;
  const code = body?.error?.trim() ?? "";
  const message = body?.message?.trim() ?? "";
  if (/^not found$/i.test(code)) return true;
  if (/^route\b.*\bnot found$/i.test(message)) return true;
  return !code && !message && !body?.code;
}

/// Turns a failed response into a message a user can act on, and is the single place that decides
/// whether a reply is a real API error or a stale/unreachable backend.
export function apiFailureMessage(status: number, contentType: string, body: ErrorBody | null): string {
  if (isFrameworkNotFound(status, body)) return staleBackendMessage(status);
  const error = body?.error?.trim();
  const message = body?.message?.trim();
  if (error || message) return error || (message as string);
  if (status >= 500 || !contentType.includes("application/json")) return staleBackendMessage(status);
  return `The request failed with status ${status}.`;
}

export async function describeApiFailure(response: Response): Promise<string> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text().catch(() => "");
  let body: ErrorBody | null = null;
  if (text && contentType.includes("application/json")) {
    try {
      body = JSON.parse(text) as ErrorBody;
    } catch {
      body = null;
    }
  }
  return apiFailureMessage(response.status, contentType, body);
}

/// Every API call carries the httpOnly session cookie; the page never handles a bearer token.
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.headers) Object.assign(headers, options.headers);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      credentials: "include",
      signal: options.signal,
      body:
        options.body === undefined
          ? undefined
          : typeof options.body === "string"
            ? options.body
            : JSON.stringify(options.body)
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Cannot reach the gateway API. Check the backend URL and try again.", 0);
  }

  const raw = await response.text();
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const body = (parsed && typeof parsed === "object" ? parsed : {}) as ErrorBody;
    const contentType = response.headers.get("content-type") ?? "";
    throw new ApiError(apiFailureMessage(response.status, contentType, body), response.status, {
      code: body.code,
      fieldErrors: body.details?.fieldErrors
    });
  }

  return parsed as T;
}

export function errorMessage(error: unknown, fallback = "Something went wrong."): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
