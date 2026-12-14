import { Prisma, prisma } from "../../database/src/index.ts";
import { LOGS_CONFIG } from "../config/logs_config.ts";
import type { MonitorUptimeStatus } from "../types/common_types.ts";
import {
  buildHourlyLogsBucketSection,
  buildRawBucketSectionFromAggregates,
  computeHourlyBucketWindow,
  computeRawBucketWindow,
  normalizeEndpointPath,
  normalizeLogsEffectiveCounts,
  toIstDateKey,
  type DayDisplayStatus,
  type LogsBucketAggregateRow,
  type MetricSliceRow,
  type RawBucketAggregateRow,
  type UptimeBarLayout,
  type UptimeBucketSection,
  type UptimeDurationConfig,
} from "./helpers.ts";
import {
  mergeMaintenanceIntervals,
  partitionMaintenanceStatus,
  type MaintenanceInterval,
  type MaintenanceSummaryDTO,
} from "./maintenance.ts";

export type UptimeTargetKind = "api" | "http";

export interface FetchUptimeSectionsParams {
  target: UptimeTargetKind;
  keys: readonly string[];
  durationCfg: UptimeDurationConfig;
  intervalMs: number;
  maxBars: number;
}

export interface UptimeSectionsResult {
  duration: string;
  barLayout: UptimeBarLayout;
  barCount: number;
  bucketMs: number;
  windowStart: string;
  windowEnd: string;
  rangeLabel: string;
  endLabel: string;
  statusByKey: Map<string, DayDisplayStatus>;
  sectionByKey: Map<string, UptimeBucketSection>;
  activeMaintenanceByKey: Map<string, MaintenanceSummaryDTO | null>;
  upcomingMaintenancesByKey: Map<string, MaintenanceSummaryDTO[]>;
}

interface RawBucketSqlRow extends RawBucketAggregateRow {
  key: string;
}

interface LogsBucketSqlRow extends LogsBucketAggregateRow {
  key: string;
}

function queryRawBucketRows(
  target: UptimeTargetKind,
  keys: readonly string[],
  windowStart: Date,
  windowEnd: Date,
  barCount: number,
  bucketMs: number,
): Promise<RawBucketSqlRow[]> {
  const windowStartSec = windowStart.getTime() / 1000;
  const maxBucketIdx = barCount - 1;
  const keyList = Prisma.join([...keys]);

  if (target === "api") {
    return prisma.$queryRaw<RawBucketSqlRow[]>`
      SELECT
        sub."key",
        sub."bucketIdx",
        COUNT(*)::int AS "total",
        COUNT(*) FILTER (WHERE sub."isSuccess" = true)::int AS "success",
        COUNT(*) FILTER (WHERE sub."isSuccess" = false)::int AS "downCount",
        COALESCE(ROUND(AVG(sub."responseTimeMs")::numeric), 0)::int AS "avgMs",
        (ARRAY_AGG(sub."errorMessage" ORDER BY sub."checkedAt" DESC, sub."createdAt" DESC)
          FILTER (WHERE sub."errorMessage" IS NOT NULL))[1] AS "errorMessage"
      FROM (
        SELECT
          "endpoint" AS "key",
          LEAST(
            ${maxBucketIdx},
            GREATEST(
              0,
              FLOOR(
                (EXTRACT(EPOCH FROM (("checkedAt" AT TIME ZONE 'UTC') - to_timestamp(${windowStartSec}))) * 1000.0)
                / ${bucketMs}
              )::int
            )
          ) AS "bucketIdx",
          "isSuccess",
          "status",
          "responseTimeMs",
          "errorMessage",
          "checkedAt",
          "createdAt"
        FROM "ApiRequest"
        WHERE "endpoint" IN (${keyList})
          AND "checkedAt" >= ${windowStart}
          AND "checkedAt" < ${windowEnd}
      ) sub
      GROUP BY sub."key", sub."bucketIdx"
      ORDER BY sub."key" ASC, sub."bucketIdx" ASC
    `;
  }

  return prisma.$queryRaw<RawBucketSqlRow[]>`
    SELECT
      sub."key",
      sub."bucketIdx",
      COUNT(*)::int AS "total",
      COUNT(*) FILTER (WHERE sub."isSuccess" = true)::int AS "success",
      COUNT(*) FILTER (WHERE sub."isSuccess" = false)::int AS "downCount",
      COALESCE(ROUND(AVG(sub."responseTimeMs")::numeric), 0)::int AS "avgMs",
      (ARRAY_AGG(sub."errorMessage" ORDER BY sub."checkedAt" DESC, sub."createdAt" DESC)
        FILTER (WHERE sub."errorMessage" IS NOT NULL))[1] AS "errorMessage"
    FROM (
      SELECT
        "url" AS "key",
        LEAST(
          ${maxBucketIdx},
          GREATEST(
            0,
            FLOOR(
              (EXTRACT(EPOCH FROM (("checkedAt" AT TIME ZONE 'UTC') - to_timestamp(${windowStartSec}))) * 1000.0)
              / ${bucketMs}
            )::int
          )
        ) AS "bucketIdx",
        "isSuccess",
        "status",
        "responseTimeMs",
        "errorMessage",
        "checkedAt",
        "createdAt"
      FROM "HttpRequest"
      WHERE "url" IN (${keyList})
        AND "checkedAt" >= ${windowStart}
        AND "checkedAt" < ${windowEnd}
    ) sub
    GROUP BY sub."key", sub."bucketIdx"
    ORDER BY sub."key" ASC, sub."bucketIdx" ASC
  `;
}

