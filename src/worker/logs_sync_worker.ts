import { randomUUID } from "node:crypto";
import { prisma } from "../../database/src/index.ts";
import { LOGS_CONFIG } from "../config/logs_config.ts";
import {
  createLogger,
  floorToInterval,
  normalizeEndpointPath,
} from "../utils/helpers.ts";

export { normalizeEndpointPath as normalizeLogsEndpointPath };
import { createIntervalScheduler } from "../utils/monitor.ts";

const log = createLogger("LOGS_SYNC");
const IST_OFFSET_MS = 330 * 60_000;
const ONE_HOUR_MS = 3_600_000;
const BACKFILL_STAGGER_MS = 75;
const MAX_BACKFILL_SLOTS_PER_CYCLE = 36;

export interface QuickLogEntry {
  url?: unknown;
  total?: unknown;
  success?: unknown;
  failed?: unknown;
}

export interface NormalizedQuickLogRow {
  endpoint: string;
  total: number;
  success: number;
  failed: number;
}

/** Formats a UTC Date as an IST (`+05:30`) `DD-MM-YYYY HH:mm:ss` string for `/logs/quick`. */
export function formatIstLogsTimestamp(date: Date): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const dd = String(ist.getUTCDate()).padStart(2, "0");
  const mm = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = String(ist.getUTCFullYear());
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const min = String(ist.getUTCMinutes()).padStart(2, "0");
  const ss = String(ist.getUTCSeconds()).padStart(2, "0");
  return `${dd}-${mm}-${yyyy} ${hh}:${min}:${ss}`;
}

function toNonNegativeInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.trunc(n);
}

/** Parses and deduplicates `responseData` rows from `/api/v1/admin/logs/quick`. */
export function normalizeQuickLogEntries(
  rawEntries: readonly QuickLogEntry[],
): NormalizedQuickLogRow[] {
  const byEndpoint = new Map<string, NormalizedQuickLogRow>();

  for (const item of rawEntries) {
    const endpoint = normalizeEndpointPath(item?.url);
    if (!endpoint) continue;

    const total = toNonNegativeInt(item.total);
    const success = toNonNegativeInt(item.success);
    const failed = toNonNegativeInt(item.failed);

    const existing = byEndpoint.get(endpoint);
    if (existing) {
      existing.total += total;
      existing.success += success;
      existing.failed += failed;
    } else {
      byEndpoint.set(endpoint, { endpoint, total, success, failed });
    }
  }

  return Array.from(byEndpoint.values());
}

function buildQuickLogsUrl(startDate: Date, endDate: Date): string {
  const startStr = formatIstLogsTimestamp(startDate);
  const endStr = formatIstLogsTimestamp(endDate);
  return (
    `${LOGS_CONFIG.baseUrl}${LOGS_CONFIG.path}` +
    `?start_date=${encodeURIComponent(startStr)}` +
    `&end_date=${encodeURIComponent(endStr)}`
  );
}

function buildQuickLogsHeaders(): Record<string, string> {
  const headerName = LOGS_CONFIG.apiKeyHeader;
  const headerValue =
    headerName.toLowerCase() === "authorization" &&
    !/^bearer\s+/i.test(LOGS_CONFIG.apiKey)
      ? `Bearer ${LOGS_CONFIG.apiKey}`
      : LOGS_CONFIG.apiKey;

  return {
    Accept: "application/json",
    service: "uptime",
    [headerName]: headerValue,
  };
}

