import type { LogsSyncConfig } from "../types/common_types.ts";
import { clampInt, minutesToMs } from "../utils/helpers.ts";

const DEFAULT_LOGS_API_PATH = "/api/v1/admin/logs/quick";
const DEFAULT_LOGS_API_KEY_HEADER = "api-key";
const DEFAULT_LOGS_SYNC_INTERVAL_MIN = 2;
const DEFAULT_API_BUCKET_INTERVAL_MIN = 5;
const DEFAULT_LOGS_TIMEOUT_MS = 15_000;
const DEFAULT_LOGS_JOB_TIMEOUT_MIN = 1.5;
const DEFAULT_LOGS_BACKFILL_MAX_HOURS = 24;

function normalizeApiPath(rawPath: string | undefined): string {
  const trimmed = (rawPath ?? DEFAULT_LOGS_API_PATH).trim();
  if (!trimmed) return DEFAULT_LOGS_API_PATH;
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

/** Configuration for the 2-minute external quick-logs sync worker. */
export const LOGS_CONFIG: LogsSyncConfig = {
  enabled: (process.env["LOGS_SYNC_ENABLED"] ?? "true").trim().toLowerCase() !== "false",
  baseUrl: (process.env["LOGS_API_BASE_URL"] ?? process.env["API_BASE_URL"] ?? "")
    .trim()
    .replace(/\/+$/, ""),
  path: normalizeApiPath(process.env["LOGS_API_PATH"]),
  apiKey: (process.env["LOGS_API_KEY"] ?? "").trim(),
  apiKeyHeader:
    (process.env["LOGS_API_KEY_HEADER"] ?? DEFAULT_LOGS_API_KEY_HEADER).trim() ||
    DEFAULT_LOGS_API_KEY_HEADER,
  intervalMs: minutesToMs(
    process.env["LOGS_SYNC_INTERVAL_MIN"],
    DEFAULT_LOGS_SYNC_INTERVAL_MIN,
  ),
  bucketIntervalMs: minutesToMs(
    process.env["API_INTERVAL_MIN"],
    DEFAULT_API_BUCKET_INTERVAL_MIN,
  ),
  timeoutMs: clampInt(
    process.env["LOGS_TIMEOUT_MS"],
    DEFAULT_LOGS_TIMEOUT_MS,
    1_000,
    120_000,
  ),
  jobTimeoutMs: minutesToMs(
    process.env["LOGS_JOB_TIMEOUT_MIN"],
    DEFAULT_LOGS_JOB_TIMEOUT_MIN,
  ),
  backfillMaxHours: clampInt(
    process.env["LOGS_BACKFILL_MAX_HOURS"],
    DEFAULT_LOGS_BACKFILL_MAX_HOURS,
    0,
    168,
  ),
};
