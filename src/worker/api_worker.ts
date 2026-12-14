import { Prisma, prisma } from "../../database/src/index.ts";
import { API_CONFIG } from "../config/api_config.ts";
import type {
  ApiEndpointConfig,
  ApiRequestResult,
  HttpMethod,
} from "../types/api_types.ts";
import { runConcurrentPool } from "../utils/concurrency.ts";
import { chunkArray, createLogger, floorToInterval } from "../utils/helpers.ts";
import { fetchActiveMaintenanceKeys } from "../utils/maintenance.ts";
import {
  classifyHttpStatus,
  classifyMonitorError,
  createIntervalScheduler,
} from "../utils/monitor.ts";

const log = createLogger("API_WORKER");
const DB_INSERT_CHUNK_SIZE = 50;
const SLOT_STAGGER_MS = 15;
const MAX_EXPECTED_BODY_CHECK_BYTES = 65_536;

function isInspectableTextResponse(contentType: string | null): boolean {
  if (!contentType) return true;
  return /json|text|xml|javascript/i.test(contentType);
}

function getStringField(
  obj: Record<string, unknown>,
  key: string
): string | null {
  const val = obj[key];
  return typeof val === "string" ? val : null;
}

/**
 * Checks whether an API response indicates stale/fallback data due to an external source outage.
 * Inspects `responseStatus.statusMessage` and `responseStatus.message` first, falling back to
 * top-level `statusMessage`/`message` or raw text when `responseStatus` is absent or truncated.
 */
export function detectStaleDataBodyFailure(
  bodyText: string,
  staleMarker: string
): string | null {
  const marker = staleMarker.trim();
  if (!marker || !bodyText) return null;
  const needle = marker.toLowerCase();

  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const root = parsed as Record<string, unknown>;
      const responseStatus = root["responseStatus"];

      if (
        responseStatus &&
        typeof responseStatus === "object" &&
        !Array.isArray(responseStatus)
      ) {
        const rs = responseStatus as Record<string, unknown>;
        const candidates = [
          getStringField(rs, "statusMessage"),
          getStringField(rs, "message"),
        ];
        for (const text of candidates) {
          if (text && text.toLowerCase().includes(needle)) {
            return `External source down: "${marker}"`;
          }
        }
        return null;
      }

      const topLevelCandidates = [
        getStringField(root, "statusMessage"),
        getStringField(root, "message"),
      ];
      for (const text of topLevelCandidates) {
        if (text && text.toLowerCase().includes(needle)) {
          return `External source down: "${marker}"`;
        }
      }
      return null;
    }
  } catch {
    // Response may be truncated past MAX_EXPECTED_BODY_CHECK_BYTES or non-JSON text.
  }

  if (bodyText.toLowerCase().includes(needle)) {
    return `External source down: "${marker}"`;
  }
  return null;
}

function toQueryParams(
  raw: unknown
): Record<string, string | number | boolean> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = v;
    }
  }
  return out;
}

function buildEndpointUrl(
  baseUrl: string,
  endpointPath: string,
  queryParams?: Record<string, string | number | boolean>
): string {
  const isAbsolute = /^https?:\/\//i.test(endpointPath);
  let url: URL;

  if (isAbsolute) {
    url = new URL(endpointPath);
  } else {
    if (!baseUrl) {
      throw new Error(`API_BASE_URL is required for relative endpoint "${endpointPath}"`);
    }
    const normalizedPath = endpointPath.startsWith("/")
      ? endpointPath
      : `/${endpointPath}`;
    url = new URL(`${baseUrl}${normalizedPath}`);
  }

  if (queryParams) {
    for (const [key, val] of Object.entries(queryParams)) {
      url.searchParams.set(key, String(val));
    }
  }

  return url.toString();
}

function validateStaticConfig(): void {
  if (
    !Number.isInteger(API_CONFIG.intervalMs) ||
    API_CONFIG.intervalMs < 1_000 ||
    !Number.isInteger(API_CONFIG.timeoutMs) ||
    API_CONFIG.timeoutMs < 500 ||
    !Number.isInteger(API_CONFIG.jobTimeoutMs) ||
    API_CONFIG.jobTimeoutMs < 1_000 ||
    !Number.isInteger(API_CONFIG.maxConcurrency) ||
    API_CONFIG.maxConcurrency < 1 ||
    !Number.isInteger(API_CONFIG.aggregationIntervalMs) ||
    API_CONFIG.aggregationIntervalMs < 10_000
  ) {
    throw new Error("Invalid API_CONFIG timing or concurrency settings");
  }

  if (API_CONFIG.baseUrl) {
    new URL(API_CONFIG.baseUrl);
  }
}