function queryLogsBucketRows(
  normalizedKeys: readonly string[],
  windowStart: Date,
  windowEnd: Date,
  barCount: number,
  bucketMs: number,
): Promise<LogsBucketSqlRow[]> {
  if (normalizedKeys.length === 0) return Promise.resolve([]);
  const windowStartSec = windowStart.getTime() / 1000;
  const maxBucketIdx = barCount - 1;
  const keyList = Prisma.join([...normalizedKeys]);

  return prisma.$queryRaw<LogsBucketSqlRow[]>`
    SELECT
      sub."key",
      sub."bucketIdx",
      COALESCE(SUM(sub."total"), 0)::int AS "total",
      COALESCE(SUM(sub."success"), 0)::int AS "success",
      COALESCE(SUM(sub."failed"), 0)::int AS "failed"
    FROM (
      SELECT
        "endpoint" AS "key",
        LEAST(
          ${maxBucketIdx},
          GREATEST(
            0,
            FLOOR(
              (EXTRACT(EPOCH FROM (("bucketStart" AT TIME ZONE 'UTC') - to_timestamp(${windowStartSec}))) * 1000.0)
              / ${bucketMs}
            )::int
          )
        ) AS "bucketIdx",
        "total",
        "success",
        "failed"
      FROM "ApiLogsBucket"
      WHERE "endpoint" IN (${keyList})
        AND "bucketStart" >= ${windowStart}
        AND "bucketStart" < ${windowEnd}
    ) sub
    GROUP BY sub."key", sub."bucketIdx"
    ORDER BY sub."key" ASC, sub."bucketIdx" ASC
  `;
}

function queryHourlyLogsBucketRows(
  normalizedKeys: readonly string[],
  windowStart: Date,
  windowEnd: Date,
  barCount: number,
  bucketMs: number,
): Promise<LogsBucketSqlRow[]> {
  if (normalizedKeys.length === 0) return Promise.resolve([]);
  const windowStartSec = windowStart.getTime() / 1000;
  const maxBucketIdx = barCount - 1;
  const keyList = Prisma.join([...normalizedKeys]);

  return prisma.$queryRaw<LogsBucketSqlRow[]>`
    SELECT
      sub."key",
      sub."bucketIdx",
      COALESCE(SUM(sub."total"), 0)::int AS "total",
      COALESCE(SUM(sub."success"), 0)::int AS "success",
      COALESCE(SUM(sub."failed"), 0)::int AS "failed"
    FROM (
      SELECT
        "endpoint" AS "key",
        LEAST(
          ${maxBucketIdx},
          GREATEST(
            0,
            FLOOR(
              (EXTRACT(EPOCH FROM (("hourStart" AT TIME ZONE 'UTC') - to_timestamp(${windowStartSec}))) * 1000.0)
              / ${bucketMs}
            )::int
          )
        ) AS "bucketIdx",
        "total",
        "success",
        "failed"
      FROM "ApiLogsHourlyMetric"
      WHERE "endpoint" IN (${keyList})
        AND "hourStart" >= ${windowStart}
        AND "hourStart" < ${windowEnd}
    ) sub
    GROUP BY sub."key", sub."bucketIdx"
    ORDER BY sub."key" ASC, sub."bucketIdx" ASC
  `;
}

