import type { Server } from "node:http";
import path from "node:path";
import cors from "cors";
import express, { type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { startWorkers } from "./server.ts";
import { admin_router } from "./src/routes/admin_router.ts";
import { main_router } from "./src/routes/main_router.ts";
import { createLogger } from "./src/utils/helpers.ts";
import { send_response } from "./src/utils/response.ts";
import { HttpStatusCode } from "./src/utils/status_codes.ts";

const log = createLogger("SYSTEM");

const PORT = Number.parseInt(process.env["PORT"] ?? "4000", 10);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`Invalid PORT: ${process.env["PORT"]}`);
}

const FRONTEND_DIR = path.resolve(process.cwd(), "frontend");
const INDEX_HTML_PATH = path.join(FRONTEND_DIR, "index.html");
const LOGIN_HTML_PATH = path.join(FRONTEND_DIR, "pages", "login.html");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const corsOrigin = process.env["CORS_ORIGIN"];
app.use(
  cors(
    corsOrigin
      ? {
          origin: corsOrigin
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          credentials: true,
        }
      : { origin: true, credentials: true },
  ),
);
app.use(express.json());

app.use(express.static(FRONTEND_DIR));
app.use(cookieParser());

app.get("/", (_req: Request, res: Response) => {
  res.sendFile(INDEX_HTML_PATH);
});

app.get("/login", (_req: Request, res: Response) => {
  res.sendFile(LOGIN_HTML_PATH);
});

let server: Server | undefined;

const workers = startWorkers({
  onBeforeShutdown: async () => {
    if (!server) return;
    const activeServer = server;
    await new Promise<void>((resolve) => {
      activeServer.close(() => resolve());
      activeServer.closeIdleConnections?.();
    });
  },
});

app.use("/api/v1", main_router);
app.use("/api/v1/admin", admin_router);

app.use((req: Request, res: Response) => {
  if (req.path === "/api" || req.path.startsWith("/api/")) {
    send_response(
      HttpStatusCode.NOT_FOUND,
      false,
      "Route not found.",
      null,
      req,
      res,
    );
    return;
  }

  if (
    req.method === "GET" &&
    req.path !== "/health" &&
    req.path !== "/login" &&
    !path.extname(req.path) &&
    req.accepts("html")
  ) {
    res.sendFile(INDEX_HTML_PATH);
    return;
  }

  res.status(404).send("Not Found");
});

server = app.listen(PORT, () => {
  log.info("Express server listening", {
    port: PORT,
    url: `http://localhost:${PORT}`,
  });
});

server.requestTimeout = 30_000;
server.keepAliveTimeout = 65_000;

server.on("error", (err) => {
  log.error("Express server error", { error: err.message });
  void workers.shutdown("SERVER_ERROR", 1);
});