/** Loads active endpoints from PostgreSQL (`ApiEndpoint`). */
async function loadActiveEndpoints(): Promise<ApiEndpointConfig[]> {
  const dbRows = await prisma.apiEndpoint.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
  });

  return dbRows.map((row) => ({
    endpoint: row.endpoint,
    name: row.name,
    method: row.method as HttpMethod,
    description: row.description ?? undefined,
    queryParams: toQueryParams(row.queryParams),
    requestBody: row.requestBody ?? undefined,
    degradedThresholdMs: row.degradedThresholdMs,
    timeoutMs: row.timeoutMs ?? undefined,
    isActive: row.isActive,
  }));
}

async function readBodyCapped(
  response: Response,
  maxBytes: number
): Promise<{ text: string; totalBytesRead: number }> {
  const body = response.body;
  if (!body) {
    return { text: "", totalBytesRead: 0 };
  }

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytesRead = 0;
  let capturedBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytesRead += value.byteLength;
      if (capturedBytes < maxBytes) {
        const remaining = maxBytes - capturedBytes;
        const slice =
          value.byteLength <= remaining ? value : value.subarray(0, remaining);
        chunks.push(slice);
        capturedBytes += slice.byteLength;
      }

      if (totalBytesRead > maxBytes) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(capturedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(combined);
  return { text, totalBytesRead };
}

async function probeApiEndpoint(
  ep: ApiEndpointConfig,
  scheduledAt: Date,
  jobSignal?: AbortSignal
): Promise<ApiRequestResult> {
  const checkedAt = new Date();
  const effectiveTimeoutMs = ep.timeoutMs ?? API_CONFIG.timeoutMs;
  const timeoutSignal = AbortSignal.timeout(effectiveTimeoutMs);
  const combinedSignal = jobSignal
    ? AbortSignal.any([jobSignal, timeoutSignal])
    : timeoutSignal;

  const start = performance.now();

  try {
    const targetUrl = buildEndpointUrl(
      API_CONFIG.baseUrl,
      ep.endpoint,
      ep.queryParams
    );

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      service: "uptime",
      ...(API_CONFIG.apiKey ? { "api-key": API_CONFIG.apiKey } : {}),
    };

    const hasBody =
      ep.requestBody !== undefined &&
      ep.requestBody !== null &&
      ep.method === "POST";

    let bodyPayload: string | undefined;
    if (hasBody) {
      bodyPayload =
        typeof ep.requestBody === "string"
          ? ep.requestBody
          : JSON.stringify(ep.requestBody);
    }

    const response = await fetch(targetUrl, {
      method: ep.method,
      redirect: "follow",
      signal: combinedSignal,
      headers,
      body: bodyPayload,
    });

    const statusCode = response.status;
    const contentType = response.headers.get("content-type");
    const is2xx = statusCode >= 200 && statusCode < 300;
    const shouldCheckStaleBody =
      is2xx &&
      Boolean(API_CONFIG.staleDataMessage) &&
      isInspectableTextResponse(contentType);

    let bodyFailure: string | null = null;
    if (ep.expectedBodyContains || shouldCheckStaleBody) {
      const read = await readBodyCapped(response, MAX_EXPECTED_BODY_CHECK_BYTES);
      if (ep.expectedBodyContains && !read.text.includes(ep.expectedBodyContains)) {
        bodyFailure = `Response body missing expected text "${ep.expectedBodyContains}"`;
      } else if (shouldCheckStaleBody) {
        bodyFailure = detectStaleDataBodyFailure(
          read.text,
          API_CONFIG.staleDataMessage
        );
      }
    } else {
      await response.body?.cancel().catch(() => {});
    }

    const responseTimeMs = Math.max(0, Math.round(performance.now() - start));
    const classification = classifyHttpStatus(
      statusCode,
      responseTimeMs,
      ep.degradedThresholdMs,
      bodyFailure
    );

    return {
      endpoint: ep.endpoint,
      statusCode,
      responseTimeMs,
      isSuccess: classification.isSuccess,
      status: classification.status,
      contentType,
      errorMessage: classification.errorMessage,
      scheduledAt,
      checkedAt,
      completedAt: new Date(),
    };
  } catch (error) {
    const responseTimeMs = Math.max(0, Math.round(performance.now() - start));
    const classified = classifyMonitorError(error, effectiveTimeoutMs);

    return {
      endpoint: ep.endpoint,
      statusCode: null,
      responseTimeMs,
      isSuccess: false,
      status: classified.status,
      contentType: null,
      errorMessage: classified.errorMessage,
      scheduledAt,
      checkedAt,
      completedAt: new Date(),
    };
  }
}