async function fetchLatestLogsBucketStatuses(
  normalizedKeys: readonly string[],
): Promise<Map<string, MonitorUptimeStatus>> {
  if (normalizedKeys.length === 0) return new Map();

  const recentCutoff = new Date(Date.now() - LOGS_CONFIG.bucketIntervalMs * 2);
  const rows = await prisma.apiLogsBucket.findMany({
    where: {
      endpoint: { in: [...normalizedKeys] },
      bucketStart: { gte: recentCutoff },
    },
    distinct: ["endpoint"],
    orderBy: [{ bucketStart: "desc" }],
    select: {
      endpoint: true,
      total: true,
      success: true,
      failed: true,
    },
  });

  const out = new Map<string, MonitorUptimeStatus>();
  for (const row of rows) {
    const counts = normalizeLogsEffectiveCounts(
      row.total,
      row.success,
      row.failed,
    );
    if (counts.total <= 0) continue;
    if (counts.success === 0 && counts.failed === counts.total) {
      out.set(row.endpoint, "DOWN");
    } else if (counts.success > 0) {
      out.set(row.endpoint, "OPERATIONAL");
    } else {
      out.set(row.endpoint, "DOWN");
    }
  }
  return out;
}

async function fetchLatestRawStatuses(
  target: UptimeTargetKind,
  keys: readonly string[],
): Promise<Map<string, MonitorUptimeStatus>> {
  if (target === "api") {
    const rows = await prisma.apiRequest.findMany({
      where: { endpoint: { in: [...keys] } },
      distinct: ["endpoint"],
      orderBy: [{ checkedAt: "desc" }, { createdAt: "desc" }],
      select: { endpoint: true, isSuccess: true },
    });
    return new Map(
      rows.map((r) => [r.endpoint, r.isSuccess ? "OPERATIONAL" : "DOWN"]),
    );
  }

  const rows = await prisma.httpRequest.findMany({
    where: { url: { in: [...keys] } },
    distinct: ["url"],
    orderBy: [{ checkedAt: "desc" }, { createdAt: "desc" }],
    select: { url: true, isSuccess: true },
  });
  return new Map(rows.map((r) => [r.url, r.isSuccess ? "OPERATIONAL" : "DOWN"]));
}

async function fetchLatestMetricStatuses(
  target: UptimeTargetKind,
  keys: readonly string[],
): Promise<Map<string, { dateKey: string; status: MonitorUptimeStatus }>> {
  const resolveMetricStatus = (row: {
    status: MonitorUptimeStatus;
    totalChecks: number;
    successCount: number;
  }): MonitorUptimeStatus | null => {
    if (row.status === "MAINTENANCE") return "MAINTENANCE";
    if (row.totalChecks <= 0) return null;
    return row.successCount > 0 ? "OPERATIONAL" : "DOWN";
  };

  if (target === "api") {
    const rows = await prisma.apiDailyMetric.findMany({
      where: { endpoint: { in: [...keys] } },
      distinct: ["endpoint"],
      orderBy: [{ date: "desc" }],
      select: {
        endpoint: true,
        date: true,
        status: true,
        totalChecks: true,
        successCount: true,
      },
    });
    const out = new Map<string, { dateKey: string; status: MonitorUptimeStatus }>();
    for (const r of rows) {
      const resolved = resolveMetricStatus(r);
      if (resolved) {
        out.set(r.endpoint, {
          dateKey: r.date.toISOString().slice(0, 10),
          status: resolved,
        });
      }
    }
    return out;
  }

  const rows = await prisma.httpDailyMetric.findMany({
    where: { url: { in: [...keys] } },
    distinct: ["url"],
    orderBy: [{ date: "desc" }],
    select: {
      url: true,
      date: true,
      status: true,
      totalChecks: true,
      successCount: true,
    },
  });
  const out = new Map<string, { dateKey: string; status: MonitorUptimeStatus }>();
  for (const r of rows) {
    const resolved = resolveMetricStatus(r);
    if (resolved) {
      out.set(r.url, {
        dateKey: r.date.toISOString().slice(0, 10),
        status: resolved,
      });
    }
  }
  return out;
}

