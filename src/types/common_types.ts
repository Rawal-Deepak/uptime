export type MonitorUptimeStatus =
  | "OPERATIONAL"
  | "DOWN"
  | "MAINTENANCE";

export interface CommonConfig {
  intervalMs: number;
  timeoutMs: number;
  jobTimeoutMs: number;
  maxConcurrency: number;
  aggregationIntervalMs: number;
}

export interface ApiCommonConfig extends CommonConfig {
  baseUrl: string;
  apiKey: string;
  staleDataMessage: string;
}

export interface UptimeBoardConfig {
  barCount: number;
}

export interface LogsSyncConfig {
  enabled: boolean;
  baseUrl: string;
  path: string;
  apiKey: string;
  apiKeyHeader: string;
  intervalMs: number;
  bucketIntervalMs: number;
  timeoutMs: number;
  jobTimeoutMs: number;
  backfillMaxHours: number;
}