async function fetchQuickLogsWindow(
  startDate: Date,
  endDateInclusive: Date,
  jobSignal?: AbortSignal,
): Promise<NormalizedQuickLogRow[]> {
  const timeoutSignal = AbortSignal.timeout(LOGS_CONFIG.timeoutMs);
  const signal = jobSignal
    ? AbortSignal.any([jobSignal, timeoutSignal])
    : timeoutSignal;

  const url = buildQuickLogsUrl(startDate, endDateInclusive);
  const response = await fetch(url, {
    method: "GET",
    headers: buildQuickLogsHeaders(),
    signal,
  });

  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error(`Quick logs API returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    responseStatus?: { status?: boolean; message?: string };
    responseData?: unknown;
  };

  if (payload?.responseStatus?.status === false) {
    throw new Error(
      payload.responseStatus.message || "Quick logs API returned status=false",
    );
  }

  if (!Array.isArray(payload?.responseData)) {
    throw new Error("Quick logs API responseData is not an array");
  }

  return normalizeQuickLogEntries(payload.responseData as QuickLogEntry[]);
}

async function persistLogsBucketAndRollupHour(
  bucketStart: Date,
  bucketEnd: Date,
  rows: readonly NormalizedQuickLogRow[],
): Promise<number> {
  if (rows.length === 0) return 0;

  const bucketStartSec = bucketStart.getTime() / 1000;
  const bucketEndSec = bucketEnd.getTime() / 1000;
  const hourStart = floorToInterval(ONE_HOUR_MS, bucketStart.getTime());
  const hourEnd = new Date(hourStart.getTime() + ONE_HOUR_MS);
  const hourStartSec = hourStart.getTime() / 1000;
  const hourEndSec = hourEnd.getTime() / 1000;

  const ids = rows.map(() => randomUUID());
  const endpoints = rows.map((r) => r.endpoint);
  const totals = rows.map((r) => r.total);
  const successes = rows.map((r) => r.success);
  const faileds = rows.map((r) => r.failed);

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      INSERT INTO "ApiLogsBucket" (
        "id", "endpoint", "bucketStart", "bucketEnd",
        "total", "success", "failed", "createdAt", "updatedAt"
      )
      SELECT
        u."id",
        u."endpoint",
        to_timestamp(${bucketStartSec}) AT TIME ZONE 'UTC',
        to_timestamp(${bucketEndSec}) AT TIME ZONE 'UTC',
        u."total",
        u."success",
        u."failed",
        NOW(),
        NOW()
      FROM unnest(
        ${ids}::text[],
        ${endpoints}::text[],
        ${totals}::int[],
        ${successes}::int[],
        ${faileds}::int[]
      ) AS u("id", "endpoint", "total", "success", "failed")
      ON CONFLICT ("endpoint", "bucketStart") DO UPDATE SET
        "bucketEnd" = EXCLUDED."bucketEnd",
        "total" = EXCLUDED."total",
        "success" = EXCLUDED."success",
        "failed" = EXCLUDED."failed",
        "updatedAt" = NOW()
    `;

    await tx.$executeRaw`
      INSERT INTO "ApiLogsHourlyMetric" (
        "id", "endpoint", "hourStart",
        "total", "success", "failed", "createdAt", "updatedAt"
      )
      SELECT
        gen_random_uuid()::text,
        "endpoint",
        to_timestamp(${hourStartSec}) AT TIME ZONE 'UTC',
        COALESCE(SUM("total"), 0)::int,
        COALESCE(SUM("success"), 0)::int,
        COALESCE(SUM("failed"), 0)::int,
        NOW(),
        NOW()
      FROM "ApiLogsBucket"
      WHERE "bucketStart" >= (to_timestamp(${hourStartSec}) AT TIME ZONE 'UTC')
        AND "bucketStart" < (to_timestamp(${hourEndSec}) AT TIME ZONE 'UTC')
      GROUP BY "endpoint"
      ON CONFLICT ("endpoint", "hourStart") DO UPDATE SET
        "total" = EXCLUDED."total",
        "success" = EXCLUDED."success",
        "failed" = EXCLUDED."failed",
        "updatedAt" = NOW()
    `;
  });

  return rows.length;
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validateLogsConfig(): boolean {
  if (!LOGS_CONFIG.enabled) {
    log.info("Quick logs sync disabled via LOGS_SYNC_ENABLED=false");
    return false;
  }
  if (!LOGS_CONFIG.baseUrl || !LOGS_CONFIG.apiKey) {
    log.warn("Quick logs sync skipped; LOGS_API_KEY or baseUrl is not configured");
    return false;
  }

  new URL(LOGS_CONFIG.baseUrl);

  if (
    !Number.isInteger(LOGS_CONFIG.intervalMs) ||
    LOGS_CONFIG.intervalMs < 10_000 ||
    !Number.isInteger(LOGS_CONFIG.bucketIntervalMs) ||
    LOGS_CONFIG.bucketIntervalMs < 60_000 ||
    !Number.isInteger(LOGS_CONFIG.timeoutMs) ||
    LOGS_CONFIG.timeoutMs < 1_000 ||
    !Number.isInteger(LOGS_CONFIG.jobTimeoutMs) ||
    LOGS_CONFIG.jobTimeoutMs < 5_000
  ) {
    throw new Error("Invalid LOGS_CONFIG timing settings");
  }

  return true;
}

/**
 * Starts the 2-minute quick-logs sync scheduler.
 * Upserts the active 5-minute `ApiLogsBucket` slot, locks completed slots on rollover,
 * rolls up `ApiLogsHourlyMetric`, and catches up missed recent slots on startup.
 */
