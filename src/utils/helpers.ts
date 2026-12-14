import type { MonitorUptimeStatus } from "../types/common_types.ts";
import type { MaintenanceInterval } from "./maintenance.ts";

const IST_OFFSET_MS = 330 * 60_000;
const ONE_MINUTE_MS = 60_000;
const ONE_DAY_MS = 86_400_000;

export type DayDisplayStatus = MonitorUptimeStatus | "UNKNOWN";

export interface MetricSliceRow {
  url?: string;
  endpoint?: string;
  date: Date;
  status?: MonitorUptimeStatus;
  totalChecks: number;
  operationalCount: number;
  downCount: number;
  successCount: number;
  uptimePercentage: number;
  avgResponseTimeMs?: number;
}

export interface DayBar {
  date: string;
  status: DayDisplayStatus;
  uptime: number | null;
}

export interface UptimeWindowSection {
  uptime: number;
  days: DayBar[];
}

export type UptimeDurationKey =
  | "1h"
  | "6h"
  | "7h"
  | "12h"
  | "1d"
  | "3d"
  | "7d"
  | "1m"
  | "3m"
  | "6m";

export type UptimeDurationSource = "raw" | "daily";

export type UptimeBarLayout = "horizontal" | "vertical";

export interface UptimeDurationConfig {
  key: UptimeDurationKey;
  label: string;
  source: UptimeDurationSource;
  barLayout: UptimeBarLayout;
  durationMs: number;
  daysCount: number;
  fixedBarCount?: number;
  rangeLabel: string;
  endLabel: string;
}

export interface UptimeBucketBar {
  startAt: string;
  endAt: string;
  total: number;
  success: number;
  failed: number;
  avgMs: number;
  uptime: number | null;
  status: DayDisplayStatus;
  errorMessage: string | null;
  maintenanceTitle?: string | null;
}

export interface UptimeBucketSection {
  uptime: number;
  barCount: number;
  bucketMs: number;
  windowStart: string;
  windowEnd: string;
  bars: UptimeBucketBar[];
}

export interface RawCheckRow {
  checkedAt: Date;
  isSuccess: boolean;
  status: MonitorUptimeStatus;
  responseTimeMs: number;
  errorMessage?: string | null;
}

export interface RawBucketOptions {
  durationMs: number;
  intervalMs: number;
  maxBars: number;
  fixedBarCount?: number;
  windowEnd?: Date;
  maintenanceDates?: ReadonlySet<string>;
  maintenanceIntervals?: readonly MaintenanceInterval[];
}

export interface RawBucketAggregateRow {
  bucketIdx: number;
  total: number;
  success: number;
  downCount: number;
  avgMs: number;
  errorMessage: string | null;
}

export interface LogsBucketAggregateRow {
  bucketIdx: number;
  total: number;
  success: number;
  failed: number;
}

export interface DailyBucketOptions {
  daysCount: number;
  maxBars: number;
  maintenanceIntervals?: readonly MaintenanceInterval[];
}

export interface HourlyBucketOptions {
  daysCount: number;
  maxBars: number;
  intervalMs?: number;
  windowEnd?: Date;
  maintenanceIntervals?: readonly MaintenanceInterval[];
}

const ONE_HOUR_MS = 3_600_000;
export const DEFAULT_DURATION_KEY: UptimeDurationKey = "1d";

