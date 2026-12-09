import { Router } from "express";
import { api_router } from "./main/api_routes.ts";
import { http_router } from "./main/http_routes.ts";

/** Mounts all versioned application routes under `/api/v1`. */
export const main_router = Router();

main_router.use("/http-portals", http_router);
main_router.use("/api-service", api_router);

