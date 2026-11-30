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

/// Turns a failed response into a message a user can act on. A 404 or an HTML body almost always
/// means the proxy target is an old backend or the API is down, not that the route is wrong.
export async function describeApiFailure(response: Response): Promise<string> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await response.json().catch(() => null)) as ErrorBody | null;
    const message = body?.error || body?.message;
    if (message) return message;
  }
  if (response.status === 404 || !contentType.includes("application/json") || response.status >= 500) {
    return `The gateway API is unreachable or running an older build (HTTP ${response.status}). Deploy the current backend, then try again.`;
  }
  return `The request failed with status ${response.status}.`;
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
    const body = (parsed ?? {}) as ErrorBody;
    const contentType = response.headers.get("content-type") ?? "";
    const message =
      body.error ||
      body.message ||
      (response.status === 404 || !contentType.includes("application/json")
        ? `The gateway API is unreachable or running an older build (HTTP ${response.status}). Deploy the current backend, then try again.`
        : `The request failed with status ${response.status}.`);
    throw new ApiError(message, response.status, {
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