export const DURATION_CONFIGS: Record<UptimeDurationKey, UptimeDurationConfig> = {
  "1h": {
    key: "1h",
    label: "1 hr",
    source: "raw",
    barLayout: "horizontal",
    durationMs: ONE_HOUR_MS,
    daysCount: 1,
    fixedBarCount: 12,
    rangeLabel: "1 hour ago",
    endLabel: "Now",
  },
  "6h": {
    key: "6h",
    label: "6 hr",
    source: "raw",
    barLayout: "vertical",
    durationMs: 6 * ONE_HOUR_MS,
    daysCount: 1,
    rangeLabel: "6 hours ago",
    endLabel: "Now",
  },
  "7h": {
    key: "7h",
    label: "7 hr",
    source: "raw",
    barLayout: "vertical",
    durationMs: 7 * ONE_HOUR_MS,
    daysCount: 1,
    rangeLabel: "7 hours ago",
    endLabel: "Now",
  },
  "12h": {
    key: "12h",
    label: "12 hr",
    source: "raw",
    barLayout: "vertical",
    durationMs: 12 * ONE_HOUR_MS,
    daysCount: 1,
    rangeLabel: "12 hours ago",
    endLabel: "Now",
  },
  "1d": {
    key: "1d",
    label: "1 day",
    source: "raw",
    barLayout: "vertical",
    durationMs: ONE_DAY_MS,
    daysCount: 1,
    rangeLabel: "24 hours ago",
    endLabel: "Now",
  },
  "3d": {
    key: "3d",
    label: "3 day",
    source: "raw",
    barLayout: "vertical",
    durationMs: 3 * ONE_DAY_MS,
    daysCount: 3,
    rangeLabel: "3 days ago",
    endLabel: "Now",
  },
  "7d": {
    key: "7d",
    label: "7 day",
    source: "raw",
    barLayout: "vertical",
    durationMs: 7 * ONE_DAY_MS,
    daysCount: 7,
    rangeLabel: "7 days ago",
    endLabel: "Today",
  },
  "1m": {
    key: "1m",
    label: "1 month",
    source: "daily",
    barLayout: "vertical",
    durationMs: 30 * ONE_DAY_MS,
    daysCount: 30,
    rangeLabel: "30 days ago",
    endLabel: "Now",
  },
  "3m": {
    key: "3m",
    label: "3 month",
    source: "daily",
    barLayout: "vertical",
    durationMs: 90 * ONE_DAY_MS,
    daysCount: 90,
    rangeLabel: "90 days ago",
    endLabel: "Now",
  },
  "6m": {
    key: "6m",
    label: "6 month",
    source: "daily",
    barLayout: "vertical",
    durationMs: 180 * ONE_DAY_MS,
    daysCount: 180,
    rangeLabel: "180 days ago",
    endLabel: "Now",
  },
};

/** Resolves a query duration key to its configuration, defaulting to `1d`. */
export function resolveDurationConfig(raw: unknown): UptimeDurationConfig {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase() as UptimeDurationKey;
    if (Object.prototype.hasOwnProperty.call(DURATION_CONFIGS, normalized)) {
      return DURATION_CONFIGS[normalized];
    }
  }
  return DURATION_CONFIGS[DEFAULT_DURATION_KEY];
}

/** Formats a Date in India Standard Time (Asia/Kolkata) as an ISO-8601 string (+05:30) for logs. */
export function toIstIso(date: Date = new Date()): string {
  return new Date(date.getTime() + IST_OFFSET_MS)
    .toISOString()
    .replace("Z", "+05:30");
}

/** Returns the Indian calendar date string (YYYY-MM-DD) for a Date. */
export function toIstDateKey(date: Date = new Date()): string {
  return toIstIso(date).slice(0, 10);
}

/** Floors a timestamp to the start of its IST-aligned interval bucket and returns a UTC Date for DB storage. */
export function floorToInterval(
  intervalMs: number,
  timestampMs: number = Date.now(),
): Date {
  const istMs = timestampMs + IST_OFFSET_MS;
  const flooredIstMs = Math.floor(istMs / intervalMs) * intervalMs;
  return new Date(flooredIstMs - IST_OFFSET_MS);
}

/** Parses a minute-based env value (supports decimals like 2.5) and converts it to integer milliseconds. */
export function minutesToMs(
  rawMinutes: string | undefined,
  fallbackMinutes: number,
): number {
  const trimmed = rawMinutes?.trim();
  const minutes = trimmed ? Number(trimmed) : fallbackMinutes;
  return Number.isFinite(minutes)
    ? Math.round(minutes * ONE_MINUTE_MS)
    : Number.NaN;
}

/** Returns milliseconds remaining until the next IST-aligned interval boundary. */
export function msUntilNextInterval(
  intervalMs: number = ONE_MINUTE_MS,
  timestampMs: number = Date.now(),
): number {
  const istMs = timestampMs + IST_OFFSET_MS;
  const delay = intervalMs - (istMs % intervalMs);
  return delay < 50 ? delay + intervalMs : delay;
}

/** Returns UTC midnight (00:00:00.000Z) for a given date. */
export function startOfUtcDay(date: Date = new Date()): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/** Returns a new UTC-midnight Date shifted by N days. */
export function addUtcDays(date: Date, days: number): Date {
  return new Date(startOfUtcDay(date).getTime() + days * ONE_DAY_MS);
}

