import { defineConfig } from "drizzle-kit";
import path from "node:path";

const localSqlite =
  Boolean(process.env.LOCAL_DB_PATH) && process.env.NODE_ENV !== "production";

if (!localSqlite && !process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

const config = localSqlite
  ? defineConfig({
      schema: "./src/schema/sqlite.ts",
      out: "./drizzle",
      dialect: "sqlite",
      dbCredentials: {
        url: `file:${path.resolve(process.env.LOCAL_DB_PATH!).replace(/\\/g, "/")}`,
      },
    })
  : defineConfig({
      schema: "./src/schema/transcripts.ts",
      out: "./drizzle-postgres",
      dialect: "postgresql",
      dbCredentials: {
        url: process.env.DATABASE_URL,
      },
    });

export default config;
