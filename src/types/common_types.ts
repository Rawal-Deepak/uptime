export type MonitorUptimeStatus =
  | "OPERATIONAL"
  | "DEGRADED"
  | "DOWN"
  | "TIMEOUT"
  | "NETWORK_ERROR"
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
}
