import type { UptimeBoardConfig } from "../types/common_types.ts";
import { clampInt } from "../utils/helpers.ts";

export const DEFAULT_UPTIME_BAR_COUNT = 72;
export const MIN_UPTIME_BAR_COUNT = 12;
export const MAX_UPTIME_BAR_COUNT = 288;

/** Shared uptime board configuration parsed from environment variables. */
export const UPTIME_CONFIG: UptimeBoardConfig = {
  barCount: clampInt(
    process.env["UPTIME_BAR_COUNT"],
    DEFAULT_UPTIME_BAR_COUNT,
    MIN_UPTIME_BAR_COUNT,
    MAX_UPTIME_BAR_COUNT,
  ),
};
