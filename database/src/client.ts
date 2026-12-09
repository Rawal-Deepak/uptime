import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "./generated/prisma/client.ts";

const global_for_prisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  name: string;
}

/** Reads PostgreSQL connection settings from environment variables. */
function get_db_config(): DbConfig {
  const host = process.env["DB_HOST"];
  const port = process.env["DB_PORT"];
  const user = process.env["DB_USER"];
  const password = process.env["DB_PASSWORD"];
  const name = process.env["DB_NAME"];

  if (!host || !user || !name) {
    throw new Error(
      "Missing required database environment variables: DB_HOST, DB_USER, DB_NAME"
    );
  }

  return {
    host,
    port: parseInt(port ?? "5433", 10),
    user,
    password: password ?? "",
    name,
  };
}

/** Builds a PostgreSQL connection URI from a DbConfig. */
function build_connection_string(config: DbConfig): string {
  const encoded_password = encodeURIComponent(config.password);
  return `postgresql://${config.user}:${encoded_password}@${config.host}:${config.port}/${config.name}?schema=public`;
}

/** Creates a pg connection pool configured from environment variables. */
function create_pg_pool(): Pool {
  const config = get_db_config();
  const connection_string = build_connection_string(config);

  const pool = new Pool({
    connectionString: connection_string,
    max: parseInt(process.env["PRISMA_POOL_MAX"] ?? "20", 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  pool.on("error", (error) => {
    console.error("[DB_POOL] Unexpected idle PostgreSQL client error:", error);
  });

  return pool;
}

/** Creates a PrismaClient backed by the pg driver adapter. */
function create_prisma_client(pool?: Pool): PrismaClient {
  const adapter = new PrismaPg(pool ?? create_pg_pool());

  return new PrismaClient({
    adapter,
    log:
      process.env["NODE_ENV"] === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma: PrismaClient =
  global_for_prisma.prisma ?? create_prisma_client();

if (process.env["NODE_ENV"] !== "production") {
  global_for_prisma.prisma = prisma;
}

/** Closes the singleton Prisma client connection. */
export async function disconnect_prisma(): Promise<void> {
  await prisma.$disconnect();
}

/** Verifies PostgreSQL connectivity with a lightweight SELECT 1 query. */
export async function health_check(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export { get_db_config, build_connection_string, create_pg_pool, create_prisma_client };
