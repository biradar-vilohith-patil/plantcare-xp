import { supabase } from "./supabase";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(/\/$/, "");
const DEFAULT_TIMEOUT_MS = 20000;

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function errorMessage(payload, status) {
  const detail = payload?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => (typeof item === "string" ? item : item?.msg || JSON.stringify(item)))
      .join("; ");
  }
  return `Request failed (${status})`;
}

/**
 * Central API client. Every backend call goes through here so auth, timeouts,
 * error messages and retry behaviour are consistent across the app.
 */
export async function api(path, { method = "GET", body, form, signal, timeoutMs = DEFAULT_TIMEOUT_MS, retries = 0 } = {}) {
  const headers = { ...(await authHeaders()) };
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onAbort = () => controller.abort();
    if (signal) signal.addEventListener("abort", onAbort);
    let response;
    try {
      response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload, signal: controller.signal });
    } catch (error) {
      clearTimeout(timer);
      if (signal) signal.removeEventListener("abort", onAbort);
      if (error?.name === "AbortError" && signal?.aborted) throw error;
      lastError = new ApiError(
        error?.name === "AbortError"
          ? `The backend at ${API_BASE} did not respond within ${Math.round(timeoutMs / 1000)} s.`
          : `Cannot reach the backend at ${API_BASE}. Is the FastAPI server running?`,
        0,
        null
      );
      if (attempt < retries) continue;
      throw lastError;
    }
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);

    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { detail: text };
      }
    }
    if (!response.ok) {
      const error = new ApiError(errorMessage(data, response.status), response.status, data);
      // Retry only transient server errors on idempotent (GET) calls.
      if (response.status >= 500 && method === "GET" && attempt < retries) {
        lastError = error;
        continue;
      }
      throw error;
    }
    return data;
  }
  throw lastError;
}

export const apiGet = (path, options) => api(path, { ...options, retries: options?.retries ?? 1 });
export const apiPost = (path, body) => api(path, { method: "POST", body });
export const apiPatch = (path, body) => api(path, { method: "PATCH", body });
export const apiDelete = (path) => api(path, { method: "DELETE" });
export const apiBase = API_BASE;