/** Returns the UTC Date representing IST midnight (00:00:00.000 +05:30) for the given instant. */
export function startOfIstDayInUtc(date: Date = new Date()): Date {
  const istShifted = new Date(date.getTime() + IST_OFFSET_MS);
  const istMidnightUtcMs = Date.UTC(
    istShifted.getUTCFullYear(),
    istShifted.getUTCMonth(),
    istShifted.getUTCDate(),
  );
  return new Date(istMidnightUtcMs - IST_OFFSET_MS);
}

/** Returns the UTC Date for IST midnight shifted by N Indian calendar days. */
export function addIstDaysInUtc(date: Date, days: number): Date {
  return new Date(startOfIstDayInUtc(date).getTime() + days * ONE_DAY_MS);
}

/** Returns UTC `@db.Date` bounds and ordered YYYY-MM-DD keys for the last `daysCount` IST calendar days. */
export function getIstDateKeys(daysCount: number): {
  fromDate: Date;
  toDate: Date;
  dateKeys: string[];
} {
  const todayKey = toIstDateKey();
  const toDate = new Date(`${todayKey}T00:00:00.000Z`);
  const fromDate = addUtcDays(toDate, -(daysCount - 1));

  const dateKeys: string[] = [];
  for (let i = 0; i < daysCount; i += 1) {
    dateKeys.push(addUtcDays(fromDate, i).toISOString().slice(0, 10));
  }

  return { fromDate, toDate, dateKeys };
}

/** Extracts the hostname (plus port if present) from a URL string. */
export function extractHost(rawUrl: string): string {
  try {
    return new URL(rawUrl).host;
  } catch {
    return rawUrl;
  }
}

/** Normalizes a URL or relative path into a canonical route path without query/hash or trailing slash. */
export function normalizeEndpointPath(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let pathOnly: string;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathOnly = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  } else {
    pathOnly = trimmed.split("?")[0]?.split("#")[0] ?? "";
  }

  if (!pathOnly) return null;
  const withLeadingSlash = pathOnly.startsWith("/") ? pathOnly : `/${pathOnly}`;
  if (withLeadingSlash.length > 1 && withLeadingSlash.endsWith("/")) {
    return withLeadingSlash.slice(0, -1);
  }
  return withLeadingSlash;
}

/** Normalizes logs counts so validation rejections (`total - success - failed`) count as failed. */
export function normalizeLogsEffectiveCounts(
  total: number,
  success: number,
  failed: number,
): { total: number; success: number; failed: number } {
  const safeSuccess = Math.max(0, Math.trunc(success || 0));
  const safeRawFailed = Math.max(0, Math.trunc(failed || 0));
  const safeTotal = Math.max(
    Math.trunc(total || 0),
    safeSuccess + safeRawFailed,
  );
  const effectiveFailed = Math.max(
    safeRawFailed,
    Math.max(0, safeTotal - safeSuccess),
  );
  return {
    total: safeTotal,
    success: safeSuccess,
    failed: effectiveFailed,
  };
}

/** Resolves the stored HttpMonitorStatus for a non-empty aggregated metric row. */
export function resolveDailyMetricStatus(
  metric: Omit<MetricSliceRow, "date">,
): MonitorUptimeStatus {
  if (metric.successCount > 0) return "OPERATIONAL";
  if (metric.totalChecks > 0) return "DOWN";
  return "OPERATIONAL";
}

/** Picks the representative status color for a single daily metric row. */
export function resolveDayStatus(
  metric: MetricSliceRow | undefined,
): DayDisplayStatus {
  if (!metric) return "UNKNOWN";
  if (metric.status === "MAINTENANCE") return "MAINTENANCE";
  if (metric.totalChecks === 0) return "UNKNOWN";
  return metric.status ?? resolveDailyMetricStatus(metric);
}

/** Builds a responsive uptime window section (`uptime` percentage + ordered daily bars). */
export function buildWindowSection(
  dateKeys: readonly string[],
  metricByDate: ReadonlyMap<string, MetricSliceRow>,
): UptimeWindowSection {
  let totalChecks = 0;
  let totalSuccess = 0;

  const days: DayBar[] = dateKeys.map((dateKey) => {
    const metric = metricByDate.get(dateKey);
    if (!metric) {
      return { date: dateKey, status: "UNKNOWN", uptime: null };
    }
    if (metric.status === "MAINTENANCE") {
      return { date: dateKey, status: "MAINTENANCE", uptime: null };
    }
    if (metric.totalChecks === 0) {
      return { date: dateKey, status: "UNKNOWN", uptime: null };
    }

    totalChecks += metric.totalChecks;
    totalSuccess += metric.successCount;

    return {
      date: dateKey,
      status: resolveDayStatus(metric),
      uptime: Number(metric.uptimePercentage.toFixed(2)),
    };
  });

  const uptime =
    totalChecks > 0
      ? Number(((totalSuccess / totalChecks) * 100).toFixed(2))
      : 0;

  return { uptime, days };
}