async function fetchMaintenanceDates(
  target: UptimeTargetKind,
  keys: readonly string[],
  fromDate: Date,
  toDate: Date,
): Promise<Map<string, Set<string>>> {
  const byKey = new Map<string, Set<string>>();
  const add = (key: string, date: Date) => {
    let set = byKey.get(key);
    if (!set) {
      set = new Set<string>();
      byKey.set(key, set);
    }
    set.add(date.toISOString().slice(0, 10));
  };

  if (target === "api") {
    const rows = await prisma.apiDailyMetric.findMany({
      where: {
        endpoint: { in: [...keys] },
        date: { gte: fromDate, lte: toDate },
        status: "MAINTENANCE",
      },
      select: { endpoint: true, date: true },
    });
    for (const row of rows) add(row.endpoint, row.date);
    return byKey;
  }

  const rows = await prisma.httpDailyMetric.findMany({
    where: {
      url: { in: [...keys] },
      date: { gte: fromDate, lte: toDate },
      status: "MAINTENANCE",
    },
    select: { url: true, date: true },
  });
  for (const row of rows) add(row.url, row.date);
  return byKey;
}

async function fetchDailyMetricSlices(
  target: UptimeTargetKind,
  keys: readonly string[],
  fromDate: Date,
  toDate: Date,
): Promise<Map<string, Map<string, MetricSliceRow>>> {
  const metricsByKey = new Map<string, Map<string, MetricSliceRow>>();
  const add = (key: string, row: MetricSliceRow) => {
    let byDate = metricsByKey.get(key);
    if (!byDate) {
      byDate = new Map();
      metricsByKey.set(key, byDate);
    }
    byDate.set(row.date.toISOString().slice(0, 10), row);
  };

  if (target === "api") {
    const rows = await prisma.apiDailyMetric.findMany({
      where: {
        endpoint: { in: [...keys] },
        date: { gte: fromDate, lte: toDate },
      },
      select: {
        endpoint: true,
        date: true,
        status: true,
        totalChecks: true,
        operationalCount: true,
        downCount: true,
        successCount: true,
        uptimePercentage: true,
        avgResponseTimeMs: true,
      },
    });
    for (const row of rows) add(row.endpoint, row);
    return metricsByKey;
  }

  const rows = await prisma.httpDailyMetric.findMany({
    where: {
      url: { in: [...keys] },
      date: { gte: fromDate, lte: toDate },
    },
    select: {
      url: true,
      date: true,
      status: true,
      totalChecks: true,
      operationalCount: true,
      downCount: true,
      successCount: true,
      uptimePercentage: true,
      avgResponseTimeMs: true,
    },
  });
  for (const row of rows) add(row.url, row);
  return metricsByKey;
}

function buildNormalizedKeyMap(keys: readonly string[]): {
  normalizedByRaw: Map<string, string>;
  uniqueNormalized: string[];
} {
  const normalizedByRaw = new Map<string, string>();
  const uniqueSet = new Set<string>();
  for (const key of keys) {
    const norm = normalizeEndpointPath(key) ?? key;
    normalizedByRaw.set(key, norm);
    uniqueSet.add(norm);
  }
  return { normalizedByRaw, uniqueNormalized: Array.from(uniqueSet) };
}

function groupByKey<T extends { key: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    let list = grouped.get(row.key);
    if (!list) {
      list = [];
      grouped.set(row.key, list);
    }
    list.push(row);
  }
  return grouped;
}

