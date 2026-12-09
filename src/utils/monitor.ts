import type { MonitorUptimeStatus } from "../types/common_types.ts";
import {
  addIstDaysInUtc,
  createLogger,
  floorToInterval,
  msUntilNextInterval,
  startOfIstDayInUtc,
  toIstDateKey,
} from "./helpers.ts";
import { HttpStatusCode, HttpStatusMessage } from "./status_codes.ts";

export interface HttpStatusClassification {
  isSuccess: boolean;
  status: MonitorUptimeStatus;
  errorMessage: string | null;
}

const REQUEST_TIMEOUT_STATUS = 408;
const GATEWAY_TIMEOUT_STATUS = 504;

/** Classifies an HTTP response dynamically using `HttpStatusCode` and `HttpStatusMessage`. */
export function classifyHttpStatus(
  statusCode: number,
  responseTimeMs: number,
  degradedThresholdMs: number,
  bodyFailureMessage: string | null = null
): HttpStatusClassification {
  const isSuccessCode = statusCode >= HttpStatusCode.OK && statusCode < 300;
  if (!isSuccessCode) {
    const isTimeoutStatus =
      statusCode === REQUEST_TIMEOUT_STATUS || statusCode === GATEWAY_TIMEOUT_STATUS;
    const knownMessage = HttpStatusMessage[statusCode as HttpStatusCode];

    return {
      isSuccess: false,
      status: isTimeoutStatus ? "TIMEOUT" : "DOWN",
      errorMessage: knownMessage
        ? `${statusCode} ${knownMessage}`
        : `Unexpected HTTP status ${statusCode}`,
    };
  }

  if (bodyFailureMessage) {
    return {
      isSuccess: false,
      status: "DOWN",
      errorMessage: bodyFailureMessage,
    };
  }

  const isDegraded = responseTimeMs > degradedThresholdMs;
  return {
    isSuccess: true,
    status: isDegraded ? "DEGRADED" : "OPERATIONAL",
    errorMessage: null,
  };
}

/** Classifies a failed fetch/read error into TIMEOUT or NETWORK_ERROR. */
export function classifyMonitorError(
  error: unknown,
  timeoutMs: number
): { status: Extract<MonitorUptimeStatus, "TIMEOUT" | "NETWORK_ERROR">; errorMessage: string } {
  const isTimeout =
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError");
  const rawMessage = error instanceof Error ? error.message : String(error);
  const message = isTimeout
    ? `Request timed out after ${timeoutMs}ms`
    : rawMessage;

  return {
    status: isTimeout ? "TIMEOUT" : "NETWORK_ERROR",
    errorMessage: message.slice(0, 500),
  };
}

export interface IntervalSchedulerOptions {
  scope: string;
  intervalMs: number;
  jobTimeoutMs: number;
  onJob: (scheduledAt: Date, signal: AbortSignal) => Promise<void>;
  onFirstJob?: () => Promise<void>;
}

/**
 * Runs an interval-aligned worker with overlap protection, per-job timeout cancellation,
 * and graceful shutdown support.
 */