function findOverlappingMaintenance(
  intervals: readonly MaintenanceInterval[] | undefined,
  startMs: number,
  endMs: number,
): { title: string | null } | null {
  if (!intervals || intervals.length === 0) return null;
  const titles: string[] = [];
  let matched = false;

  for (const interval of intervals) {
    if (interval.startMs >= endMs) break;
    if (interval.endMs > startMs) {
      matched = true;
      if (interval.title && !titles.includes(interval.title)) {
        titles.push(interval.title);
      }
    }
  }

  if (!matched) return null;
  return { title: titles.length > 0 ? titles.join(" • ") : null };
}

function resolveBucketStatus(params: {
  total: number;
  success: number;
  failed: number;
  isMaintenance: boolean;
}): DayDisplayStatus {
  if (params.isMaintenance) {
    return "MAINTENANCE";
  }
  if (params.total === 0) {
    return "UNKNOWN";
  }
  if (params.success === 0 && params.failed === params.total) {
    return "DOWN";
  }
  if (params.success > 0) {
    return "OPERATIONAL";
  }
  return "DOWN";
}

/**
 * Computes aligned [windowStart, windowEnd) and effective bar count for raw check bucketing.
 * When total interval slots are fewer than `maxBars` (e.g. 12 slots for 1h at 5m), bar count
 * caps at `totalSlots` so every bar maps to at least one real probe interval.
 */
export function computeRawBucketWindow(options: RawBucketOptions): {
  windowStart: Date;
  windowEnd: Date;
  barCount: number;
  bucketMs: number;
} {
  const intervalMs = Math.max(1_000, options.intervalMs);
  const durationMs = Math.max(intervalMs, options.durationMs);
  const windowEnd =
    options.windowEnd ??
    new Date(floorToInterval(intervalMs).getTime() + intervalMs);
  const windowStart = new Date(windowEnd.getTime() - durationMs);
  const totalSlots = Math.max(1, Math.floor(durationMs / intervalMs));
  const barCount =
    typeof options.fixedBarCount === "number" && options.fixedBarCount > 0
      ? Math.max(1, Math.trunc(options.fixedBarCount))
      : Math.max(1, Math.min(options.maxBars, totalSlots));
  const bucketMs = durationMs / barCount;

  return { windowStart, windowEnd, barCount, bucketMs };
}

interface RawBucketAccumulator {
  total: number;
  success: number;
  failed: number;
  latencySum: number;
  latencyCount: number;
  latestErrorAtMs: number;
  errorMessage: string | null;
}

function createEmptyRawAccumulator(): RawBucketAccumulator {
  return {
    total: 0,
    success: 0,
    failed: 0,
    latencySum: 0,
    latencyCount: 0,
    latestErrorAtMs: -1,
    errorMessage: null,
  };
}