export function startLogsSyncWorker() {
  if (!validateLogsConfig()) {
    return {
      stop: async () => {},
      getStatus: () => ({
        running: false,
        isChecking: false,
        totalJobs: 0,
        skippedJobs: 0,
        lastJobAt: null,
        lastDurationMs: null,
        pendingBackfillSlots: 0,
      }),
    };
  }

  const bucketMs = LOGS_CONFIG.bucketIntervalMs;
  let lastActiveSlotMs: number | null = null;
  let pendingBackfillSlots: number[] = [];
  let backfillInitialized = false;

  async function initStartupBackfillQueue(currentSlotMs: number): Promise<void> {
    if (backfillInitialized) return;
    backfillInitialized = true;

    if (LOGS_CONFIG.backfillMaxHours <= 0) return;

    const maxLookbackStartMs = floorToInterval(
      bucketMs,
      currentSlotMs - LOGS_CONFIG.backfillMaxHours * ONE_HOUR_MS,
    ).getTime();

    const latest = await prisma.apiLogsBucket.aggregate({
      _max: { bucketStart: true },
    });
    const latestMs = latest._max.bucketStart?.getTime();
    const startFromMs =
      typeof latestMs === "number" && latestMs >= maxLookbackStartMs
        ? latestMs
        : maxLookbackStartMs;

    // Order newest-to-oldest so 1h and 6h windows fill first across cycles.
    const slots: number[] = [];
    for (let ms = currentSlotMs - bucketMs; ms >= startFromMs; ms -= bucketMs) {
      slots.push(ms);
    }
    pendingBackfillSlots = slots;

    if (slots.length > 0) {
      log.info("Queued startup quick-logs backfill", {
        slots: slots.length,
        oldestSlot: new Date(slots[slots.length - 1]!),
      });
    }
  }

  async function syncSlot(
    slotStartMs: number,
    endInclusiveMs: number,
    signal?: AbortSignal,
  ): Promise<number> {
    const slotStart = new Date(slotStartMs);
    const slotEnd = new Date(slotStartMs + bucketMs);
    const endInclusive = new Date(
      Math.max(slotStartMs, Math.min(endInclusiveMs, slotEnd.getTime() - 1_000)),
    );
    const rows = await fetchQuickLogsWindow(slotStart, endInclusive, signal);
    return persistLogsBucketAndRollupHour(slotStart, slotEnd, rows);
  }

  log.info("Quick logs sync worker started", {
    intervalMs: LOGS_CONFIG.intervalMs,
    bucketMs,
    path: LOGS_CONFIG.path,
  });

  const scheduler = createIntervalScheduler({
    scope: "LOGS_SYNC",
    intervalMs: LOGS_CONFIG.intervalMs,
    jobTimeoutMs: LOGS_CONFIG.jobTimeoutMs,
    onJob: async (_scheduledAt, signal) => {
      const nowMs = Date.now();
      const currentSlotMs = floorToInterval(bucketMs, nowMs).getTime();

      await initStartupBackfillQueue(currentSlotMs);

      let syncedSlots = 0;
      let upsertedRows = 0;

      // 1. Finalize rolled-over slots since the last live tick.
      if (lastActiveSlotMs !== null && lastActiveSlotMs < currentSlotMs) {
        for (
          let slotMs = lastActiveSlotMs;
          slotMs < currentSlotMs && !signal.aborted;
          slotMs += bucketMs
        ) {
          upsertedRows += await syncSlot(
            slotMs,
            slotMs + bucketMs - 1_000,
            signal,
          );
          syncedSlots += 1;
        }
      }

      // 2. Always sync the active 5-minute slot so live metrics stay within 2 minutes.
      if (!signal.aborted) {
        upsertedRows += await syncSlot(currentSlotMs, nowMs, signal);
        syncedSlots += 1;
        lastActiveSlotMs = currentSlotMs;
      }

      // 3. Drain bounded startup backfill slots (newest-first) without starving live ticks.
      let backfilled = 0;
      while (
        pendingBackfillSlots.length > 0 &&
        backfilled < MAX_BACKFILL_SLOTS_PER_CYCLE &&
        !signal.aborted
      ) {
        const slotMs = pendingBackfillSlots.shift()!;
        try {
          upsertedRows += await syncSlot(
            slotMs,
            slotMs + bucketMs - 1_000,
            signal,
          );
          backfilled += 1;
          syncedSlots += 1;
        } catch (err) {
          pendingBackfillSlots.unshift(slotMs);
          log.warn("Quick logs backfill paused due to error", {
            slotStart: new Date(slotMs),
            remaining: pendingBackfillSlots.length,
            error: err instanceof Error ? err.message : String(err),
          });
          break;
        }
        if (pendingBackfillSlots.length > 0 && !signal.aborted) {
          await pause(BACKFILL_STAGGER_MS);
        }
      }

      log.info("Completed quick-logs sync cycle", {
        currentSlot: new Date(currentSlotMs),
        syncedSlots,
        upsertedRows,
        pendingBackfillSlots: pendingBackfillSlots.length,
      });
    },
  });

  return {
    ...scheduler,
    getStatus: () => ({
      ...scheduler.getStatus(),
      pendingBackfillSlots: pendingBackfillSlots.length,
    }),
  };
}
