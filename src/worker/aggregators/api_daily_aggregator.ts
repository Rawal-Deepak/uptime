import { prisma } from "../../../database/src/index.ts";
import { API_CONFIG } from "../../config/api_config.ts";
import type { ApiDailyAggregationRow } from "../../types/api_types.ts";
import {
  addIstDaysInUtc,
  chunkArray,
  createLogger,
  startOfIstDayInUtc,
  startOfUtcDay,
} from "../../utils/helpers.ts";
import { startDailyAggregator } from "../../utils/monitor.ts";

const log = createLogger("API_AGGREGATOR");
const UPSERT_BATCH_SIZE = 50;

/**
 * Aggregates raw ApiRequest rows in PostgreSQL by Indian Standard Time (IST, +05:30)
 * calendar day for [startUtc, endUtcExclusive) while storing UTC timestamps and @db.Date in DB.
 */
export async function aggregateApiDateRange(
  startUtc: Date,
  endUtcExclusive: Date
): Promise<ApiDailyAggregationRow[]> {
  const start = startOfIstDayInUtc(startUtc);
  const end = startOfIstDayInUtc(endUtcExclusive);

  const rows = await prisma.$queryRaw<ApiDailyAggregationRow[]>`
    SELECT
      "endpoint",
      DATE_TRUNC('day', "checkedAt" + INTERVAL '330 minutes')::date AS "date",
      (ARRAY_AGG("status" ORDER BY "checkedAt" DESC, "createdAt" DESC))[1]::text AS "status",
      COUNT(*)::int AS "totalChecks",
      COUNT(*) FILTER (WHERE "status" = 'OPERATIONAL')::int AS "operationalCount",
      COUNT(*) FILTER (WHERE "status" = 'DEGRADED')::int AS "degradedCount",
      COUNT(*) FILTER (WHERE "status" = 'DOWN')::int AS "downCount",
      COUNT(*) FILTER (WHERE "status" = 'TIMEOUT')::int AS "timeoutCount",
      COUNT(*) FILTER (WHERE "status" = 'NETWORK_ERROR')::int AS "networkErrorCount",
      COUNT(*) FILTER (WHERE "isSuccess" = true)::int AS "successCount",
      COALESCE(
        ROUND(
          (COUNT(*) FILTER (WHERE "isSuccess" = true)::numeric / NULLIF(COUNT(*), 0)) * 100,
          4
        ),
        0
      )::float8 AS "uptimePercentage",
      COALESCE(
        ROUND(AVG("responseTimeMs") FILTER (WHERE "isSuccess" = true)::numeric, 2),
        0
      )::float8 AS "avgResponseTimeMs",
      COALESCE(
        MIN("responseTimeMs") FILTER (WHERE "isSuccess" = true),
        0
      )::int AS "minResponseTimeMs",
      COALESCE(
        MAX("responseTimeMs") FILTER (WHERE "isSuccess" = true),
        0
      )::int AS "maxResponseTimeMs",
      COALESCE(
        ROUND(
          (
            PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY "responseTimeMs")
            FILTER (WHERE "isSuccess" = true)
          )::numeric
        ),
        0
      )::int AS "p95ResponseTimeMs"
    FROM "ApiRequest"
    WHERE "checkedAt" >= ${start} AND "checkedAt" < ${end}
    GROUP BY "endpoint", DATE_TRUNC('day', "checkedAt" + INTERVAL '330 minutes')::date
    ORDER BY "date" ASC, "endpoint" ASC
  `;

  if (rows.length === 0) {
    return [];
  }

  const normalized = rows.map((row) => ({
    ...row,
    date: startOfUtcDay(new Date(row.date)),
  }));

  for (const chunk of chunkArray(normalized, UPSERT_BATCH_SIZE)) {
    await prisma.$transaction(
      chunk.map((metric) =>
        prisma.apiDailyMetric.upsert({
          where: {
            endpoint_date: {
              endpoint: metric.endpoint,
              date: metric.date,
            },
          },
          create: metric,
          update: {
            status: metric.status,
            totalChecks: metric.totalChecks,
            operationalCount: metric.operationalCount,
            degradedCount: metric.degradedCount,
            downCount: metric.downCount,
            timeoutCount: metric.timeoutCount,
            networkErrorCount: metric.networkErrorCount,
            successCount: metric.successCount,
            uptimePercentage: metric.uptimePercentage,
            avgResponseTimeMs: metric.avgResponseTimeMs,
            minResponseTimeMs: metric.minResponseTimeMs,
            maxResponseTimeMs: metric.maxResponseTimeMs,
            p95ResponseTimeMs: metric.p95ResponseTimeMs,
          },
        })
      )
    );
  }

  log.info("Aggregated API daily metrics", {
    from: start,
    to: end,
    rows: normalized.length,
  });

  return normalized;
}

/** Aggregates a single Indian Standard Time (IST) calendar day for API endpoints. */
export function aggregateApiIstDay(date: Date = new Date()) {
  const dayStart = startOfIstDayInUtc(date);
  return aggregateApiDateRange(dayStart, addIstDaysInUtc(dayStart, 1));
}

/** Starts periodic intra-day and midnight-rollover aggregation for API endpoints. */
export function startApiDailyAggregator(lookbackDays: number = 30) {
  return startDailyAggregator({
    scope: "API_AGGREGATOR",
    aggregationIntervalMs: API_CONFIG.aggregationIntervalMs,
    lookbackDays,
    aggregateRange: async (startUtc, endUtcExclusive) => {
      const rows = await aggregateApiDateRange(startUtc, endUtcExclusive);
      return rows.length;
    },
  });
}