function finalizeRawBucketSection(
  accumulators: readonly RawBucketAccumulator[],
  windowStart: Date,
  windowEnd: Date,
  barCount: number,
  bucketMs: number,
  maintenanceDates?: ReadonlySet<string>,
  maintenanceIntervals?: readonly MaintenanceInterval[],
): UptimeBucketSection {
  const windowStartMs = windowStart.getTime();
  const windowEndMs = windowEnd.getTime();
  let totalChecks = 0;
  let totalSuccess = 0;

  const bars: UptimeBucketBar[] = accumulators.map((bucket, idx) => {
    const startMs = Math.round(windowStartMs + idx * bucketMs);
    const endMs =
      idx === barCount - 1
        ? windowEndMs
        : Math.round(windowStartMs + (idx + 1) * bucketMs);
    const startDate = new Date(startMs);
    const endSampleDate = new Date(Math.max(startMs, endMs - 1));
    const overlap = findOverlappingMaintenance(
      maintenanceIntervals,
      startMs,
      endMs,
    );
    const isLegacyMaintenance = Boolean(
      maintenanceDates &&
        (maintenanceDates.has(toIstDateKey(startDate)) ||
          maintenanceDates.has(toIstDateKey(endSampleDate))),
    );
    const isMaintenance =
      Boolean(overlap) || (bucket.total === 0 && isLegacyMaintenance);

    if (!isMaintenance) {
      totalChecks += bucket.total;
      totalSuccess += bucket.success;
    }

    const status = resolveBucketStatus({
      total: bucket.total,
      success: bucket.success,
      failed: bucket.failed,
      isMaintenance,
    });

    return {
      startAt: startDate.toISOString(),
      endAt: new Date(endMs).toISOString(),
      total: bucket.total,
      success: bucket.success,
      failed: bucket.failed,
      avgMs:
        bucket.latencyCount > 0
          ? Math.round(bucket.latencySum / bucket.latencyCount)
          : 0,
      uptime:
        isMaintenance
          ? null
          : bucket.total > 0
            ? Number(((bucket.success / bucket.total) * 100).toFixed(2))
            : null,
      status,
      errorMessage: isMaintenance ? null : bucket.errorMessage,
      maintenanceTitle: overlap?.title ?? null,
    };
  });

  const uptime =
    totalChecks > 0
      ? Number(((totalSuccess / totalChecks) * 100).toFixed(2))
      : 0;

  return {
    uptime,
    barCount,
    bucketMs: Math.round(bucketMs),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    bars,
  };
}

/**
 * Buckets raw probe rows (`ApiRequest` or `HttpRequest`) across `[windowStart, windowEnd)`
 * into `barCount` equal-width bars with success/failed counts, latency, and latest error.
 */
export function buildRawBucketSection(
  rows: readonly RawCheckRow[],
  options: RawBucketOptions,
): UptimeBucketSection {
  const { windowStart, windowEnd, barCount, bucketMs } =
    computeRawBucketWindow(options);
  const windowStartMs = windowStart.getTime();
  const windowEndMs = windowEnd.getTime();

  const accumulators = Array.from({ length: barCount }, createEmptyRawAccumulator);

  for (const row of rows) {
    const ts = row.checkedAt.getTime();
    if (ts < windowStartMs || ts >= windowEndMs) continue;

    const rawIdx = Math.floor((ts - windowStartMs) / bucketMs);
    const idx = Math.min(barCount - 1, Math.max(0, rawIdx));
    const bucket = accumulators[idx]!;

    bucket.total += 1;

    if (row.isSuccess) {
      bucket.success += 1;
    } else {
      bucket.failed += 1;
    }

    if (Number.isFinite(row.responseTimeMs) && row.responseTimeMs >= 0) {
      bucket.latencySum += row.responseTimeMs;
      bucket.latencyCount += 1;
    }

    if (row.errorMessage && ts >= bucket.latestErrorAtMs) {
      bucket.latestErrorAtMs = ts;
      bucket.errorMessage = row.errorMessage;
    }
  }

  return finalizeRawBucketSection(
    accumulators,
    windowStart,
    windowEnd,
    barCount,
    bucketMs,
    options.maintenanceDates,
    options.maintenanceIntervals,
  );
}

/**
 * Materializes an `UptimeBucketSection` from pre-grouped PostgreSQL probe aggregate rows,
 * optionally merged with quick-logs traffic bucket rows.
 */
export function buildRawBucketSectionFromAggregates(
  aggregates: readonly RawBucketAggregateRow[],
  options: RawBucketOptions,
  logsAggregates?: readonly LogsBucketAggregateRow[],
): UptimeBucketSection {
  const { windowStart, windowEnd, barCount, bucketMs } =
    computeRawBucketWindow(options);
  const accumulators = Array.from({ length: barCount }, createEmptyRawAccumulator);

  for (const agg of aggregates) {
    if (agg.bucketIdx < 0 || agg.bucketIdx >= barCount) continue;
    const bucket = accumulators[agg.bucketIdx]!;

    bucket.total += agg.total;
    bucket.success += agg.success;
    bucket.failed += Math.max(0, agg.total - agg.success);

    if (agg.total > 0 && Number.isFinite(agg.avgMs) && agg.avgMs >= 0) {
      bucket.latencySum += agg.avgMs * agg.total;
      bucket.latencyCount += agg.total;
    }

    if (agg.errorMessage) {
      bucket.errorMessage = agg.errorMessage;
    }
  }

  if (logsAggregates) {
    for (const logAgg of logsAggregates) {
      if (logAgg.bucketIdx < 0 || logAgg.bucketIdx >= barCount) continue;
      const bucket = accumulators[logAgg.bucketIdx]!;
      const counts = normalizeLogsEffectiveCounts(
        logAgg.total,
        logAgg.success,
        logAgg.failed,
      );

      bucket.total += counts.total;
      bucket.success += counts.success;
      bucket.failed += counts.failed;
    }
  }

  return finalizeRawBucketSection(
    accumulators,
    windowStart,
    windowEnd,
    barCount,
    bucketMs,
    options.maintenanceDates,
    options.maintenanceIntervals,
  );
}

