import { prisma } from "../../database/src/index.ts";
import { HTTP_CONFIG } from "../config/http_config.ts";
import type {
  HttpPanelConfig,
  HttpResponseResult,
} from "../types/http_types.ts";
import { runConcurrentPool } from "../utils/concurrency.ts";
import { chunkArray, createLogger, floorToInterval } from "../utils/helpers.ts";
import { fetchActiveMaintenanceKeys } from "../utils/maintenance.ts";
import {
  classifyHttpStatus,
  classifyMonitorError,
  createIntervalScheduler,
} from "../utils/monitor.ts";

const log = createLogger("HTTP_WORKER");
const DB_INSERT_CHUNK_SIZE = 100;

function validateConfig(): void {
  if (
    !Number.isInteger(HTTP_CONFIG.intervalMs) ||
    HTTP_CONFIG.intervalMs < 1_000 ||
    !Number.isInteger(HTTP_CONFIG.timeoutMs) ||
    HTTP_CONFIG.timeoutMs < 500 ||
    !Number.isInteger(HTTP_CONFIG.jobTimeoutMs) ||
    HTTP_CONFIG.jobTimeoutMs < 1_000 ||
    !Number.isInteger(HTTP_CONFIG.maxConcurrency) ||
    HTTP_CONFIG.maxConcurrency < 1 ||
    !Number.isInteger(HTTP_CONFIG.aggregationIntervalMs) ||
    HTTP_CONFIG.aggregationIntervalMs < 10_000
  ) {
    throw new Error("Invalid HTTP_CONFIG timing or concurrency settings");
  }
}

async function probePanel(
  panel: HttpPanelConfig,
  scheduledAt: Date,
  jobSignal?: AbortSignal,
): Promise<HttpResponseResult> {
  const checkedAt = new Date();
  const effectiveTimeoutMs = panel.timeoutMs ?? HTTP_CONFIG.timeoutMs;
  const timeoutSignal = AbortSignal.timeout(effectiveTimeoutMs);
  const combinedSignal = jobSignal
    ? AbortSignal.any([jobSignal, timeoutSignal])
    : timeoutSignal;

  const start = performance.now();

  try {
    const response = await fetch(panel.url, {
      method: "GET",
      redirect: "follow",
      signal: combinedSignal,
      headers: {
        Accept:
          "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
      },
    });

    const statusCode = response.status;
    await response.body?.cancel().catch(() => {});

    const responseTimeMs = Math.max(0, Math.round(performance.now() - start));
    const classification = classifyHttpStatus(
      statusCode,
      responseTimeMs,
      panel.degradedThresholdMs,
    );

    return {
      url: panel.url,
      statusCode,
      responseTimeMs,
      isSuccess: classification.isSuccess,
      status: classification.status,
      errorMessage: classification.errorMessage,
      scheduledAt,
      checkedAt,
      completedAt: new Date(),
    };
  } catch (error) {
    const responseTimeMs = Math.max(0, Math.round(performance.now() - start));
    const classified = classifyMonitorError(error, effectiveTimeoutMs);

    return {
      url: panel.url,
      statusCode: null,
      responseTimeMs,
      isSuccess: false,
      status: classified.status,
      errorMessage: classified.errorMessage,
      scheduledAt,
      checkedAt,
      completedAt: new Date(),
    };
  }
}

/** Loads active panels from PostgreSQL (`HttpPanel`). */
async function loadActivePanels(): Promise<HttpPanelConfig[]> {
  const dbRows = await prisma.httpPanel.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
  });

  return dbRows.map((row) => {
    new URL(row.url);
    return {
      key: row.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_"),
      name: row.name,
      url: row.url,
      description: row.description ?? undefined,
      degradedThresholdMs: row.degradedThresholdMs,
      timeoutMs: row.timeoutMs ?? undefined,
      isActive: row.isActive,
    };
  });
}

/** Runs one concurrent probe job across all active portals and persists to PostgreSQL (UTC). */
export async function runHttpCheckJob(
  scheduledAt: Date = floorToInterval(HTTP_CONFIG.intervalMs),
  jobSignal?: AbortSignal,
): Promise<HttpResponseResult[]> {
  const [allPanels, maintenanceUrls] = await Promise.all([
    loadActivePanels(),
    fetchActiveMaintenanceKeys("http", new Date()),
  ]);

  if (allPanels.length === 0) {
    log.warn("No active HttpPanels rows found in DB; skipping job", {
      scheduledAt,
    });
    return [];
  }

  const panels = allPanels.filter((panel) => !maintenanceUrls.has(panel.url));
  const skippedMaintenanceCount = allPanels.length - panels.length;
  if (skippedMaintenanceCount > 0) {
    log.info("Skipped HTTP panels in active maintenance", {
      scheduledAt,
      skipped: skippedMaintenanceCount,
    });
  }
  if (panels.length === 0) {
    return [];
  }

  const jobStart = performance.now();

  const results = await runConcurrentPool(
    panels,
    HTTP_CONFIG.maxConcurrency,
    async (panel) => {
      const result = await probePanel(panel, scheduledAt, jobSignal);
      if (result.status !== "OPERATIONAL") {
        log.error("Portal check failed", {
          portal: panel.key,
          url: result.url,
          status: result.status,
          code: result.statusCode ?? "N/A",
          latencyMs: result.responseTimeMs,
          ...(result.errorMessage ? { error: result.errorMessage } : {}),
        });
      }
      return result;
    },
    { signal: jobSignal },
  );

  let inserted = 0;
  for (const chunk of chunkArray(results, DB_INSERT_CHUNK_SIZE)) {
    const { count } = await prisma.httpRequest.createMany({
      data: chunk,
      skipDuplicates: true,
    });
    inserted += count;
  }

  const okCount = results.filter((r) => r.status === "OPERATIONAL").length;
  const failedCount = results.length - okCount;

  log.info("Completed HTTP check job", {
    scheduledAt,
    total: results.length,
    ok: okCount,
    failed: failedCount,
    inserted,
    durationMs: Math.round(performance.now() - jobStart),
  });

  return results;
}

/** Starts the interval-aligned concurrent HTTP monitoring worker. */
export function startHttpWorker(onFirstJob?: () => Promise<void>) {
  validateConfig();

  log.info("HTTP worker started");

  return createIntervalScheduler({
    scope: "HTTP_WORKER",
    intervalMs: HTTP_CONFIG.intervalMs,
    jobTimeoutMs: HTTP_CONFIG.jobTimeoutMs,
    onJob: async (scheduledAt, signal) => {
      await runHttpCheckJob(scheduledAt, signal);
    },
    onFirstJob,
  });
}