async function fetchMaintenanceWindowsData(
  target: UptimeTargetKind,
  keys: readonly string[],
  windowStart: Date,
  windowEnd: Date,
  now: Date = new Date(),
): Promise<{
  intervalsByKey: Map<string, MaintenanceInterval[]>;
  activeByKey: Map<string, MaintenanceSummaryDTO | null>;
  upcomingByKey: Map<string, MaintenanceSummaryDTO[]>;
}> {
  const intervalsByKey = new Map<string, MaintenanceInterval[]>();
  const activeByKey = new Map<string, MaintenanceSummaryDTO | null>();
  const upcomingByKey = new Map<string, MaintenanceSummaryDTO[]>();
  if (keys.length === 0) {
    return { intervalsByKey, activeByKey, upcomingByKey };
  }

  const rowsByKey = new Map<
    string,
    Array<{ id: string; title: string | null; startAt: Date; endAt: Date }>
  >();

  if (target === "api") {
    const rows = await prisma.apiMaintenanceWindow.findMany({
      where: {
        endpoint: { in: [...keys] },
        endAt: { gt: windowStart },
      },
      orderBy: [{ startAt: "asc" }],
      select: {
        id: true,
        endpoint: true,
        title: true,
        startAt: true,
        endAt: true,
      },
    });
    for (const row of rows) {
      const list = rowsByKey.get(row.endpoint) ?? [];
      list.push(row);
      rowsByKey.set(row.endpoint, list);
    }
  } else {
    const rows = await prisma.httpMaintenanceWindow.findMany({
      where: {
        url: { in: [...keys] },
        endAt: { gt: windowStart },
      },
      orderBy: [{ startAt: "asc" }],
      select: {
        id: true,
        url: true,
        title: true,
        startAt: true,
        endAt: true,
      },
    });
    for (const row of rows) {
      const list = rowsByKey.get(row.url) ?? [];
      list.push(row);
      rowsByKey.set(row.url, list);
    }
  }

  for (const [key, list] of rowsByKey.entries()) {
    const inWindow = list.filter(
      (r) => r.startAt < windowEnd && r.endAt > windowStart,
    );
    intervalsByKey.set(key, mergeMaintenanceIntervals(inWindow));

    const { activeMaintenance, upcomingMaintenances } =
      partitionMaintenanceStatus(list, now);
    activeByKey.set(key, activeMaintenance);
    upcomingByKey.set(key, upcomingMaintenances);
  }

  return { intervalsByKey, activeByKey, upcomingByKey };
}

function resolveLatestBarStatus(
  section: UptimeBucketSection | undefined,
): DayDisplayStatus | null {
  if (!section) return null;
  for (let i = section.bars.length - 1; i >= 0; i -= 1) {
    const bar = section.bars[i];
    if (!bar || bar.total <= 0) continue;
    if (bar.status === "MAINTENANCE") return "MAINTENANCE";
    if (bar.success === 0 && bar.failed === bar.total) return "DOWN";
    if (bar.success > 0) return "OPERATIONAL";
    return "DOWN";
  }
  return null;
}

function buildStatusMap(
  keys: readonly string[],
  latestRaw: ReadonlyMap<string, MonitorUptimeStatus>,
  latestMetric: ReadonlyMap<string, { dateKey: string; status: MonitorUptimeStatus }>,
  todayIstKey: string,
  activeMaintenanceByKey: ReadonlyMap<string, MaintenanceSummaryDTO | null>,
  sectionByKey: ReadonlyMap<string, UptimeBucketSection>,
  latestLogsStatus?: ReadonlyMap<string, MonitorUptimeStatus>,
  normalizedByRaw?: ReadonlyMap<string, string>,
): Map<string, DayDisplayStatus> {
  const statusByKey = new Map<string, DayDisplayStatus>();
  for (const key of keys) {
    if (activeMaintenanceByKey.get(key)) {
      statusByKey.set(key, "MAINTENANCE");
      continue;
    }

    const metric = latestMetric.get(key);
    if (metric && metric.dateKey === todayIstKey && metric.status === "MAINTENANCE") {
      statusByKey.set(key, "MAINTENANCE");
      continue;
    }

    const normKey = normalizedByRaw?.get(key) ?? key;
    const logsStatus = latestLogsStatus?.get(normKey);
    if (logsStatus === "DOWN") {
      statusByKey.set(key, "DOWN");
      continue;
    }

    statusByKey.set(
      key,
      latestRaw.get(key) ??
        logsStatus ??
        metric?.status ??
        resolveLatestBarStatus(sectionByKey.get(key)) ??
        "UNKNOWN",
    );
  }
  return statusByKey;
}