export function createIntervalScheduler(options: IntervalSchedulerOptions) {
  const log = createLogger(options.scope);

  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> | null = null;
  let activeController: AbortController | null = null;
  let totalJobs = 0;
  let skippedJobs = 0;
  let lastJobAt: Date | null = null;
  let lastDurationMs: number | null = null;
  let firstCallbackPending = Boolean(options.onFirstJob);

  async function executeJob(): Promise<void> {
    if (stopped) return;
    if (inFlight) {
      skippedJobs += 1;
      log.warn("Skipping job; previous cycle still running", { skippedJobs });
      return;
    }

    const scheduledAt = floorToInterval(options.intervalMs);
    const jobStart = performance.now();
    const controller = new AbortController();
    activeController = controller;

    let jobTimedOut = false;
    const jobTimeout =
      options.jobTimeoutMs > 0
        ? setTimeout(() => {
            jobTimedOut = true;
            log.warn("Job budget exceeded; aborting remaining work", {
              scheduledAt,
              jobTimeoutMs: options.jobTimeoutMs,
            });
            controller.abort(new Error(`Job exceeded ${options.jobTimeoutMs}ms`));
          }, options.jobTimeoutMs)
        : null;

    inFlight = (async () => {
      try {
        await options.onJob(scheduledAt, controller.signal);
        totalJobs += 1;
        lastJobAt = scheduledAt;
        lastDurationMs = Math.round(performance.now() - jobStart);

        if (jobTimedOut) {
          log.warn("Job finished after timeout abort", {
            scheduledAt,
            durationMs: lastDurationMs,
          });
        }

        if (firstCallbackPending && options.onFirstJob && !stopped) {
          firstCallbackPending = false;
          await options.onFirstJob();
        }
      } catch (error) {
        lastDurationMs = Math.round(performance.now() - jobStart);
        log.error("Worker job failed", {
          scheduledAt,
          error: error instanceof Error ? error.message : String(error),
        });
      } finally {
        if (jobTimeout) clearTimeout(jobTimeout);
        activeController = null;
        inFlight = null;
      }
    })();

    await inFlight;
  }

  function scheduleNext(): void {
    if (stopped) return;
    timer = setTimeout(() => {
      if (!stopped) {
        void executeJob().finally(scheduleNext);
      }
    }, msUntilNextInterval(options.intervalMs));
  }

  void executeJob().finally(scheduleNext);

  return {
    stop: async () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      activeController?.abort(new Error("Worker shutting down"));
      if (inFlight) await inFlight;
      log.info("Worker stopped", { totalJobs, skippedJobs });
    },
    getStatus: () => ({
      running: !stopped,
      isChecking: inFlight !== null,
      totalJobs,
      skippedJobs,
      lastJobAt,
      lastDurationMs,
    }),
  };
}

export interface DailyAggregatorOptions {
  scope: string;
  aggregationIntervalMs: number;
  lookbackDays: number;
  /** Aggregates [startUtc, endUtcExclusive) and returns number of upserted daily rows. */
  aggregateRange: (startUtc: Date, endUtcExclusive: Date) => Promise<number>;
}

const MIDNIGHT_OVERLAP_MS = 15 * 60_000;

/**
 * Shared daily metric aggregator scheduler.
 * Routine runs process today in IST (plus yesterday briefly after IST midnight);
 * backfill runs day-by-day in IST (using UTC instants for DB queries) to avoid large multi-day sorts.
 */
export function startDailyAggregator(options: DailyAggregatorOptions) {
  const log = createLogger(options.scope);
  const lookbackDays = Math.max(1, options.lookbackDays);

  let stopped = false;
  let inFlight: Promise<number> | null = null;
  let lastRunAt: Date | null = null;
  let totalRuns = 0;
  let lastIstDayKey = toIstDateKey();

  function runCycle(backfill: boolean): Promise<number> {
    if (inFlight) return inFlight;

    inFlight = (async () => {
      try {
        const now = new Date();
        const todayStart = startOfIstDayInUtc(now);
        const todayKey = toIstDateKey(now);
        const msSinceMidnight = now.getTime() - todayStart.getTime();

        let upserted = 0;

        if (backfill) {
          for (let offset = -(lookbackDays - 1); offset <= 0; offset += 1) {
            if (stopped) break;
            const dayStart = addIstDaysInUtc(todayStart, offset);
            upserted += await options.aggregateRange(dayStart, addIstDaysInUtc(dayStart, 1));
          }
        } else {
          const includeYesterday =
            todayKey !== lastIstDayKey || msSinceMidnight < MIDNIGHT_OVERLAP_MS;
          const rangeStart = includeYesterday ? addIstDaysInUtc(todayStart, -1) : todayStart;
          upserted = await options.aggregateRange(rangeStart, addIstDaysInUtc(todayStart, 1));
        }

        lastIstDayKey = todayKey;
        lastRunAt = now;
        totalRuns += 1;
        return upserted;
      } catch (error) {
        log.error("Daily aggregation failed", {
          error: error instanceof Error ? error.message : String(error),
        });
        return 0;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  }

  const timer = setInterval(() => {
    if (!stopped) void runCycle(false);
  }, options.aggregationIntervalMs);

  log.info("Daily aggregator started");

  return {
    runBackfill: () => runCycle(true),
    stop: async () => {
      stopped = true;
      clearInterval(timer);
      if (inFlight) await inFlight;
      log.info("Daily aggregator stopped", { totalRuns });
    },
    getStatus: () => ({
      running: !stopped,
      isAggregating: inFlight !== null,
      lastRunAt,
      totalRuns,
    }),
  };
}
