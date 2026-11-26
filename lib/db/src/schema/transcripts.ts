import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const transcriptTypeEnum = pgEnum("transcript_type", [
  "academic",
  "english_proficiency",
  "foreign_transcript",
  "attestation",
]);
export const deliveryMethodEnum = pgEnum("delivery_method", [
  "digital",
  "courier",
]);
export const requestStatusEnum = pgEnum("request_status", [
  "awaiting_payment",
  "paid",
  "verifying",
  "processing",
  "collected",
  "dispatched",
  "completed",
  "issue",
  "cancelled",
  "refunded",
]);
export const accountRoleEnum = pgEnum("account_role", [
  "applicant",
  "host",
  "admin",
]);
export const studentCategoryEnum = pgEnum("student_category", [
  "hnd",
  "degree",
  "top_up",
  "regular",
  "evening",
  "weekend",
]);
export const educationStatusEnum = pgEnum("education_status", [
  "regular",
  "evening",
  "weekend",
]);
export const applicantStatusEnum = pgEnum("applicant_status", [
  "continuing",
  "graduate",
]);
export const documentTypeEnum = pgEnum("transcript_document_type", [
  "identity",
  "supporting_letter",
  "transcript_scan",
]);
export const paymentStatusEnum = pgEnum("transcript_payment_status", [
  "pending",
  "succeeded",
  "failed",
  "refund_pending",
  "refunded",
]);

export const userRolesTable = pgTable(
  "transcript_user_roles",
  {
    clerkUserId: text("clerk_user_id").primaryKey(),
    email: text("email"),
    role: accountRoleEnum("role").notNull().default("applicant"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("transcript_single_admin_idx")
      .on(table.role)
      .where(sql`${table.role} = 'admin'`),
    index("transcript_roles_email_idx").on(table.email),
  ],
);

export const transcriptServicesTable = pgTable("transcript_services", {
  type: transcriptTypeEnum("type").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  unitPricePesewas: integer("unit_price_pesewas"),
  expectedDaysMin: integer("expected_days_min"),
  expectedDaysMax: integer("expected_days_max"),
  active: boolean("active").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const deliveryRatesTable = pgTable("transcript_delivery_rates", {
  regionKey: text("region_key").primaryKey(),
  regionName: text("region_name").notNull(),
  feePesewas: integer("fee_pesewas").notNull(),
  expectedDaysMin: integer("expected_days_min").notNull(),
  expectedDaysMax: integer("expected_days_max").notNull(),
  active: boolean("active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const transcriptRequestsTable = pgTable(
  "transcript_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackingCode: text("tracking_code").notNull().unique(),
    applicantClerkUserId: text("applicant_clerk_user_id").notNull(),
    transcriptType: transcriptTypeEnum("transcript_type").notNull(),
    copyCount: integer("copy_count").notNull(),
    deliveryMethod: deliveryMethodEnum("delivery_method").notNull(),
    deliveryRegion: text("delivery_region"),
    studentName: text("student_name").notNull(),
    studentIndex: text("student_index").notNull(),
    studentCategory: studentCategoryEnum("student_category").notNull(),
    educationStatus: educationStatusEnum("education_status")
      .notNull()
      .default("regular"),
    programme: text("programme").notNull(),
    department: text("department"),
    applicantStatus: applicantStatusEnum("applicant_status").notNull(),
    admissionYear: integer("admission_year").notNull(),
    completionYear: integer("completion_year"),
    phone: text("phone").notNull(),
    reason: text("reason"),
    foreignInstitution: text("foreign_institution"),
    foreignCountry: text("foreign_country"),
    recipientName: text("recipient_name"),
    recipientPhone: text("recipient_phone"),
    deliveryCity: text("delivery_city"),
    deliveryAddress: text("delivery_address"),
    status: requestStatusEnum("status").notNull().default("awaiting_payment"),
    serviceFeePesewas: integer("service_fee_pesewas").notNull(),
    deliveryFeePesewas: integer("delivery_fee_pesewas").notNull(),
    totalPesewas: integer("total_pesewas").notNull(),
    expectedDaysMin: integer("expected_days_min"),
    expectedDaysMax: integer("expected_days_max"),
    currency: text("currency").notNull().default("GHS"),
    courierName: text("courier_name"),
    courierTrackingNumber: text("courier_tracking_number"),
    issueReason: text("issue_reason"),
    transcriptObjectPath: text("transcript_object_path"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("transcript_requests_applicant_idx").on(
      table.applicantClerkUserId,
      table.createdAt,
    ),
    index("transcript_requests_status_idx").on(table.status, table.createdAt),
    index("transcript_requests_student_idx").on(table.studentIndex),
  ],
);

export const requestStatusHistoryTable = pgTable(
  "transcript_request_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => transcriptRequestsTable.id, { onDelete: "cascade" }),
    previousStatus: requestStatusEnum("previous_status"),
    status: requestStatusEnum("status").notNull(),
    actorClerkUserId: text("actor_clerk_user_id").notNull(),
    actorRole: accountRoleEnum("actor_role").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("transcript_history_request_idx").on(table.requestId, table.createdAt)],
);

export const uploadedDocumentsTable = pgTable(
  "transcript_uploaded_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    objectPath: text("object_path").notNull().unique(),
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    requestId: uuid("request_id").references(() => transcriptRequestsTable.id, {
      onDelete: "set null",
    }),
    documentType: documentTypeEnum("document_type").notNull(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("transcript_documents_owner_idx").on(table.ownerClerkUserId),
    index("transcript_documents_request_idx").on(table.requestId),
  ],
);

export const transcriptPaymentsTable = pgTable(
  "transcript_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => transcriptRequestsTable.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerReference: text("provider_reference").notNull().unique(),
    providerTransactionId: text("provider_transaction_id"),
    authorizationUrl: text("authorization_url"),
    amountPesewas: integer("amount_pesewas").notNull(),
    currency: text("currency").notNull().default("GHS"),
    status: paymentStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("transcript_payments_request_idx").on(table.requestId)],
);

export const insertTranscriptRequestSchema = createInsertSchema(
  transcriptRequestsTable,
).omit({
  id: true,
  trackingCode: true,
  status: true,
  serviceFeePesewas: true,
  deliveryFeePesewas: true,
  totalPesewas: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertTranscriptRequest = z.infer<
  typeof insertTranscriptRequestSchema
>;
export type TranscriptRequestRecord =
  typeof transcriptRequestsTable.$inferSelect;
