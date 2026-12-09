import type { MonitorUptimeStatus } from "./common_types";

export type HttpMethod = "GET" | "POST";

export interface ApiEndpointConfig {
  endpoint: string;
  name: string;
  method: HttpMethod;
  description?: string;
  queryParams?: Record<string, string | number | boolean>;
  requestBody?: unknown;
  expectedBodyContains?: string;
  degradedThresholdMs: number;
  timeoutMs?: number;
  isActive: boolean;
}

export interface ApiRequestResult {
  endpoint: string;

  statusCode: number | null;
  responseTimeMs: number;
  isSuccess: boolean;
  status: MonitorUptimeStatus;
  contentType: string | null;

  errorMessage: string | null;

  scheduledAt: Date;
  checkedAt: Date;
  completedAt: Date;
}

export interface ApiDailyAggregationRow {
  endpoint: string;
  date: Date;
  status: MonitorUptimeStatus;
  totalChecks: number;
  operationalCount: number;
  degradedCount: number;
  downCount: number;
  timeoutCount: number;
  networkErrorCount: number;
  successCount: number;
  uptimePercentage: number;
  avgResponseTimeMs: number;
  minResponseTimeMs: number;
  maxResponseTimeMs: number;
  p95ResponseTimeMs: number;
}