function toPrismaCreateInput(
  row: ApiRequestResult
): Prisma.ApiRequestCreateManyInput {
  return {
    endpoint: row.endpoint,
    statusCode: row.statusCode,
    responseTimeMs: row.responseTimeMs,
    isSuccess: row.isSuccess,
    status: row.status,
    contentType: row.contentType,
    errorMessage: row.errorMessage,
    scheduledAt: row.scheduledAt,
    checkedAt: row.checkedAt,
    completedAt: row.completedAt,
  };
}

/** Runs one sliding-pool probe job across active API endpoints and persists to PostgreSQL. */
export async function runApiCheckJob(
  scheduledAt: Date = floorToInterval(API_CONFIG.intervalMs),
  jobSignal?: AbortSignal
): Promise<ApiRequestResult[]> {
  const [allEndpoints, maintenanceEndpoints] = await Promise.all([
    loadActiveEndpoints(),
    fetchActiveMaintenanceKeys("api", new Date()),
  ]);

  if (allEndpoints.length === 0) {
    log.warn("No active ApiEndpoint rows found in DB; skipping job", {
      scheduledAt,
    });
    return [];
  }

  const endpoints = allEndpoints.filter(
    (ep) => !maintenanceEndpoints.has(ep.endpoint)
  );
  const skippedMaintenanceCount = allEndpoints.length - endpoints.length;
  if (skippedMaintenanceCount > 0) {
    log.info("Skipped API endpoints in active maintenance", {
      scheduledAt,
      skipped: skippedMaintenanceCount,
    });
  }
  if (endpoints.length === 0) {
    return [];
  }

  const requiresBaseUrl = endpoints.some(
    (ep) => !/^https?:\/\//i.test(ep.endpoint)
  );
  if (requiresBaseUrl && !API_CONFIG.baseUrl) {
    log.warn("API_BASE_URL is not configured; skipping API check job", {
      scheduledAt,
      endpoints: endpoints.length,
    });
    return [];
  }

  const jobStart = performance.now();

  const results = await runConcurrentPool(
    endpoints,
    API_CONFIG.maxConcurrency,
    async (ep) => {
      const result = await probeApiEndpoint(ep, scheduledAt, jobSignal);
      if (result.status !== "OPERATIONAL") {
        log.error("API check failed", {
          endpoint: result.endpoint,
          method: ep.method,
          status: result.status,
          code: result.statusCode ?? "N/A",
          latencyMs: result.responseTimeMs,
          ...(result.errorMessage ? { error: result.errorMessage } : {}),
        });
      }
      return result;
    },
    { signal: jobSignal, staggerMs: SLOT_STAGGER_MS }
  );

  let inserted = 0;
  for (const chunk of chunkArray(results, DB_INSERT_CHUNK_SIZE)) {
    const { count } = await prisma.apiRequest.createMany({
      data: chunk.map(toPrismaCreateInput),
      skipDuplicates: true,
    });
    inserted += count;
  }

  const okCount = results.filter((r) => r.status === "OPERATIONAL").length;
  const failedCount = results.length - okCount;

  log.info("Completed API check job", {
    scheduledAt,
    total: results.length,
    ok: okCount,
    failed: failedCount,
    inserted,
    durationMs: Math.round(performance.now() - jobStart),
  });

  return results;
}

/** Starts the interval-aligned concurrent API monitoring worker. */
export function startApiWorker(onFirstJob?: () => Promise<void>) {
  validateStaticConfig();

  log.info("API worker started");

  return createIntervalScheduler({
    scope: "API_WORKER",
    intervalMs: API_CONFIG.intervalMs,
    jobTimeoutMs: API_CONFIG.jobTimeoutMs,
    onJob: async (scheduledAt, signal) => {
      await runApiCheckJob(scheduledAt, signal);
    },
    onFirstJob,
  });
}
