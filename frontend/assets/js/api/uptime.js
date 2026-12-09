import { apiGet } from "./client.js";

/** Fetches 90/60/30-day HTTP portal uptime history from the backend. */
export function fetchHttpUptime(signal) {
  return apiGet("/api/v1/http-portals/uptime", { signal });
}

/** Fetches paginated 90/60/30-day API service uptime history from the backend. */
export function fetchApiUptime({ limit, cursor, search } = {}, signal) {
  return apiGet("/api/v1/api-service/uptime", {
    params: { limit, cursor, search },
    signal,
  });
}
