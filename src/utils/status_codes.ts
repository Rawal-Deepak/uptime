export enum HttpStatusCode {
  OK = 200,
  CREATED = 201,
  ACCEPTED = 202,
  NO_CONTENT = 204,
  PARTIAL_CONTENT = 206,
  ALREADY_REPORTED = 208,

  BAD_REQUEST = 400,
  UNAUTHORIZED = 401,
  PAYMENT_REQUIRED = 402,
  FORBIDDEN = 403,
  NOT_FOUND = 404,
  METHOD_NOT_ALLOWED = 405,
  NOT_ACCEPTABLE = 406,
  CONFLICT = 409,
  UNPROCESSABLE_ENTITY = 422,
  UPGRADE_REQUIRED = 426,
  PRECONDITION_REQUIRED = 428,
  TOO_MANY_REQUESTS = 429,
  REQUEST_HEADER_FIELDS_TOO_LARGE = 431,
  UNAVAILABLE_FOR_LEGAL_REASONS = 451,

  INTERNAL_SERVER_ERROR = 500,
  NOT_IMPLEMENTED = 501,
  BAD_GATEWAY = 502,
  SERVICE_UNAVAILABLE = 503,
}

export const HttpStatusMessage: Record<HttpStatusCode, string> = {
  [HttpStatusCode.OK]: "OK — request succeeded",
  [HttpStatusCode.CREATED]: "Created — resource was successfully created",
  [HttpStatusCode.ACCEPTED]:
    "Accepted — request accepted but not yet processed",
  [HttpStatusCode.NO_CONTENT]: "No Content — success with no response body",
  [HttpStatusCode.PARTIAL_CONTENT]:
    "Partial Content — partial resource returned (range request)",
  [HttpStatusCode.ALREADY_REPORTED]:
    "Already Reported — members already enumerated (WebDAV)",

  [HttpStatusCode.BAD_REQUEST]:
    "Bad Request — server cannot process due to client error",
  [HttpStatusCode.UNAUTHORIZED]: "Unauthorized — authentication is required",
  [HttpStatusCode.PAYMENT_REQUIRED]:
    "Payment Required — reserved for future use",
  [HttpStatusCode.FORBIDDEN]:
    "Forbidden — server refuses to authorize the request",
  [HttpStatusCode.NOT_FOUND]: "Not Found — requested resource does not exist",
  [HttpStatusCode.METHOD_NOT_ALLOWED]:
    "Method Not Allowed — HTTP method not supported for this resource",
  [HttpStatusCode.NOT_ACCEPTABLE]:
    "Not Acceptable — no content matching Accept headers",
  [HttpStatusCode.CONFLICT]: "Conflict — resource already exists",

  [HttpStatusCode.UNPROCESSABLE_ENTITY]:
    "Unprocessable Entity — request is well-formed but semantically invalid",
  [HttpStatusCode.UPGRADE_REQUIRED]:
    "Upgrade Required — client must switch to a different protocol",
  [HttpStatusCode.PRECONDITION_REQUIRED]:
    "Precondition Required — request must be conditional",
  [HttpStatusCode.TOO_MANY_REQUESTS]: "Too Many Requests — rate limit exceeded",
  [HttpStatusCode.REQUEST_HEADER_FIELDS_TOO_LARGE]:
    "Request Header Fields Too Large — headers exceed server limits",
  [HttpStatusCode.UNAVAILABLE_FOR_LEGAL_REASONS]:
    "Unavailable For Legal Reasons — blocked for legal reasons",

  [HttpStatusCode.INTERNAL_SERVER_ERROR]:
    "Internal Server Error — unexpected server-side failure",
  [HttpStatusCode.NOT_IMPLEMENTED]:
    "Not Implemented — server does not support the request method",
  [HttpStatusCode.BAD_GATEWAY]:
    "Bad Gateway — invalid response from upstream server",
  [HttpStatusCode.SERVICE_UNAVAILABLE]:
    "Service Unavailable — server is temporarily overloaded or down",
};
