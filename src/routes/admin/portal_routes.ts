import { Router, type Response, type Request } from "express";
import { Prisma, prisma } from "../../../database/src/index.ts";
import { http_portal_schema } from "../../middleware/validation_middleware.ts";
import {
  fetchAdminMaintenanceSummaries,
  resolveMaintenanceRangeFromInput,
  serializeMaintenanceWindow,
} from "../../utils/maintenance.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";

export const http_portal_router = Router();

/** GET /api/v1/admin/manage-http/portals */
http_portal_router.get("/portals", async (req: Request, res: Response) => {
  try {
    const [portals, maintenanceSummaries] = await Promise.all([
      prisma.httpPanel.findMany({
        orderBy: { createdAt: "asc" },
      }),
      fetchAdminMaintenanceSummaries("http"),
    ]);

    if (portals.length === 0) {
      return send_response(
        HttpStatusCode.OK,
        true,
        "Portals not found yet.",
        { portals: [] },
        req,
        res,
      );
    }

    const enrichedPortals = portals.map((portal) => {
      const summary = maintenanceSummaries.get(portal.url);
      return {
        ...portal,
        activeMaintenance: summary?.activeMaintenance ?? null,
        upcomingMaintenanceCount: summary?.upcomingCount ?? 0,
        nextUpcomingMaintenance: summary?.nextUpcoming ?? null,
      };
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      "Portals fetched successfully.",
      { portals: enrichedPortals },
      req,
      res,
    );
  } catch (err) {
    console.error("ADMIN GET PORTALS: ", err);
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

/** GET /api/v1/admin/manage-http/portals/maintenance */
http_portal_router.get(
  "/portals/maintenance",
  async (req: Request, res: Response) => {
    try {
      const url =
        typeof req.query["url"] === "string" ? req.query["url"].trim() : "";

      if (!url) {
        return send_response(
          HttpStatusCode.BAD_REQUEST,
          false,
          "Query parameter 'url' is required.",
          null,
          req,
          res,
        );
      }

      const rows = await prisma.httpMaintenanceWindow.findMany({
        where: { url },
        orderBy: [{ startAt: "desc" }],
      });

      const now = new Date();
      return send_response(
        HttpStatusCode.OK,
        true,
        "Portal maintenance windows fetched successfully.",
        {
          url,
          windows: rows.map((row) => serializeMaintenanceWindow(row, now)),
        },
        req,
        res,
      );
    } catch (err) {
      console.error("ADMIN GET PORTAL MAINTENANCE: ", err);
      return send_response(
        HttpStatusCode.INTERNAL_SERVER_ERROR,
        false,
        "Internal Server Error!",
        null,
        req,
        res,
      );
    }
  },
);

/** POST /api/v1/admin/manage-http/portals */
http_portal_router.post("/portals", async (req: Request, res: Response) => {
  try {
    const parsed = http_portal_schema.safeParse(req.body);
    if (!parsed.success) {
      return send_response(
        HttpStatusCode.BAD_REQUEST,
        false,
        parsed.error.issues[0]?.message ?? "Invalid request payload.",
        null,
        req,
        res,
      );
    }

    const payload = parsed.data;
    let portal;
    let statusCode = HttpStatusCode.OK;
    let successMessage = "Portal updated successfully.";

    switch (payload.action) {
      case "CREATE": {
        statusCode = HttpStatusCode.CREATED;
        successMessage = "Portal created successfully.";
        portal = await prisma.httpPanel.create({
          data: {
            name: payload.name,
            url: payload.url,
            description: payload.description,
            degradedThresholdMs: payload.degraded_threshold_ms,
            timeoutMs: payload.timeout_ms,
            isActive: payload.isActive,
          },
        });
        break;
      }

      case "UPDATE": {
        portal = await prisma.httpPanel.update({
          where: { id: payload.id },
          data: {
            name: payload.name,
            url: payload.url,
            description: payload.description,
            degradedThresholdMs: payload.degraded_threshold_ms,
            timeoutMs: payload.timeout_ms,
            isActive: payload.isActive,
          },
        });
        break;
      }

      case "DELETE": {
        successMessage = "Portal deleted successfully.";
        portal = await prisma.httpPanel.delete({
          where: { id: payload.id },
        });
        break;
      }

      case "MAINTENANCE": {
        const existingPortal = await prisma.httpPanel.findUnique({
          where: { url: payload.url },
          select: { id: true, url: true },
        });

        if (!existingPortal) {
          return send_response(
            HttpStatusCode.NOT_FOUND,
            false,
            "Portal not found.",
            null,
            req,
            res,
          );
        }

        const range = resolveMaintenanceRangeFromInput(payload);
        const created = await prisma.httpMaintenanceWindow.create({
          data: {
            url: payload.url,
            title: range.title,
            startAt: range.startAt,
            endAt: range.endAt,
          },
        });

        return send_response(
          HttpStatusCode.CREATED,
          true,
          "Portal maintenance scheduled successfully.",
          { window: serializeMaintenanceWindow(created) },
          req,
          res,
        );
      }

      case "UPDATE_MAINTENANCE": {
        const updated = await prisma.httpMaintenanceWindow.update({
          where: { id: payload.id },
          data: {
            title: payload.title,
            startAt: payload.startAt,
            endAt: payload.endAt,
          },
        });

        return send_response(
          HttpStatusCode.OK,
          true,
          "Portal maintenance updated successfully.",
          { window: serializeMaintenanceWindow(updated) },
          req,
          res,
        );
      }

      case "DELETE_MAINTENANCE": {
        const deleted = await prisma.httpMaintenanceWindow.delete({
          where: { id: payload.id },
        });

        return send_response(
          HttpStatusCode.OK,
          true,
          "Portal maintenance deleted successfully.",
          { window: serializeMaintenanceWindow(deleted) },
          req,
          res,
        );
      }

      default:
        return send_response(
          HttpStatusCode.BAD_REQUEST,
          false,
          "Action must be CREATE, UPDATE, DELETE, MAINTENANCE, UPDATE_MAINTENANCE, or DELETE_MAINTENANCE.",
          null,
          req,
          res,
        );
    }

    return send_response(
      statusCode,
      true,
      successMessage,
      { portal },
      req,
      res,
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        return send_response(
          HttpStatusCode.CONFLICT,
          false,
          "A portal with this URL already exists.",
          null,
          req,
          res,
        );
      }
      if (err.code === "P2025") {
        return send_response(
          HttpStatusCode.NOT_FOUND,
          false,
          "Portal or maintenance window not found.",
          null,
          req,
          res,
        );
      }
    }

    console.error("ADMIN MANAGE PORTALS: ", err);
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
