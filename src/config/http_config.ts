import type { CommonConfig } from "../types/common_types.ts";
import { minutesToMs } from "../utils/helpers.ts";

export const HTTP_CONFIG: CommonConfig = {
  intervalMs: minutesToMs(process.env["HTTP_INTERVAL_MIN"], 5),
  timeoutMs: Number.parseInt(process.env["HTTP_TIMEOUT_MS"] || "10000", 10),
  jobTimeoutMs: minutesToMs(process.env["HTTP_JOB_TIMEOUT_MIN"], 4.5),
  maxConcurrency: Number.parseInt(
    process.env["HTTP_MAX_CONCURRENCY"] || "10",
    10,
  ),
  aggregationIntervalMs: minutesToMs(
    process.env["HTTP_AGGREGATION_INTERVAL_MIN"],
    5,
  ),
};
