import { Router, type Request, type Response } from "express";
import { prisma } from "../../../database/src/index.ts";
import { HTTP_CONFIG } from "../../config/http_config.ts";
import { UPTIME_CONFIG } from "../../config/uptime_config.ts";
import { extractHost, resolveDurationConfig } from "../../utils/helpers.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";
import { fetchUptimeSections } from "../../utils/uptime_query.ts";

export const http_router = Router();

/** GET /api/v1/http-portals/uptime */
http_router.get("/uptime", async (req: Request, res: Response) => {
  try {
    const durationCfg = resolveDurationConfig(req.query["duration"]);
    const panels = await prisma.httpPanel.findMany({
      where: { isActive: true },
      orderBy: { createdAt: "asc" },
      select: { name: true, url: true },
    });

    const urls = panels.map((p) => p.url);
    const uptimeData = await fetchUptimeSections({
      target: "http",
      keys: urls,
      durationCfg,
      intervalMs: HTTP_CONFIG.intervalMs,
      maxBars: UPTIME_CONFIG.barCount,
    });

    const portals = panels.map((panel) => {
      const section = uptimeData.sectionByKey.get(panel.url);
      return {
        name: panel.name,
        host: extractHost(panel.url),
        url: panel.url,
        status: uptimeData.statusByKey.get(panel.url) ?? "UNKNOWN",
        uptime: section?.uptime ?? 0,
        bars: section?.bars ?? [],
        activeMaintenance:
          uptimeData.activeMaintenanceByKey.get(panel.url) ?? null,
        upcomingMaintenances:
          uptimeData.upcomingMaintenancesByKey.get(panel.url) ?? [],
      };
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      panels.length === 0
        ? "Portals fetched successfully."
        : "Portals uptime fetched successfully.",
      {
        duration: uptimeData.duration,
        barLayout: uptimeData.barLayout,
        barCount: uptimeData.barCount,
        bucketMs: uptimeData.bucketMs,
        windowStart: uptimeData.windowStart,
        windowEnd: uptimeData.windowEnd,
        rangeLabel: uptimeData.rangeLabel,
        endLabel: uptimeData.endLabel,
        portals,
      },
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
