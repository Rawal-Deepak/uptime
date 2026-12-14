import { prisma } from "../../database/src/index.ts";
import { createLogger, minutesToMs } from "../utils/helpers.ts";

const log = createLogger("CLEANUP_WORKER");

const ONE_DAY_MS = 86_400_000;
const DELETE_BATCH_SIZE = 5_000;
const BATCH_PAUSE_MS = 50;

export interface CleanupRunResult {
  cutoffDate: Date;
  deletedApiRequests: number;
  deletedHttpRequests: number;
  deletedApiLogsBuckets: number;
  durationMs: number;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function deleteOlderThanInBatches(
  table: "ApiRequest" | "HttpRequest" | "ApiLogsBucket",
  cutoffDate: Date,
  isStopped: () => boolean,
): Promise<number> {
  let totalDeleted = 0;

  while (!isStopped()) {
    const affected =
      table === "ApiRequest"
        ? await prisma.$executeRaw`
            DELETE FROM "ApiRequest"
            WHERE "id" IN (
              SELECT "id"
              FROM "ApiRequest"
              WHERE "checkedAt" < ${cutoffDate}
              LIMIT ${DELETE_BATCH_SIZE}
            )
          `
        : table === "HttpRequest"
          ? await prisma.$executeRaw`
              DELETE FROM "HttpRequest"
              WHERE "id" IN (
                SELECT "id"
                FROM "HttpRequest"
                WHERE "checkedAt" < ${cutoffDate}
                LIMIT ${DELETE_BATCH_SIZE}
              )
            `
          : await prisma.$executeRaw`
              DELETE FROM "ApiLogsBucket"
              WHERE "id" IN (
                SELECT "id"
                FROM "ApiLogsBucket"
                WHERE "bucketStart" < ${cutoffDate}
                LIMIT ${DELETE_BATCH_SIZE}
              )
            `;

    totalDeleted += affected;
    if (affected < DELETE_BATCH_SIZE) break;
    await pause(BATCH_PAUSE_MS);
  }

  return totalDeleted;
}

/**
 * Starts the retention cleanup worker.
 * Deletes raw check rows (`ApiRequest` and `HttpRequest`) older than `RAW_RETENTION_DAYS` (default 30)
 * in bounded batches while leaving `ApiDailyMetric` and `HttpDailyMetric` untouched.
 */
export function startCleanupWorker() {
  const retentionDays = Number.parseInt(
    process.env["RAW_RETENTION_DAYS"] || "30",
    10,
  );
  const cleanupIntervalMs = minutesToMs(
    process.env["CLEANUP_INTERVAL_MIN"],
    1440,
  );

  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 3650
  ) {
    throw new Error(
      `Invalid RAW_RETENTION_DAYS: ${process.env["RAW_RETENTION_DAYS"]}`,
    );
  }
  if (!Number.isInteger(cleanupIntervalMs) || cleanupIntervalMs < 60_000) {
    throw new Error(
      `Invalid CLEANUP_INTERVAL_MIN: ${process.env["CLEANUP_INTERVAL_MIN"]}`,
    );
  }

  let stopped = false;
  let inFlight: Promise<CleanupRunResult | null> | null = null;
  let lastRunAt: Date | null = null;
  let totalRuns = 0;
  let lastDeletedApiRequests = 0;
  let lastDeletedHttpRequests = 0;
  let lastDeletedApiLogsBuckets = 0;

  async function runCleanup(): Promise<CleanupRunResult | null> {
    if (stopped) return null;
    if (inFlight) return inFlight;

    inFlight = (async () => {
      const start = performance.now();
      const cutoffDate = new Date(Date.now() - retentionDays * ONE_DAY_MS);

      try {
        const [
          deletedApiRequests,
          deletedHttpRequests,
          deletedApiLogsBuckets,
        ] = await Promise.all([
          deleteOlderThanInBatches("ApiRequest", cutoffDate, () => stopped),
          deleteOlderThanInBatches("HttpRequest", cutoffDate, () => stopped),
          deleteOlderThanInBatches("ApiLogsBucket", cutoffDate, () => stopped),
        ]);

        const durationMs = Math.round(performance.now() - start);
        lastRunAt = new Date();
        totalRuns += 1;
        lastDeletedApiRequests = deletedApiRequests;
        lastDeletedHttpRequests = deletedHttpRequests;
        lastDeletedApiLogsBuckets = deletedApiLogsBuckets;

        log.info("Completed retention cleanup", {
          retentionDays,
          cutoffDate,
          deletedApiRequests,
          deletedHttpRequests,
          deletedApiLogsBuckets,
          durationMs,
        });

        return {
          cutoffDate,
          deletedApiRequests,
          deletedHttpRequests,
          deletedApiLogsBuckets,
          durationMs,
        };
      } catch (error) {
        log.error("Retention cleanup failed", {
          retentionDays,
          cutoffDate,
          error: error instanceof Error ? error.message : String(error),
        });
        return null;
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  }

  const initialTimer = setTimeout(() => {
    if (!stopped) void runCleanup();
  }, 15_000);

  const timer = setInterval(() => {
    if (!stopped) void runCleanup();
  }, cleanupIntervalMs);

  log.info("Cleanup worker started");

  return {
    runNow: runCleanup,
    stop: async () => {
      stopped = true;
      clearTimeout(initialTimer);
      clearInterval(timer);
      if (inFlight) await inFlight;
      log.info("Cleanup worker stopped", { totalRuns });
    },
    getStatus: () => ({
      running: !stopped,
      isCleaning: inFlight !== null,
      retentionDays,
      lastRunAt,
      totalRuns,
      lastDeletedApiRequests,
      lastDeletedHttpRequests,
      lastDeletedApiLogsBuckets,
    }),
  };
}