/**
 * Computes aligned [windowStart, windowEnd) and bar count for hourly rollup queries (1m/3m/6m).
 */
export function computeHourlyBucketWindow(options: HourlyBucketOptions): {
  windowStart: Date;
  windowEnd: Date;
  barCount: number;
  bucketMs: number;
  istFromDate: Date;
  istToDate: Date;
} {
  const alignMs = Math.max(ONE_MINUTE_MS, options.intervalMs ?? ONE_MINUTE_MS);
  const windowEnd =
    options.windowEnd ??
    new Date(floorToInterval(alignMs).getTime() + alignMs);
  const durationMs = Math.max(ONE_HOUR_MS, options.daysCount * ONE_DAY_MS);
  const windowStart = new Date(windowEnd.getTime() - durationMs);
  const totalHours = Math.max(1, options.daysCount * 24);
  const barCount = Math.max(1, Math.min(options.maxBars, totalHours));
  const bucketMs = durationMs / barCount;
  const istFromDate = new Date(`${toIstDateKey(windowStart)}T00:00:00.000Z`);
  const istToDate = new Date(
    `${toIstDateKey(new Date(Math.max(windowStart.getTime(), windowEnd.getTime() - 1)))}T00:00:00.000Z`,
  );

  return { windowStart, windowEnd, barCount, bucketMs, istFromDate, istToDate };
}

function collectSpannedIstDateKeys(startMs: number, endInclusiveMs: number): string[] {
  const keys: string[] = [];
  const firstKey = toIstDateKey(new Date(startMs));
  const lastKey = toIstDateKey(new Date(endInclusiveMs));
  let cursor = new Date(`${firstKey}T00:00:00.000Z`);
  const endCursorMs = Date.parse(`${lastKey}T00:00:00.000Z`);

  while (cursor.getTime() <= endCursorMs) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor = addUtcDays(cursor, 1);
  }
  return keys;
}

/**
 * Materializes a 72-bar `UptimeBucketSection` (10h/30h/60h bars for 1m/3m/6m) from
 * real-time raw probe aggregates (`ApiRequest` / `HttpRequest`) + `ApiLogsHourlyMetric`,
 * falling back to `DailyMetric` only for older bars without raw/hourly data.
 */
