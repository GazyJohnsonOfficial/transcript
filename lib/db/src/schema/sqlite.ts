import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type {
  accountRoleEnum,
  applicantStatusEnum,
  deliveryMethodEnum,
  documentTypeEnum,
  educationStatusEnum,
  paymentStatusEnum,
  requestStatusEnum,
  studentCategoryEnum,
  transcriptTypeEnum,
} from "./transcripts";

type AccountRole = (typeof accountRoleEnum.enumValues)[number];
type ApplicantStatus = (typeof applicantStatusEnum.enumValues)[number];
type DeliveryMethod = (typeof deliveryMethodEnum.enumValues)[number];
type DocumentType = (typeof documentTypeEnum.enumValues)[number];
type EducationStatus = (typeof educationStatusEnum.enumValues)[number];
type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];
type RequestStatus = (typeof requestStatusEnum.enumValues)[number];
type StudentCategory = (typeof studentCategoryEnum.enumValues)[number];
type TranscriptType = (typeof transcriptTypeEnum.enumValues)[number];

const now = () => sql`(unixepoch('subsec') * 1000)`;
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" }).notNull().default(now());
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(now())
    .$onUpdate(() => new Date());
const uuid = (name: string) =>
  text(name)
    .$type<string>()
    .primaryKey()
    .$defaultFn(() => randomUUID());

export const userRolesTable = sqliteTable(
  "transcript_user_roles",
  {
    clerkUserId: text("clerk_user_id").primaryKey(),
    email: text("email"),
    role: text("role").$type<AccountRole>().notNull().default("applicant"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("transcript_single_admin_idx")
      .on(table.role)
      .where(sql`${table.role} = 'admin'`),
    index("transcript_roles_email_idx").on(table.email),
  ],
);

export const transcriptServicesTable = sqliteTable("transcript_services", {
  type: text("type").$type<TranscriptType>().primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  unitPricePesewas: integer("unit_price_pesewas"),
  expectedDaysMin: integer("expected_days_min"),
  expectedDaysMax: integer("expected_days_max"),
  active: integer("active", { mode: "boolean" }).notNull().default(false),
  updatedAt: updatedAt(),
});

export const deliveryRatesTable = sqliteTable("transcript_delivery_rates", {
  regionKey: text("region_key").primaryKey(),
  regionName: text("region_name").notNull(),
  feePesewas: integer("fee_pesewas").notNull(),
  expectedDaysMin: integer("expected_days_min").notNull(),
  expectedDaysMax: integer("expected_days_max").notNull(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  updatedAt: updatedAt(),
});

export const transcriptRequestsTable = sqliteTable(
  "transcript_requests",
  {
    id: uuid("id"),
    trackingCode: text("tracking_code").notNull().unique(),
    applicantClerkUserId: text("applicant_clerk_user_id").notNull(),
    transcriptType: text("transcript_type").$type<TranscriptType>().notNull(),
    copyCount: integer("copy_count").notNull(),
    deliveryMethod: text("delivery_method").$type<DeliveryMethod>().notNull(),
    deliveryRegion: text("delivery_region"),
    studentName: text("student_name").notNull(),
    studentIndex: text("student_index").notNull(),
    studentCategory: text("student_category")
      .$type<StudentCategory>()
      .notNull(),
    educationStatus: text("education_status")
      .$type<EducationStatus>()
      .notNull()
      .default("regular"),
    programme: text("programme").notNull(),
    department: text("department"),
    applicantStatus: text("applicant_status")
      .$type<ApplicantStatus>()
      .notNull(),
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
    status: text("status")
      .$type<RequestStatus>()
      .notNull()
      .default("awaiting_payment"),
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
    createdAt: createdAt(),
    updatedAt: updatedAt(),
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

export const requestStatusHistoryTable = sqliteTable(
  "transcript_request_status_history",
  {
    id: uuid("id"),
    requestId: text("request_id")
      .$type<string>()
      .notNull()
      .references(() => transcriptRequestsTable.id, { onDelete: "cascade" }),
    previousStatus: text("previous_status").$type<RequestStatus>(),
    status: text("status").$type<RequestStatus>().notNull(),
    actorClerkUserId: text("actor_clerk_user_id").notNull(),
    actorRole: text("actor_role").$type<AccountRole>().notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (table) => [
    index("transcript_history_request_idx").on(
      table.requestId,
      table.createdAt,
    ),
  ],
);

export const uploadedDocumentsTable = sqliteTable(
  "transcript_uploaded_documents",
  {
    id: uuid("id"),
    objectPath: text("object_path").notNull().unique(),
    ownerClerkUserId: text("owner_clerk_user_id").notNull(),
    requestId: text("request_id")
      .$type<string>()
      .references(() => transcriptRequestsTable.id, { onDelete: "set null" }),
    documentType: text("document_type").$type<DocumentType>().notNull(),
    originalName: text("original_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("transcript_documents_owner_idx").on(table.ownerClerkUserId),
    index("transcript_documents_request_idx").on(table.requestId),
  ],
);

export const transcriptPaymentsTable = sqliteTable(
  "transcript_payments",
  {
    id: uuid("id"),
    requestId: text("request_id")
      .$type<string>()
      .notNull()
      .references(() => transcriptRequestsTable.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerReference: text("provider_reference").notNull().unique(),
    providerTransactionId: text("provider_transaction_id"),
    authorizationUrl: text("authorization_url"),
    amountPesewas: integer("amount_pesewas").notNull(),
    currency: text("currency").notNull().default("GHS"),
    status: text("status").$type<PaymentStatus>().notNull().default("pending"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("transcript_payments_request_idx").on(table.requestId)],
);
