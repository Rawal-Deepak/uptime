const DEFAULT_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

function buildUrl(path, params, baseUrl = "") {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const fullPath = `${normalizedBase}${normalizedPath}`;

  if (!params || Object.keys(params).length === 0) {
    return fullPath;
  }

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      search.append(key, String(value));
    }
  }

  const query = search.toString();
  if (!query) return fullPath;
  return `${fullPath}${fullPath.includes("?") ? "&" : "?"}${query}`;
}

async function parseResponseBody(response) {
  if (response.status === 204 || response.status === 205) {
    return null;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return response.json();
  }

  const text = await response.text();
  return text || null;
}

/** Shared HTTP request handler used by all method-specific helpers. */
export async function apiRequest(method, path, options = {}) {
  const {
    params,
    body,
    headers = {},
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    baseUrl = "",
    credentials = "same-origin",
  } = options;

  const controller = new AbortController();
  let timedOut = false;

  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const requestHeaders = {
    Accept: "application/json",
    ...headers,
  };

  let serializedBody;
  if (body !== undefined && body !== null && method !== "GET" && method !== "HEAD") {
    if (body instanceof FormData || typeof body === "string") {
      serializedBody = body;
    } else {
      requestHeaders["Content-Type"] = requestHeaders["Content-Type"] ?? "application/json";
      serializedBody = JSON.stringify(body);
    }
  }

  try {
    const response = await fetch(buildUrl(path, params, baseUrl), {
      method,
      headers: requestHeaders,
      body: serializedBody,
      signal: controller.signal,
      credentials,
    });

    const data = await parseResponseBody(response);

    if (!response.ok) {
      const errorMessage =
        (data &&
          typeof data === "object" &&
          (data.responseStatus?.message || data.message || data.error)) ||
        `Request failed with status ${response.status}`;
      throw new ApiError(String(errorMessage), response.status, data);
    }

    if (
      data &&
      typeof data === "object" &&
      "responseStatus" in data &&
      "responseData" in data
    ) {
      return data.responseData;
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (timedOut) {
      throw new ApiError("Request timed out", 408);
    }
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function apiGet(path, options = {}) {
  return apiRequest("GET", path, options);
}

export function apiPost(path, body, options = {}) {
  return apiRequest("POST", path, { ...options, body });
}

export function apiPut(path, body, options = {}) {
  return apiRequest("PUT", path, { ...options, body });
}

export function apiPatch(path, body, options = {}) {
  return apiRequest("PATCH", path, { ...options, body });
}

export function apiDelete(path, options = {}) {
  return apiRequest("DELETE", path, options);
}
