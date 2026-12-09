/**
 * Prisma CLI wrapper for Prisma 7.
 * Database URL is configured in database/prisma.config.ts.
 *
 * Usage: bun run database/scripts/prisma.ts <prisma-command> [args...]
 * Example: bun run database/scripts/prisma.ts migrate dev
 */
import path from "node:path";
import fs from "node:fs/promises";

const args = process.argv.slice(2);

if (args.length === 0) {
  console.error("Usage: bun run database/scripts/prisma.ts <prisma-command> [args...]");
  process.exit(1);
}

// Ensure required env vars are set (not needed for generate — no DB connection)
if (args[0] !== "generate" && (!process.env["DB_USER"] || !process.env["DB_NAME"])) {
  console.error(
    "Missing required database environment variables: DB_USER, DB_NAME"
  );
  process.exit(1);
}

const db_root = path.resolve(import.meta.dir, "..");
const repo_root = path.resolve(db_root, "..");

const proc = Bun.spawn(["bun", "x", "prisma", ...args], {
  env: process.env,
  stdio: ["inherit", "inherit", "inherit"],
  cwd: db_root,
});

const exit_code = await proc.exited;

// Ensure PostgreSQL WASM runtime files are present if a local @prisma/client is created inside database/.
if (exit_code === 0 && args[0] === "generate") {
  const local_client = path.join(db_root, "node_modules/@prisma/client");
  const root_runtime = path.join(repo_root, "node_modules/@prisma/client/runtime");

  const local_exists = await fs.exists(local_client);
  const root_exists = await fs.exists(root_runtime);

  if (local_exists && root_exists) {
    const local_runtime = path.join(local_client, "runtime");
    await fs.mkdir(local_runtime, { recursive: true });
    const files = await fs.readdir(root_runtime);
    const pg_files = files.filter((f) => f.includes("postgresql"));

    for (const file of pg_files) {
      await fs.copyFile(
        path.join(root_runtime, file),
        path.join(local_runtime, file)
      );
    }
    console.log(
      `Copied ${pg_files.length} PostgreSQL runtime files to local @prisma/client`
    );
  }
}

process.exit(exit_code);
