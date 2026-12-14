import { Router, type Request, type Response } from "express";
import { Prisma, prisma } from "../../../database/src/index.ts";
import { API_CONFIG } from "../../config/api_config.ts";
import { UPTIME_CONFIG } from "../../config/uptime_config.ts";
import { clampInt, resolveDurationConfig } from "../../utils/helpers.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";
import { fetchUptimeSections } from "../../utils/uptime_query.ts";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

export const api_router = Router();

/** GET /api/v1/api-service/uptime */
api_router.get("/uptime", async (req: Request, res: Response) => {
  try {
    const durationCfg = resolveDurationConfig(req.query["duration"]);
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

    const endpointPaths = pageItems.map((item) => item.endpoint);
    const uptimeData = await fetchUptimeSections({
      target: "api",
      keys: endpointPaths,
      durationCfg,
      intervalMs: API_CONFIG.intervalMs,
      maxBars: UPTIME_CONFIG.barCount,
    });

    const services = pageItems.map((item) => {
      const section = uptimeData.sectionByKey.get(item.endpoint);
      return {
        name: item.name,
        method: item.method,
        endpoint: item.endpoint,
        status: uptimeData.statusByKey.get(item.endpoint) ?? "UNKNOWN",
        uptime: section?.uptime ?? 0,
        bars: section?.bars ?? [],
        activeMaintenance:
          uptimeData.activeMaintenanceByKey.get(item.endpoint) ?? null,
        upcomingMaintenances:
          uptimeData.upcomingMaintenancesByKey.get(item.endpoint) ?? [],
      };
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      pageItems.length === 0
        ? "API services fetched successfully."
        : "API services uptime fetched successfully.",
      {
        duration: uptimeData.duration,
        barLayout: uptimeData.barLayout,
        barCount: uptimeData.barCount,
        bucketMs: uptimeData.bucketMs,
        windowStart: uptimeData.windowStart,
        windowEnd: uptimeData.windowEnd,
        rangeLabel: uptimeData.rangeLabel,
        endLabel: uptimeData.endLabel,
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