export function buildHourlyLogsBucketSection(
  logsAggregates: readonly LogsBucketAggregateRow[],
  metricByDate: ReadonlyMap<string, MetricSliceRow>,
  options: HourlyBucketOptions,
  rawAggregates: readonly RawBucketAggregateRow[] = [],
): UptimeBucketSection {
  const { windowStart, windowEnd, barCount, bucketMs } =
    computeHourlyBucketWindow(options);
  const windowStartMs = windowStart.getTime();
  const windowEndMs = windowEnd.getTime();

  const accumulators = Array.from({ length: barCount }, createEmptyRawAccumulator);

  for (const agg of rawAggregates) {
    if (agg.bucketIdx < 0 || agg.bucketIdx >= barCount) continue;
    const bucket = accumulators[agg.bucketIdx]!;

    bucket.total += agg.total;
    bucket.success += agg.success;
    bucket.failed += Math.max(0, agg.total - agg.success);

    if (agg.total > 0 && Number.isFinite(agg.avgMs) && agg.avgMs >= 0) {
      bucket.latencySum += agg.avgMs * agg.total;
      bucket.latencyCount += agg.total;
    }

    if (agg.errorMessage) {
      bucket.errorMessage = agg.errorMessage;
    }
  }

  for (const logAgg of logsAggregates) {
    if (logAgg.bucketIdx < 0 || logAgg.bucketIdx >= barCount) continue;
    const bucket = accumulators[logAgg.bucketIdx]!;
    const counts = normalizeLogsEffectiveCounts(
      logAgg.total,
      logAgg.success,
      logAgg.failed,
    );

    bucket.total += counts.total;
    bucket.success += counts.success;
    bucket.failed += counts.failed;
  }

  const maintenanceDates = new Set<string>();

  for (let idx = 0; idx < barCount; idx += 1) {
    const bucket = accumulators[idx]!;
    const startMs = Math.round(windowStartMs + idx * bucketMs);
    const endMs =
      idx === barCount - 1
        ? windowEndMs
        : Math.round(windowStartMs + (idx + 1) * bucketMs);
    const endInclusiveMs = Math.max(startMs, endMs - 1);
    const spannedKeys = collectSpannedIstDateKeys(startMs, endInclusiveMs);

    let maintenanceDays = 0;
    let probeChecks = 0;
    let probeSuccess = 0;
    let weightedLatencySum = 0;
    let latencyWeight = 0;

    for (const dateKey of spannedKeys) {
      const metric = metricByDate.get(dateKey);
      if (!metric) continue;
      if (metric.status === "MAINTENANCE") {
        maintenanceDays += 1;
        continue;
      }
      if (metric.totalChecks <= 0) continue;

      probeChecks += metric.totalChecks;
      probeSuccess += metric.successCount;

      if (
        typeof metric.avgResponseTimeMs === "number" &&
        metric.avgResponseTimeMs > 0
      ) {
        weightedLatencySum += metric.avgResponseTimeMs * metric.totalChecks;
        latencyWeight += metric.totalChecks;
      }
    }

    if (bucket.latencyCount === 0 && latencyWeight > 0) {
      bucket.latencySum = weightedLatencySum;
      bucket.latencyCount = latencyWeight;
    }

    if (bucket.total === 0 && maintenanceDays > 0 && probeChecks === 0) {
      for (const dateKey of spannedKeys) maintenanceDates.add(dateKey);
      continue;
    }

    if (bucket.total === 0 && probeChecks > 0) {
      const spanRatio = Math.min(
        1,
        bucketMs / Math.max(ONE_DAY_MS, spannedKeys.length * ONE_DAY_MS),
      );
      const scaledTotal = Math.max(1, Math.round(probeChecks * spanRatio));
      const scaledSuccess = Math.min(
        scaledTotal,
        Math.round((probeSuccess / probeChecks) * scaledTotal),
      );
      const scaledFailed = Math.max(0, scaledTotal - scaledSuccess);

      bucket.total = scaledTotal;
      bucket.success = scaledSuccess;
      bucket.failed = scaledFailed;
    }
  }

  return finalizeRawBucketSection(
    accumulators,
    windowStart,
    windowEnd,
    barCount,
    bucketMs,
    maintenanceDates,
    options.maintenanceIntervals,
  );
}

function istDateKeyToUtcStartMs(dateKey: string): number {
  return Date.parse(`${dateKey}T00:00:00.000Z`) - IST_OFFSET_MS;
}

/**
 * Buckets IST daily metric rows (`ApiDailyMetric` or `HttpDailyMetric`) for long ranges
 * (1m / 3m / 6m) into at most `maxBars` bars while preserving MAINTENANCE and check counts.
 */
