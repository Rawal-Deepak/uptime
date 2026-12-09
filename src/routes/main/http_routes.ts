import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { prisma } from "../../../database/src/index.ts";
import {
  buildWindowSection,
  extractHost,
  getIstDateKeys,
  type MetricSliceRow,
} from "../../utils/helpers.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";

const TOTAL_DAYS = 90;
const SECTION_SIZES = {
  ninety: 90,
  sixty: 60,
  thirty: 30,
} as const;

export const http_router = Router();

/** GET /api/v1/http-portals/uptime */
http_router.get("/uptime", async (req: Request, res: Response) => {
  try {
    const panels = await prisma.httpPanel.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { name: true, url: true },
    });

    if (panels.length === 0) {
      return send_response(
        HttpStatusCode.OK,
        true,
        "Portals fetched successfully.",
        { portals: [] },
        req,
        res,
      );
    }

    const urls = panels.map((p) => p.url);
    const { fromDate, toDate, dateKeys } = getIstDateKeys(TOTAL_DAYS);

    const [latestMetricChecks, dailyMetrics] = await Promise.all([
      prisma.httpDailyMetric.findMany({
        where: { url: { in: urls } },
        distinct: ["url"],
        orderBy: [{ date: "desc" }],
        select: { url: true, status: true },
      }),
      prisma.httpDailyMetric.findMany({
        where: { url: { in: urls }, date: { gte: fromDate, lte: toDate } },
        select: {
          url: true,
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

    const latestMetricStatusByUrl = new Map(
      latestMetricChecks.map((m) => [m.url, m.status]),
    );
    const metricsByUrl = new Map<string, Map<string, MetricSliceRow>>();

    for (const metric of dailyMetrics) {
      let byDate = metricsByUrl.get(metric.url);
      if (!byDate) {
        byDate = new Map();
        metricsByUrl.set(metric.url, byDate);
      }
      byDate.set(metric.date.toISOString().slice(0, 10), metric);
    }

    const sixtyKeys = dateKeys.slice(-SECTION_SIZES.sixty);
    const thirtyKeys = dateKeys.slice(-SECTION_SIZES.thirty);

    const portals = panels.map((panel) => {
      const byDate =
        metricsByUrl.get(panel.url) ?? new Map<string, MetricSliceRow>();
      return {
        name: panel.name,
        host: extractHost(panel.url),
        url: panel.url,
        status: latestMetricStatusByUrl.get(panel.url) ?? "UNKNOWN",
        ninety: buildWindowSection(dateKeys, byDate),
        sixty: buildWindowSection(sixtyKeys, byDate),
        thirty: buildWindowSection(thirtyKeys, byDate),
      };
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      "Portals uptime fetched successfully.",
      { portals },
      req,
      res,
    );
  } catch (err) {
    console.error("HTTP UPTIME: ", err);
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
