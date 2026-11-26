import { createClient } from "@libsql/client";
import path from "node:path";
import { drizzle as drizzleLibsql } from "drizzle-orm/libsql";
import { drizzle as drizzlePostgres } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as postgresSchema from "./schema";
import * as sqliteSchema from "./schema/sqlite";

const { Pool } = pg;

export const usingSqlite =
  process.env.NODE_ENV !== "production" && Boolean(process.env.LOCAL_DB_PATH);

let database:
  | ReturnType<typeof drizzleLibsql<typeof sqliteSchema>>
  | ReturnType<typeof drizzlePostgres<typeof postgresSchema>>;

export let pool: InstanceType<typeof Pool> | null = null;

if (usingSqlite) {
  const databasePath = path.resolve(process.env.LOCAL_DB_PATH!);
  const databaseUrl = `file:${databasePath.replace(/\\/g, "/")}`;
  const connection = createClient({ url: databaseUrl });
  await connection.execute("PRAGMA foreign_keys = ON");
  const sqliteDatabase = drizzleLibsql(connection, { schema: sqliteSchema });
  database = sqliteDatabase;
} else {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL must be set. Did you forget to provision a database?",
    );
  }
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  database = drizzlePostgres(pool, { schema: postgresSchema });
}

// The API uses the shared Drizzle query surface. Runtime schema and driver selection
// happen together above; PostgreSQL-only operations must stay behind usingSqlite checks.
export const db = database as unknown as ReturnType<
  typeof drizzlePostgres<typeof postgresSchema>
>;

export const userRolesTable = (
  usingSqlite ? sqliteSchema.userRolesTable : postgresSchema.userRolesTable
) as typeof postgresSchema.userRolesTable;
export const transcriptServicesTable = (
  usingSqlite
    ? sqliteSchema.transcriptServicesTable
    : postgresSchema.transcriptServicesTable
) as typeof postgresSchema.transcriptServicesTable;
export const deliveryRatesTable = (
  usingSqlite
    ? sqliteSchema.deliveryRatesTable
    : postgresSchema.deliveryRatesTable
) as typeof postgresSchema.deliveryRatesTable;
export const transcriptRequestsTable = (
  usingSqlite
    ? sqliteSchema.transcriptRequestsTable
    : postgresSchema.transcriptRequestsTable
) as typeof postgresSchema.transcriptRequestsTable;
export const requestStatusHistoryTable = (
  usingSqlite
    ? sqliteSchema.requestStatusHistoryTable
    : postgresSchema.requestStatusHistoryTable
) as typeof postgresSchema.requestStatusHistoryTable;
export const uploadedDocumentsTable = (
  usingSqlite
    ? sqliteSchema.uploadedDocumentsTable
    : postgresSchema.uploadedDocumentsTable
) as typeof postgresSchema.uploadedDocumentsTable;
export const transcriptPaymentsTable = (
  usingSqlite
    ? sqliteSchema.transcriptPaymentsTable
    : postgresSchema.transcriptPaymentsTable
) as typeof postgresSchema.transcriptPaymentsTable;

type LockableQuery = {
  for: (strength: "update") => unknown;
};

export function lockRowsForUpdate<T extends LockableQuery>(query: T): T {
  if (!usingSqlite) query.for("update");
  return query;
}

export type {
  InsertTranscriptRequest,
  TranscriptRequestRecord,
} from "./schema";