export function buildDailyBucketSection(
  dateKeys: readonly string[],
  metricByDate: ReadonlyMap<string, MetricSliceRow>,
  options: DailyBucketOptions,
): UptimeBucketSection {
  const totalDays = Math.max(1, dateKeys.length);
  const barCount = Math.max(1, Math.min(options.maxBars, totalDays));

  const accumulators = Array.from({ length: barCount }, () => ({
    firstDateKey: null as string | null,
    lastDateKey: null as string | null,
    total: 0,
    success: 0,
    failed: 0,
    maintenanceDays: 0,
    weightedLatencySum: 0,
    latencyWeight: 0,
  }));

  for (let dayIdx = 0; dayIdx < dateKeys.length; dayIdx += 1) {
    const dateKey = dateKeys[dayIdx]!;
    const bucketIdx = Math.min(
      barCount - 1,
      Math.floor((dayIdx * barCount) / totalDays),
    );
    const bucket = accumulators[bucketIdx]!;

    if (!bucket.firstDateKey) bucket.firstDateKey = dateKey;
    bucket.lastDateKey = dateKey;

    const metric = metricByDate.get(dateKey);
    if (!metric) continue;

    if (metric.status === "MAINTENANCE") {
      bucket.maintenanceDays += 1;
      continue;
    }

    if (metric.totalChecks <= 0) continue;

    const dayFailed = Math.max(0, metric.totalChecks - metric.successCount);
    bucket.total += metric.totalChecks;
    bucket.success += metric.successCount;
    bucket.failed += dayFailed;

    if (
      typeof metric.avgResponseTimeMs === "number" &&
      metric.avgResponseTimeMs > 0
    ) {
      bucket.weightedLatencySum += metric.avgResponseTimeMs * metric.totalChecks;
      bucket.latencyWeight += metric.totalChecks;
    }
  }

  let totalChecks = 0;
  let totalSuccess = 0;
  const fallbackNow = Date.now();
  const bars: UptimeBucketBar[] = accumulators.map((bucket) => {
    const startMs = bucket.firstDateKey
      ? istDateKeyToUtcStartMs(bucket.firstDateKey)
      : fallbackNow;
    const endMs = bucket.lastDateKey
      ? istDateKeyToUtcStartMs(bucket.lastDateKey) + ONE_DAY_MS
      : fallbackNow;

    const overlap = findOverlappingMaintenance(
      options.maintenanceIntervals,
      startMs,
      endMs,
    );
    const isMaintenance =
      Boolean(overlap) || (bucket.total === 0 && bucket.maintenanceDays > 0);

    if (!isMaintenance) {
      totalChecks += bucket.total;
      totalSuccess += bucket.success;
    }

    const status = resolveBucketStatus({
      total: bucket.total,
      success: bucket.success,
      failed: bucket.failed,
      isMaintenance,
    });

    return {
      startAt: new Date(startMs).toISOString(),
      endAt: new Date(endMs).toISOString(),
      total: bucket.total,
      success: bucket.success,
      failed: bucket.failed,
      avgMs:
        bucket.latencyWeight > 0
          ? Math.round(bucket.weightedLatencySum / bucket.latencyWeight)
          : 0,
      uptime:
        isMaintenance
          ? null
          : bucket.total > 0
            ? Number(((bucket.success / bucket.total) * 100).toFixed(2))
            : null,
      status,
      errorMessage: null,
      maintenanceTitle: overlap?.title ?? null,
    };
  });

  const windowStart = bars[0]?.startAt ?? new Date(fallbackNow).toISOString();
  const windowEnd =
    bars[bars.length - 1]?.endAt ?? new Date(fallbackNow).toISOString();
  const uptime =
    totalChecks > 0
      ? Number(((totalSuccess / totalChecks) * 100).toFixed(2))
      : 0;

  return {
    uptime,
    barCount,
    bucketMs: Math.round((totalDays * ONE_DAY_MS) / barCount),
    windowStart,
    windowEnd,
    bars,
  };
}

/** Parses an integer query parameter and clamps it to [min, max], returning `fallback` if invalid. */
export function clampInt(
  raw: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

/** Splits an array into fixed-size chunks for bounded database operations. */
export function chunkArray<T>(items: readonly T[], chunkSize: number): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, chunkSize);
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

type LogLevel = "INFO" | "WARN" | "ERROR";

function logLine(
  level: LogLevel,
  scope: string,
  message: string,
  meta?: Record<string, unknown>,
): void {
  const time = toIstIso();
  const details =
    meta && Object.keys(meta).length > 0
      ? " | " +
        Object.entries(meta)
          .map(
            ([k, v]) => `${k}=${v instanceof Date ? toIstIso(v) : String(v)}`,
          )
          .join(" ")
      : "";

  const line = `[${time}] [${level.padEnd(5)}] [${scope}] ${message}${details}`;
  if (level === "ERROR") console.error(line);
  else if (level === "WARN") console.warn(line);
  else console.log(line);
}

/** Creates a concise console logger that prints timestamps in IST (+05:30). */
export function createLogger(scope: string) {
  return {
    info: (msg: string, meta?: Record<string, unknown>) =>
      logLine("INFO", scope, msg, meta),
    warn: (msg: string, meta?: Record<string, unknown>) =>
      logLine("WARN", scope, msg, meta),
    error: (msg: string, meta?: Record<string, unknown>) =>
      logLine("ERROR", scope, msg, meta),
  };
}
