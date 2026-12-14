import { z } from "zod";

const shared_monitor_fields = {
  description: z
    .string()
    .trim()
    .transform((val) => val || null)
    .nullable()
    .optional()
    .default(null),
  degraded_threshold_ms: z
    .number({ message: "degraded_threshold_ms must be a positive integer." })
    .int("degraded_threshold_ms must be a positive integer.")
    .min(1, "degraded_threshold_ms must be a positive integer.")
    .optional()
    .default(3000),
  timeout_ms: z
    .number({ message: "timeout_ms must be an integer >= 500 or null." })
    .int("timeout_ms must be an integer >= 500 or null.")
    .min(500, "timeout_ms must be an integer >= 500 or null.")
    .nullable()
    .optional()
    .default(null),
  isActive: z
    .boolean({ message: "isActive must be a boolean." })
    .optional()
    .default(true),
};

const portal_fields = {
  name: z
    .string({ message: "Portal name is required." })
    .trim()
    .min(1, "Portal name is required."),
  url: z
    .string({ message: "A valid http/https portal URL is required." })
    .trim()
    .url("A valid http/https portal URL is required.")
    .refine(
      (val) => val.startsWith("http://") || val.startsWith("https://"),
      "A valid http/https portal URL is required.",
    ),
  ...shared_monitor_fields,
};

const portal_id_field = z
  .string({ message: "id is required" })
  .trim()
  .min(1, "id is required");

const iso_date_field = z
  .string({ message: "Maintenance date is required." })
  .trim()
  .min(1, "Maintenance date is required.")
  .transform((raw, ctx) => {
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (dateOnlyMatch) {
      const parsed = new Date(`${raw}T00:00:00.000Z`);
      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== raw
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Date must be a valid ISO date (YYYY-MM-DD).",
        });
        return z.NEVER;
      }
      return parsed;
    }

    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Date must be a valid ISO date.",
      });
      return z.NEVER;
    }

    return new Date(
      Date.UTC(
        parsed.getUTCFullYear(),
        parsed.getUTCMonth(),
        parsed.getUTCDate(),
      ),
    );
  });

const maintenance_title_field = z
  .string()
  .trim()
  .max(200, "Maintenance reason must be 200 characters or fewer.")
  .transform((val) => val || null)
  .nullable()
  .optional()
  .default(null);

const iso_datetime_field = z
  .string({ message: "Date and time are required." })
  .trim()
  .min(1, "Date and time are required.")
  .transform((raw, ctx) => {
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if (dateOnlyMatch) {
      const parsed = new Date(`${raw}T00:00:00+05:30`);
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Invalid date & time value.",
        });
        return z.NEVER;
      }
      return parsed;
    }

    const normalized = raw.includes(" ") && !raw.includes("T")
      ? raw.replace(" ", "T")
      : raw;
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized);
    const parsed = new Date(hasTimezone ? normalized : `${normalized}+05:30`);

    if (Number.isNaN(parsed.getTime())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Date and time must be a valid ISO datetime.",
      });
      return z.NEVER;
    }

    return parsed;
  });

function validateMaintenanceRange(
  data: {
    action: string;
    date?: Date;
    startAt?: Date;
    endAt?: Date;
  },
  ctx: z.RefinementCtx,
): void {
  if (data.action === "MAINTENANCE") {
    const hasStart = data.startAt !== undefined;
    const hasEnd = data.endAt !== undefined;
    if ((hasStart || hasEnd) && !(hasStart && hasEnd)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasStart ? "endAt" : "startAt"],
        message: "Both startAt and endAt are required.",
      });
      return;
    }
    if (!hasStart && !hasEnd && !data.date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["startAt"],
        message: "Maintenance startAt and endAt (or date) are required.",
      });
      return;
    }
  }

  if (
    (data.action === "MAINTENANCE" || data.action === "UPDATE_MAINTENANCE") &&
    data.startAt &&
    data.endAt &&
    data.endAt.getTime() <= data.startAt.getTime()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endAt"],
      message: "Maintenance end date & time must be after start date & time.",
    });
  }
}

export const http_portal_schema = z
  .discriminatedUnion(
    "action",
    [
      z.object({
        action: z.literal("CREATE"),
        ...portal_fields,
      }),
      z.object({
        action: z.literal("UPDATE"),
        id: portal_id_field,
        ...portal_fields,
      }),
      z.object({
        action: z.literal("DELETE"),
        id: portal_id_field,
      }),
      z.object({
        action: z.literal("MAINTENANCE"),
        url: portal_fields.url,
        date: iso_date_field.optional(),
        startAt: iso_datetime_field.optional(),
        endAt: iso_datetime_field.optional(),
        title: maintenance_title_field,
      }),
      z.object({
        action: z.literal("UPDATE_MAINTENANCE"),
        id: portal_id_field,
        startAt: iso_datetime_field,
        endAt: iso_datetime_field,
        title: maintenance_title_field,
      }),
      z.object({
        action: z.literal("DELETE_MAINTENANCE"),
        id: portal_id_field,
      }),
    ],
    {
      message:
        "Action must be CREATE, UPDATE, DELETE, MAINTENANCE, UPDATE_MAINTENANCE, or DELETE_MAINTENANCE.",
    },
  )
  .superRefine(validateMaintenanceRange);

const json_object_field = z
  .record(z.string(), z.unknown())
  .nullable()
  .optional()
  .default(null);

function isValidApiEndpoint(val: string): boolean {
  if (val.startsWith("/")) {
    return !val.startsWith("//") && !/\s/.test(val);
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const api_fields = {
  name: z
    .string({ message: "API name is required." })
    .trim()
    .min(1, "API name is required."),
  endpoint: z
    .string({ message: "API endpoint path or http/https URL is required." })
    .trim()
    .min(1, "API endpoint path or http/https URL is required.")
    .refine(
      isValidApiEndpoint,
      "API endpoint must start with '/' or be a valid http/https URL.",
    ),
  method: z
    .enum(["GET", "POST"])
    .optional()
    .default("GET"),
  query_params: json_object_field,
  request_body: z.unknown().nullable().optional().default(null),
  expected_body_contains: z
    .string()
    .trim()
    .transform((val) => val || null)
    .nullable()
    .optional()
    .default(null),
  ...shared_monitor_fields,
};

export const api_endpoint_schema = z
  .discriminatedUnion(
    "action",
    [
      z.object({
        action: z.literal("CREATE"),
        ...api_fields,
      }),
      z.object({
        action: z.literal("UPDATE"),
        id: portal_id_field,
        ...api_fields,
      }),
      z.object({
        action: z.literal("DELETE"),
        id: portal_id_field,
      }),
      z.object({
        action: z.literal("MAINTENANCE"),
        endpoint: api_fields.endpoint,
        date: iso_date_field.optional(),
        startAt: iso_datetime_field.optional(),
        endAt: iso_datetime_field.optional(),
        title: maintenance_title_field,
      }),
      z.object({
        action: z.literal("UPDATE_MAINTENANCE"),
        id: portal_id_field,
        startAt: iso_datetime_field,
        endAt: iso_datetime_field,
        title: maintenance_title_field,
      }),
      z.object({
        action: z.literal("DELETE_MAINTENANCE"),
        id: portal_id_field,
      }),
    ],
    {
      message:
        "Action must be CREATE, UPDATE, DELETE, MAINTENANCE, UPDATE_MAINTENANCE, or DELETE_MAINTENANCE.",
    },
  )
  .superRefine(validateMaintenanceRange);
