import { Router, type Response, type Request } from "express";
import { Prisma, prisma } from "../../../database/src/index.ts";
import { api_endpoint_schema } from "../../middleware/validation_middleware.ts";
import { clampInt } from "../../utils/helpers.ts";
import {
  fetchAdminMaintenanceSummaries,
  resolveMaintenanceRangeFromInput,
  serializeMaintenanceWindow,
} from "../../utils/maintenance.ts";
import { send_response } from "../../utils/response.ts";
import { HttpStatusCode } from "../../utils/status_codes.ts";

const DEFAULT_REQUEST_LOGS_LIMIT = 50;
const MAX_REQUEST_LOGS_LIMIT = 200;

export const api_management_router = Router();

function toPrismaJsonValue(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === null || value === undefined) {
    return Prisma.JsonNull;
  }
  return value as Prisma.InputJsonValue;
}

/** GET /api/v1/admin/manage-api/apis */
api_management_router.get("/apis", async (req: Request, res: Response) => {
  try {
    const [apis, maintenanceSummaries] = await Promise.all([
      prisma.apiEndpoint.findMany({
        orderBy: { createdAt: "asc" },
      }),
      fetchAdminMaintenanceSummaries("api"),
    ]);

    if (apis.length === 0) {
      return send_response(
        HttpStatusCode.OK,
        true,
        "APIs not found yet.",
        { apis: [] },
        req,
        res,
      );
    }

    const enrichedApis = apis.map((api) => {
      const summary = maintenanceSummaries.get(api.endpoint);
      return {
        ...api,
        activeMaintenance: summary?.activeMaintenance ?? null,
        upcomingMaintenanceCount: summary?.upcomingCount ?? 0,
        nextUpcomingMaintenance: summary?.nextUpcoming ?? null,
      };
    });

    return send_response(
      HttpStatusCode.OK,
      true,
      "APIs fetched successfully.",
      { apis: enrichedApis },
      req,
      res,
    );
  } catch (err) {
    console.error("ADMIN GET APIS: ", err);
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

/** GET /api/v1/admin/manage-api/apis/maintenance */
api_management_router.get(
  "/apis/maintenance",
  async (req: Request, res: Response) => {
    try {
      const endpoint =
        typeof req.query["endpoint"] === "string"
          ? req.query["endpoint"].trim()
          : "";

      if (!endpoint) {
        return send_response(
          HttpStatusCode.BAD_REQUEST,
          false,
          "Query parameter 'endpoint' is required.",
          null,
          req,
          res,
        );
      }

      const rows = await prisma.apiMaintenanceWindow.findMany({
        where: { endpoint },
        orderBy: [{ startAt: "desc" }],
      });

      const now = new Date();
      return send_response(
        HttpStatusCode.OK,
        true,
        "API maintenance windows fetched successfully.",
        {
          endpoint,
          windows: rows.map((row) => serializeMaintenanceWindow(row, now)),
        },
        req,
        res,
      );
    } catch (err) {
      console.error("ADMIN GET API MAINTENANCE: ", err);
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

/** GET /api/v1/admin/manage-api/apis/requests */
api_management_router.get(
  "/apis/requests",
  async (req: Request, res: Response) => {
    try {
      const endpoint =
        typeof req.query["endpoint"] === "string"
          ? req.query["endpoint"].trim()
          : "";

      if (!endpoint) {
        return send_response(
          HttpStatusCode.BAD_REQUEST,
          false,
          "Query parameter 'endpoint' is required.",
          null,
          req,
          res,
        );
      }

      const limit = clampInt(
        req.query["limit"],
        DEFAULT_REQUEST_LOGS_LIMIT,
        1,
        MAX_REQUEST_LOGS_LIMIT,
      );
      const errorsOnly = req.query["errorsOnly"] === "true";

      const requests = await prisma.apiRequest.findMany({
        where: {
          endpoint,
          ...(errorsOnly ? { isSuccess: false } : {}),
        },
        orderBy: [{ checkedAt: "desc" }, { createdAt: "desc" }],
        take: limit,
        select: {
          id: true,
          endpoint: true,
          statusCode: true,
          responseTimeMs: true,
          isSuccess: true,
          status: true,
          contentType: true,
          errorMessage: true,
          scheduledAt: true,
          checkedAt: true,
          completedAt: true,
        },
      });

      return send_response(
        HttpStatusCode.OK,
        true,
        "API request logs fetched successfully.",
        { endpoint, requests },
        req,
        res,
      );
    } catch (err) {
      console.error("ADMIN GET API REQUESTS: ", err);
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

/** POST /api/v1/admin/manage-api/apis */
api_management_router.post("/apis", async (req: Request, res: Response) => {
  try {
    const parsed = api_endpoint_schema.safeParse(req.body);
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
    let api;
    let statusCode = HttpStatusCode.OK;
    let successMessage = "API endpoint updated successfully.";

    switch (payload.action) {
      case "CREATE": {
        statusCode = HttpStatusCode.CREATED;
        successMessage = "API endpoint created successfully.";
        api = await prisma.apiEndpoint.create({
          data: {
            name: payload.name,
            endpoint: payload.endpoint,
            method: payload.method,
            description: payload.description,
            queryParams: toPrismaJsonValue(payload.query_params),
            requestBody: toPrismaJsonValue(payload.request_body),
            degradedThresholdMs: payload.degraded_threshold_ms,
            timeoutMs: payload.timeout_ms,
            isActive: payload.isActive,
          },
        });
        break;
      }

      case "UPDATE": {
        api = await prisma.apiEndpoint.update({
          where: { id: payload.id },
          data: {
            name: payload.name,
            endpoint: payload.endpoint,
            method: payload.method,
            description: payload.description,
            queryParams: toPrismaJsonValue(payload.query_params),
            requestBody: toPrismaJsonValue(payload.request_body),
            degradedThresholdMs: payload.degraded_threshold_ms,
            timeoutMs: payload.timeout_ms,
            isActive: payload.isActive,
          },
        });
        break;
      }

      case "DELETE": {
        successMessage = "API endpoint deleted successfully.";
        api = await prisma.apiEndpoint.delete({
          where: { id: payload.id },
        });
        break;
      }

      case "MAINTENANCE": {
        const existingApi = await prisma.apiEndpoint.findUnique({
          where: { endpoint: payload.endpoint },
          select: { id: true, endpoint: true },
        });

        if (!existingApi) {
          return send_response(
            HttpStatusCode.NOT_FOUND,
            false,
            "API endpoint not found.",
            null,
            req,
            res,
          );
        }

        const range = resolveMaintenanceRangeFromInput(payload);
        const created = await prisma.apiMaintenanceWindow.create({
          data: {
            endpoint: payload.endpoint,
            title: range.title,
            startAt: range.startAt,
            endAt: range.endAt,
          },
        });

        return send_response(
          HttpStatusCode.CREATED,
          true,
          "API maintenance scheduled successfully.",
          { window: serializeMaintenanceWindow(created) },
          req,
          res,
        );
      }

      case "UPDATE_MAINTENANCE": {
        const updated = await prisma.apiMaintenanceWindow.update({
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
          "API maintenance updated successfully.",
          { window: serializeMaintenanceWindow(updated) },
          req,
          res,
        );
      }

      case "DELETE_MAINTENANCE": {
        const deleted = await prisma.apiMaintenanceWindow.delete({
          where: { id: payload.id },
        });

        return send_response(
          HttpStatusCode.OK,
          true,
          "API maintenance deleted successfully.",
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

    return send_response(statusCode, true, successMessage, { api }, req, res);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        return send_response(
          HttpStatusCode.CONFLICT,
          false,
          "An API endpoint with this URL already exists.",
          null,
          req,
          res,
        );
      }
      if (err.code === "P2025") {
        return send_response(
          HttpStatusCode.NOT_FOUND,
          false,
          "API endpoint or maintenance window not found.",
          null,
          req,
          res,
        );
      }
    }

    console.error("ADMIN MANAGE APIS: ", err);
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
