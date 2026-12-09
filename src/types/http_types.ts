import type { MonitorUptimeStatus } from "./common_types";

export interface HttpPanelConfig {
  key: string;
  name: string;
  url: string;
  description?: string;
  degradedThresholdMs: number;
  timeoutMs?: number;
  isActive?: boolean;
}

export interface HttpResponseResult {
  url: string;

  statusCode: number | null;
  responseTimeMs: number;

  isSuccess: boolean;
  status: MonitorUptimeStatus;

  errorMessage: string | null;

  scheduledAt: Date;
  checkedAt: Date;
  completedAt: Date;
}

export interface HttpDailyAggregationRow {
  url: string;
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
