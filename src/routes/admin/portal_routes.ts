import { Router, type Response, type Request } from "express";
import { Prisma, prisma } from "../../../database/src/index.ts";
import { http_portal_schema } from "../../middleware/validation_middleware.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";

export const http_portal_router = Router();

/** GET /api/v1/admin/manage-http/portals */
http_portal_router.get("/portals", async (req: Request, res: Response) => {
  try {
    const portals = await prisma.httpPanel.findMany({
      orderBy: { createdAt: "asc" },
    });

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

    return send_response(
      HttpStatusCode.OK,
      true,
      "Portals fetched successfully.",
      { portals },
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

        const metric = await prisma.httpDailyMetric.upsert({
          where: {
            url_date: {
              url: payload.url,
              date: payload.date,
            },
          },
          update: {
            status: "MAINTENANCE",
          },
          create: {
            url: payload.url,
            date: payload.date,
            status: "MAINTENANCE",
            totalChecks: 0,
            operationalCount: 0,
            degradedCount: 0,
            downCount: 0,
            timeoutCount: 0,
            networkErrorCount: 0,
            successCount: 0,
            uptimePercentage: 0,
            avgResponseTimeMs: 0,
            minResponseTimeMs: 0,
            maxResponseTimeMs: 0,
            p95ResponseTimeMs: 0,
          },
        });

        return send_response(
          HttpStatusCode.OK,
          true,
          "Portal maintenance scheduled successfully.",
          { metric },
          req,
          res,
        );
      }

      default:
        return send_response(
          HttpStatusCode.BAD_REQUEST,
          false,
          "Action must be CREATE, UPDATE, DELETE, or MAINTENANCE.",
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
          "Portal not found.",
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
