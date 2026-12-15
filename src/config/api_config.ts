import type { ApiCommonConfig } from "../types/common_types.ts";
import { minutesToMs } from "../utils/helpers.ts";

const DEFAULT_STALE_DATA_MESSAGE = "no new data found but old data fetched";

function resolveStaleDataMessage(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/^["']|["']$/g, "");
  if (!trimmed) return DEFAULT_STALE_DATA_MESSAGE;
  if (trimmed.toLowerCase() === "false" || trimmed.toLowerCase() === "off") {
    return "";
  }
  return trimmed;
}

export const API_CONFIG: ApiCommonConfig = {
  baseUrl: (process.env["API_BASE_URL"] ?? "").trim().replace(/\/+$/, ""),
  apiKey: (process.env["API_KEY"] ?? "").trim(),
  intervalMs: minutesToMs(process.env["API_INTERVAL_MIN"], 5),
  timeoutMs: Number.parseInt(process.env["API_TIMEOUT_MS"] || "10000", 10),
  jobTimeoutMs: minutesToMs(process.env["API_JOB_TIMEOUT_MIN"], 4.5),
  maxConcurrency: Number.parseInt(
    process.env["API_MAX_CONCURRENCY"] || "20",
    10
  ),
  aggregationIntervalMs: minutesToMs(
    process.env["API_AGGREGATION_INTERVAL_MIN"],
    5
  ),
  staleDataMessage: resolveStaleDataMessage(
    process.env["API_STALE_DATA_MESSAGE"]
  ),
};
