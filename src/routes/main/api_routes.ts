import { Router, type Request, type Response } from "express";
import { Prisma, prisma } from "../../../database/src/index.ts";
import {
  buildWindowSection,
  clampInt,
  getIstDateKeys,
  type MetricSliceRow,
} from "../../utils/helpers.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;
const TOTAL_DAYS = 90;
const SECTION_SIZES = {
  ninety: 90,
  sixty: 60,
  thirty: 30,
} as const;

export const api_router = Router();

/** GET /api/v1/api-service/uptime */
api_router.get("/uptime", async (req: Request, res: Response) => {
  try {
    const limit = clampInt(req.query["limit"], DEFAULT_LIMIT, 1, MAX_LIMIT);
    const cursor =
      typeof req.query["cursor"] === "string" && req.query["cursor"].trim()
        ? req.query["cursor"].trim()
        : undefined;
    const search =
      typeof req.query["search"] === "string" && req.query["search"].trim()
        ? req.query["search"].trim()
        : undefined;

    const where: Prisma.ApiEndpointWhereInput = {
      isActive: true,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { endpoint: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      prisma.apiEndpoint.findMany({
        where,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        select: {
          id: true,
          name: true,
          method: true,
          endpoint: true,
        },
      }),
      prisma.apiEndpoint.count({ where }),
    ]);

    const hasMore = rows.length > limit;
    const pageItems = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore
      ? (pageItems[pageItems.length - 1]?.id ?? null)
      : null;

    if (pageItems.length === 0) {
      return send_response(
        HttpStatusCode.OK,
        true,
        "API services fetched successfully.",
        {
          services: [],
          nextCursor: null,
          hasMore: false,
          total,
        },
        req,
        res,
      );
    }

    const endpointPaths = pageItems.map((item) => item.endpoint);
    const { fromDate, toDate, dateKeys } = getIstDateKeys(TOTAL_DAYS);

    const [latestMetricChecks, dailyMetrics] = await Promise.all([
      prisma.apiDailyMetric.findMany({
        where: { endpoint: { in: endpointPaths } },
        distinct: ["endpoint"],
        orderBy: [{ date: "desc" }],
        select: { endpoint: true, status: true },
      }),
      prisma.apiDailyMetric.findMany({
        where: {
          endpoint: { in: endpointPaths },
          date: { gte: fromDate, lte: toDate },
        },
        select: {
          endpoint: true,
          date: true,
          status: true,
          totalChecks: true,
          operationalCount: true,
          degradedCount: true,
          downCount: true,
          timeoutCount: true,
          networkErrorCount: true,
          successCount: true,
          uptimePercentage: true,
        },
      }),
    ]);

    const latestMetricStatusByEndpoint = new Map(
      latestMetricChecks.map((m) => [m.endpoint, m.status]),
    );
    const metricsByEndpoint = new Map<string, Map<string, MetricSliceRow>>();

    for (const metric of dailyMetrics) {
      let byDate = metricsByEndpoint.get(metric.endpoint);
      if (!byDate) {
        byDate = new Map();
        metricsByEndpoint.set(metric.endpoint, byDate);
      }
      byDate.set(metric.date.toISOString().slice(0, 10), metric);
    }

    const sixtyKeys = dateKeys.slice(-SECTION_SIZES.sixty);
    const thirtyKeys = dateKeys.slice(-SECTION_SIZES.thirty);

    const services = pageItems.map((item) => {
      const byDate =
        metricsByEndpoint.get(item.endpoint) ??
        new Map<string, MetricSliceRow>();
      return {
        name: item.name,
        method: item.method,
        endpoint: item.endpoint,
        status: latestMetricStatusByEndpoint.get(item.endpoint) ?? "UNKNOWN",
        ninety: buildWindowSection(dateKeys, byDate),
        sixty: buildWindowSection(sixtyKeys, byDate),
        thirty: buildWindowSection(thirtyKeys, byDate),
      };
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      "API services uptime fetched successfully.",
      {
        services,
        nextCursor,
        hasMore,
        total,
      },
      req,
      res,
    );
  } catch (err) {
    console.error("API UPTIME: ", err);
    return send_response(
      HttpStatusCode.INTERNAL_SERVER_ERROR,
      false,
      "Internal Server Error!",
      null,
      req,
      res,
    );
  }
});
