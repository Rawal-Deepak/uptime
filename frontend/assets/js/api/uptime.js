import { apiGet } from "./client.js";

/** Fetches duration-bucketed HTTP portal uptime history from the backend. */
export function fetchHttpUptime({ duration } = {}, signal) {
  return apiGet("/api/v1/http-portals/uptime", {
    params: { duration },
    signal,
  });
}

/** Fetches paginated, duration-bucketed API service uptime history from the backend. */
export function fetchApiUptime({ limit, cursor, search, duration } = {}, signal) {
  return apiGet("/api/v1/api-service/uptime", {
    params: { limit, cursor, search, duration },
    signal,
  });
}
