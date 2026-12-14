import { disconnect_prisma } from "./database/src/index.ts";
import { createLogger } from "./src/utils/helpers.ts";
import { startApiDailyAggregator } from "./src/worker/aggregators/api_daily_aggregator.ts";
import { startHttpDailyAggregator } from "./src/worker/aggregators/http_daily_aggregator.ts";
import { startApiWorker } from "./src/worker/api_worker.ts";
// import { startCleanupWorker } from "./src/worker/cleanup_worker.ts";
import { startHttpWorker } from "./src/worker/http_worker.ts";
import { startLogsSyncWorker } from "./src/worker/logs_sync_worker.ts";

const log = createLogger("SYSTEM");
const AGGREGATOR_BACKFILL_DAYS = 2;

function initRuntimeHandles() {
  const httpAggregator = startHttpDailyAggregator(AGGREGATOR_BACKFILL_DAYS);
  const httpWorker = startHttpWorker(async () => {
    await httpAggregator.runBackfill();
  });

  const apiAggregator = startApiDailyAggregator(AGGREGATOR_BACKFILL_DAYS);
  const apiWorker = startApiWorker(async () => {
    await apiAggregator.runBackfill();
  });

  const logsSyncWorker = startLogsSyncWorker();

  // Cleanup worker disabled for now until retention/cleanup requirements are finalized.
  // const cleanupWorker = startCleanupWorker();

  return {
    httpAggregator,
    httpWorker,
    apiAggregator,
    apiWorker,
    logsSyncWorker,
    // cleanupWorker,
  };
}

type RuntimeHandles = ReturnType<typeof initRuntimeHandles>;

type StartWorkersOptions = {
  onBeforeShutdown?: () => Promise<void>;
};

function createShutdownHandler(
  handles: RuntimeHandles,
  onBeforeShutdown?: () => Promise<void>
) {
  let shuttingDown = false;

  return async function shutdown(signal: string, code: number = 0): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    log.info("Shutting down", { signal });

    if (onBeforeShutdown) {
      try {
        await onBeforeShutdown();
      } catch (err) {
        log.error("Error during pre-shutdown hook", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    await Promise.all([
      handles.httpWorker.stop(),
      handles.apiWorker.stop(),
      handles.logsSyncWorker.stop(),
    ]);
    await Promise.all([
      handles.httpAggregator.stop(),
      handles.apiAggregator.stop(),
      // handles.cleanupWorker.stop(),
    ]);
    await disconnect_prisma();
    process.exit(code);
  };
}

function registerProcessHandlers(
  shutdown: (signal: string, code?: number) => Promise<void>
): void {
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    log.error("Unhandled rejection", {
      error: reason instanceof Error ? reason.message : String(reason),
    });
  });
  process.on("uncaughtException", (err) => {
    log.error("Uncaught exception", { error: err.message });
    void shutdown("UNCAUGHT_EXCEPTION", 1);
  });
}

/** Starts all monitoring workers, daily aggregators, cleanup worker, and shutdown handlers. */
export function startWorkers(options?: StartWorkersOptions) {
  const handles = initRuntimeHandles();
  const shutdown = createShutdownHandler(handles, options?.onBeforeShutdown);
  registerProcessHandlers(shutdown);

  log.info("Monitoring workers started");

  return {
    ...handles,
    shutdown,
    getStatus: () => ({
      workers: {
        http: handles.httpWorker.getStatus(),
        api: handles.apiWorker.getStatus(),
        logsSync: handles.logsSyncWorker.getStatus(),
      },
      aggregators: {
        http: handles.httpAggregator.getStatus(),
        api: handles.apiAggregator.getStatus(),
      },
      // cleanup: handles.cleanupWorker.getStatus(),
    }),
  };
}