/**
 * Fetches duration-bucketed uptime sections and live status badges for either API endpoints
 * (merging quick-logs buckets with active probes) or HTTP portals.
 */
export async function fetchUptimeSections(
  params: FetchUptimeSectionsParams,
): Promise<UptimeSectionsResult> {
  const { target, keys, durationCfg, intervalMs, maxBars } = params;
  const todayIstKey = toIstDateKey();

  if (durationCfg.source === "raw") {
    const { windowStart, windowEnd, barCount, bucketMs } = computeRawBucketWindow({
      durationMs: durationCfg.durationMs,
      intervalMs,
      maxBars,
      fixedBarCount: durationCfg.fixedBarCount,
    });

    if (keys.length === 0) {
      return {
        duration: durationCfg.key,
        barLayout: durationCfg.barLayout,
        barCount,
        bucketMs: Math.round(bucketMs),
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString(),
        rangeLabel: durationCfg.rangeLabel,
        endLabel: durationCfg.endLabel,
        statusByKey: new Map(),
        sectionByKey: new Map(),
        activeMaintenanceByKey: new Map(),
        upcomingMaintenancesByKey: new Map(),
      };
    }

    const istStartDate = new Date(`${toIstDateKey(windowStart)}T00:00:00.000Z`);
    const istEndDate = new Date(`${toIstDateKey(windowEnd)}T00:00:00.000Z`);
    const { normalizedByRaw, uniqueNormalized } =
      target === "api"
        ? buildNormalizedKeyMap(keys)
        : { normalizedByRaw: undefined, uniqueNormalized: [] };

    const [
      rawRows,
      logsRows,
      maintenanceByKey,
      maintenanceWindowsData,
      latestRaw,
      latestMetric,
      latestLogsStatus,
    ] = await Promise.all([
      queryRawBucketRows(target, keys, windowStart, windowEnd, barCount, bucketMs),
      target === "api"
        ? queryLogsBucketRows(
            uniqueNormalized,
            windowStart,
            windowEnd,
            barCount,
            bucketMs,
          )
        : Promise.resolve([] as LogsBucketSqlRow[]),
      fetchMaintenanceDates(target, keys, istStartDate, istEndDate),
      fetchMaintenanceWindowsData(target, keys, windowStart, windowEnd),
      fetchLatestRawStatuses(target, keys),
      fetchLatestMetricStatuses(target, keys),
      target === "api"
        ? fetchLatestLogsBucketStatuses(uniqueNormalized)
        : Promise.resolve(new Map<string, MonitorUptimeStatus>()),
    ]);

    const aggregatesByKey = groupByKey(rawRows);
    const logsByNormalizedKey = groupByKey(logsRows);

    const sectionByKey = new Map<string, UptimeBucketSection>();
    for (const key of keys) {
      const normKey = normalizedByRaw?.get(key) ?? key;
      sectionByKey.set(
        key,
        buildRawBucketSectionFromAggregates(
          aggregatesByKey.get(key) ?? [],
          {
            durationMs: durationCfg.durationMs,
            intervalMs,
            maxBars,
            fixedBarCount: durationCfg.fixedBarCount,
            windowEnd,
            maintenanceDates: maintenanceByKey.get(key),
            maintenanceIntervals:
              maintenanceWindowsData.intervalsByKey.get(key),
          },
          target === "api" ? logsByNormalizedKey.get(normKey) ?? [] : undefined,
        ),
      );
    }

    return {
      duration: durationCfg.key,
      barLayout: durationCfg.barLayout,
      barCount,
      bucketMs: Math.round(bucketMs),
      windowStart: windowStart.toISOString(),
      windowEnd: windowEnd.toISOString(),
      rangeLabel: durationCfg.rangeLabel,
      endLabel: durationCfg.endLabel,
      statusByKey: buildStatusMap(
        keys,
        latestRaw,
        latestMetric,
        todayIstKey,
        maintenanceWindowsData.activeByKey,
        sectionByKey,
        latestLogsStatus,
        normalizedByRaw,
      ),
      sectionByKey,
      activeMaintenanceByKey: maintenanceWindowsData.activeByKey,
      upcomingMaintenancesByKey: maintenanceWindowsData.upcomingByKey,
    };
  }

  // Long ranges (1m, 3m, 6m): 72 bars (10h / 30h / 60h per bar) ending at the latest live slot.
  // - API Services: ApiRequest (real-time probes) + ApiLogsHourlyMetric + ApiDailyMetric fallback
  // - HTTP Portals: HttpRequest (real-time probes) + HttpDailyMetric fallback
  const {
    windowStart,
    windowEnd,
    barCount,
    bucketMs,
    istFromDate,
    istToDate,
  } = computeHourlyBucketWindow({
    daysCount: durationCfg.daysCount,
    maxBars,
    intervalMs,
  });

  if (keys.length === 0) {
    return {
      duration: durationCfg.key,
      barLayout: durationCfg.barLayout,
      barCount,
      bucketMs: Math.round(bucketMs),
      windowStart: windowStart.toISOString(),
      windowEnd: windowEnd.toISOString(),
      rangeLabel: durationCfg.rangeLabel,
      endLabel: durationCfg.endLabel,
      statusByKey: new Map(),
      sectionByKey: new Map(),
      activeMaintenanceByKey: new Map(),
      upcomingMaintenancesByKey: new Map(),
    };
  }

  const { normalizedByRaw, uniqueNormalized } =
    target === "api"
      ? buildNormalizedKeyMap(keys)
      : { normalizedByRaw: undefined, uniqueNormalized: [] };

  const [
    rawRows,
    hourlyLogsRows,
    metricsByKey,
    maintenanceWindowsData,
    latestRaw,
    latestMetric,
    latestLogsStatus,
  ] = await Promise.all([
    queryRawBucketRows(target, keys, windowStart, windowEnd, barCount, bucketMs),
    target === "api"
      ? queryHourlyLogsBucketRows(
          uniqueNormalized,
          windowStart,
          windowEnd,
          barCount,
          bucketMs,
        )
      : Promise.resolve([] as LogsBucketSqlRow[]),
    fetchDailyMetricSlices(target, keys, istFromDate, istToDate),
    fetchMaintenanceWindowsData(target, keys, windowStart, windowEnd),
    fetchLatestRawStatuses(target, keys),
    fetchLatestMetricStatuses(target, keys),
    target === "api"
      ? fetchLatestLogsBucketStatuses(uniqueNormalized)
      : Promise.resolve(new Map<string, MonitorUptimeStatus>()),
  ]);

  const rawByKey = groupByKey(rawRows);
  const logsByNormalizedKey = groupByKey(hourlyLogsRows);
  const sectionByKey = new Map<string, UptimeBucketSection>();

  for (const key of keys) {
    const normKey = normalizedByRaw?.get(key) ?? key;
    sectionByKey.set(
      key,
      buildHourlyLogsBucketSection(
        target === "api" ? logsByNormalizedKey.get(normKey) ?? [] : [],
        metricsByKey.get(key) ?? new Map<string, MetricSliceRow>(),
        {
          daysCount: durationCfg.daysCount,
          maxBars,
          intervalMs,
          windowEnd,
          maintenanceIntervals:
            maintenanceWindowsData.intervalsByKey.get(key),
        },
        rawByKey.get(key) ?? [],
      ),
    );
  }

  return {
    duration: durationCfg.key,
    barLayout: durationCfg.barLayout,
    barCount,
    bucketMs: Math.round(bucketMs),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
    rangeLabel: durationCfg.rangeLabel,
    endLabel: durationCfg.endLabel,
    statusByKey: buildStatusMap(
      keys,
      latestRaw,
      latestMetric,
      todayIstKey,
      maintenanceWindowsData.activeByKey,
      sectionByKey,
      latestLogsStatus,
      normalizedByRaw,
    ),
    sectionByKey,
    activeMaintenanceByKey: maintenanceWindowsData.activeByKey,
    upcomingMaintenancesByKey: maintenanceWindowsData.upcomingByKey,
  };
}
