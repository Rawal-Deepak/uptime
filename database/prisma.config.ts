import { defineConfig } from "prisma/config";

const host = process.env.DB_HOST || "localhost";
const port = process.env.DB_PORT || "5433";
const user = process.env.DB_USER;
const password = process.env.DB_PASSWORD || "";
const name = process.env.DB_NAME;

if (!user || !name) {
  throw new Error(
    "Missing required database environment variables: DB_USER, DB_NAME"
  );
}

const encoded_password = encodeURIComponent(password);
const database_url = `postgresql://${user}:${encoded_password}@${host}:${port}/${name}?schema=public`;

export default defineConfig({
  schema: "prisma/schema",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: database_url,
  },
});
