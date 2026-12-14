import { prisma } from "../../database/src/index.ts";
import type { UptimeTargetKind } from "./uptime_query.ts";
import { addIstDaysInUtc, startOfIstDayInUtc } from "./helpers.ts";

export type MaintenancePhase = "ACTIVE" | "UPCOMING" | "PAST";

export interface MaintenanceWindowDTO {
  id: string;
  title: string | null;
  startAt: string;
  endAt: string;
  phase: MaintenancePhase;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceSummaryDTO {
  id: string;
  title: string | null;
  startAt: string;
  endAt: string;
}

export interface MaintenanceInterval {
  startMs: number;
  endMs: number;
  title: string | null;
}

export interface RawMaintenanceWindowRow {
  id: string;
  title: string | null;
  startAt: Date;
  endAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** Classifies a maintenance window relative to `now` into ACTIVE, UPCOMING, or PAST. */
export function resolveMaintenancePhase(
  startAt: Date,
  endAt: Date,
  now: Date = new Date(),
): MaintenancePhase {
  const nowMs = now.getTime();
  const startMs = startAt.getTime();
  const endMs = endAt.getTime();
  if (startMs <= nowMs && endMs > nowMs) return "ACTIVE";
  if (startMs > nowMs) return "UPCOMING";
  return "PAST";
}

/** Serializes a DB maintenance row into a JSON-safe DTO with computed phase. */
export function serializeMaintenanceWindow(
  row: RawMaintenanceWindowRow,
  now: Date = new Date(),
): MaintenanceWindowDTO {
  return {
    id: row.id,
    title: row.title ?? null,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    phase: resolveMaintenancePhase(row.startAt, row.endAt, now),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Resolves either explicit `startAt`/`endAt` or legacy `date` into UTC bounds (IST full day). */
export function resolveMaintenanceRangeFromInput(input: {
  startAt?: Date;
  endAt?: Date;
  date?: Date;
  title?: string | null;
}): { startAt: Date; endAt: Date; title: string | null } {
  const title = input.title?.trim() || null;

  if (input.startAt && input.endAt) {
    return { startAt: input.startAt, endAt: input.endAt, title };
  }

  // Legacy date-only fallback: map YYYY-MM-DD (UTC date token) to that IST calendar day.
  const dateKey = input.date!.toISOString().slice(0, 10);
  const istStart = startOfIstDayInUtc(new Date(`${dateKey}T12:00:00.000Z`));
  const istEnd = addIstDaysInUtc(istStart, 1);
  return { startAt: istStart, endAt: istEnd, title };
}

/** Merges overlapping maintenance windows into sorted intervals for bar-overlap checks. */
export function mergeMaintenanceIntervals(
  rows: readonly Pick<RawMaintenanceWindowRow, "startAt" | "endAt" | "title">[],
): MaintenanceInterval[] {
  if (rows.length === 0) return [];

  const sorted = [...rows]
    .map((r) => ({
      startMs: r.startAt.getTime(),
      endMs: r.endAt.getTime(),
      title: r.title?.trim() || null,
    }))
    .filter((r) => r.endMs > r.startMs)
    .sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const merged: MaintenanceInterval[] = [];
  for (const item of sorted) {
    const prev = merged[merged.length - 1];
    if (!prev || item.startMs > prev.endMs) {
      merged.push({ ...item });
      continue;
    }

    prev.endMs = Math.max(prev.endMs, item.endMs);
    if (item.title && item.title !== prev.title) {
      prev.title = prev.title ? `${prev.title} • ${item.title}` : item.title;
    }
  }

  return merged;
}

/** Partitions sorted maintenance rows into the currently active window and upcoming windows. */
export function partitionMaintenanceStatus(
  rows: readonly Pick<RawMaintenanceWindowRow, "id" | "title" | "startAt" | "endAt">[],
  now: Date = new Date(),
): {
  activeMaintenance: MaintenanceSummaryDTO | null;
  upcomingMaintenances: MaintenanceSummaryDTO[];
} {
  const nowMs = now.getTime();
  let activeMaintenance: MaintenanceSummaryDTO | null = null;
  const upcomingMaintenances: MaintenanceSummaryDTO[] = [];

  for (const row of rows) {
    const startMs = row.startAt.getTime();
    const endMs = row.endAt.getTime();
    if (startMs <= nowMs && endMs > nowMs) {
      if (!activeMaintenance || endMs > Date.parse(activeMaintenance.endAt)) {
        activeMaintenance = {
          id: row.id,
          title: row.title ?? null,
          startAt: row.startAt.toISOString(),
          endAt: row.endAt.toISOString(),
        };
      }
    } else if (startMs > nowMs) {
      upcomingMaintenances.push({
        id: row.id,
        title: row.title ?? null,
        startAt: row.startAt.toISOString(),
        endAt: row.endAt.toISOString(),
      });
    }
  }

  upcomingMaintenances.sort(
    (a, b) => Date.parse(a.startAt) - Date.parse(b.startAt),
  );

  return { activeMaintenance, upcomingMaintenances };
}

/** Returns the set of portal URLs or API endpoints currently inside an active maintenance window. */
export async function fetchActiveMaintenanceKeys(
  target: UptimeTargetKind,
  at: Date = new Date(),
): Promise<Set<string>> {
  if (target === "http") {
    const rows = await prisma.httpMaintenanceWindow.findMany({
      where: {
        startAt: { lte: at },
        endAt: { gt: at },
      },
      select: { url: true },
    });
    return new Set(rows.map((r) => r.url));
  }

  const rows = await prisma.apiMaintenanceWindow.findMany({
    where: {
      startAt: { lte: at },
      endAt: { gt: at },
    },
    select: { endpoint: true },
  });
  return new Set(rows.map((r) => r.endpoint));
}

/** Fetches active and upcoming maintenance summaries keyed by portal URL or API endpoint. */
export async function fetchAdminMaintenanceSummaries(
  target: UptimeTargetKind,
  now: Date = new Date(),
): Promise<
  Map<
    string,
    {
      activeMaintenance: MaintenanceSummaryDTO | null;
      upcomingCount: number;
      nextUpcoming: MaintenanceSummaryDTO | null;
    }
  >
> {
  const byKey = new Map<
    string,
    Array<Pick<RawMaintenanceWindowRow, "id" | "title" | "startAt" | "endAt">>
  >();

  if (target === "http") {
    const rows = await prisma.httpMaintenanceWindow.findMany({
      where: { endAt: { gt: now } },
      orderBy: [{ startAt: "asc" }],
      select: { id: true, url: true, title: true, startAt: true, endAt: true },
    });
    for (const row of rows) {
      const list = byKey.get(row.url) ?? [];
      list.push(row);
      byKey.set(row.url, list);
    }
  } else {
    const rows = await prisma.apiMaintenanceWindow.findMany({
      where: { endAt: { gt: now } },
      orderBy: [{ startAt: "asc" }],
      select: {
        id: true,
        endpoint: true,
        title: true,
        startAt: true,
        endAt: true,
      },
    });
    for (const row of rows) {
      const list = byKey.get(row.endpoint) ?? [];
      list.push(row);
      byKey.set(row.endpoint, list);
    }
  }

  const result = new Map<
    string,
    {
      activeMaintenance: MaintenanceSummaryDTO | null;
      upcomingCount: number;
      nextUpcoming: MaintenanceSummaryDTO | null;
    }
  >();

  for (const [key, list] of byKey.entries()) {
    const { activeMaintenance, upcomingMaintenances } =
      partitionMaintenanceStatus(list, now);
    result.set(key, {
      activeMaintenance,
      upcomingCount: upcomingMaintenances.length,
      nextUpcoming: upcomingMaintenances[0] ?? null,
    });
  }

  return result;
}
