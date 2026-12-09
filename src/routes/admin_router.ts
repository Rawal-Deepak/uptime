import { Router } from "express";
import { admin_auth_router } from "./admin/auth_routes.ts";
import { api_management_router } from "./admin/api_management_routes.ts";
import { http_portal_router } from "./admin/portal_routes.ts";
import { requireAdminAuth } from "../middleware/auth_middleware.ts";

/** Mounts all versioned application routes under `/api/v1/admin`. */
export const admin_router = Router();

admin_router.use("/auth", admin_auth_router);
admin_router.use("/manage-http", requireAdminAuth, http_portal_router);
admin_router.use("/manage-api", requireAdminAuth, api_management_router);
