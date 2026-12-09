import type { MonitorUptimeStatus } from "../types/common_types.ts";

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
  degradedCount: number;
  downCount: number;
  timeoutCount: number;
  networkErrorCount: number;
  successCount: number;
  uptimePercentage: number;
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

/** Resolves the stored HttpMonitorStatus for a non-empty aggregated metric row. */
export function resolveDailyMetricStatus(
  metric: Omit<MetricSliceRow, "date">,
): MonitorUptimeStatus {
  if (metric.operationalCount === metric.totalChecks) return "OPERATIONAL";

  const failureCandidates: Array<{
    status: MonitorUptimeStatus;
    count: number;
  }> = [
    { status: "DOWN", count: metric.downCount },
    { status: "TIMEOUT", count: metric.timeoutCount },
    { status: "NETWORK_ERROR", count: metric.networkErrorCount },
  ];

  let topFailure: { status: MonitorUptimeStatus; count: number } | null = null;
  for (const candidate of failureCandidates) {
    if (
      candidate.count > 0 &&
      (!topFailure || candidate.count > topFailure.count)
    ) {
      topFailure = candidate;
    }
  }

  if (topFailure) return topFailure.status;
  if (metric.degradedCount > 0) return "DEGRADED";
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
