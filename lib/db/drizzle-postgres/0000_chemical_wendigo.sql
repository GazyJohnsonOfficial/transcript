CREATE TYPE "public"."account_role" AS ENUM('applicant', 'host', 'admin');--> statement-breakpoint
CREATE TYPE "public"."applicant_status" AS ENUM('continuing', 'graduate');--> statement-breakpoint
CREATE TYPE "public"."delivery_method" AS ENUM('digital', 'courier');--> statement-breakpoint
CREATE TYPE "public"."transcript_document_type" AS ENUM('identity', 'supporting_letter', 'transcript_scan');--> statement-breakpoint
CREATE TYPE "public"."education_status" AS ENUM('regular', 'evening', 'weekend');--> statement-breakpoint
CREATE TYPE "public"."transcript_payment_status" AS ENUM('pending', 'succeeded', 'failed', 'refund_pending', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."request_status" AS ENUM('awaiting_payment', 'paid', 'verifying', 'processing', 'collected', 'dispatched', 'completed', 'issue', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."student_category" AS ENUM('hnd', 'degree', 'top_up', 'regular', 'evening', 'weekend');--> statement-breakpoint
CREATE TYPE "public"."transcript_type" AS ENUM('academic', 'english_proficiency', 'foreign_transcript', 'attestation');--> statement-breakpoint
CREATE TABLE "transcript_delivery_rates" (
	"region_key" text PRIMARY KEY NOT NULL,
	"region_name" text NOT NULL,
	"fee_pesewas" integer NOT NULL,
	"expected_days_min" integer NOT NULL,
	"expected_days_max" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transcript_request_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"previous_status" "request_status",
	"status" "request_status" NOT NULL,
	"actor_clerk_user_id" text NOT NULL,
	"actor_role" "account_role" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transcript_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_reference" text NOT NULL,
	"provider_transaction_id" text,
	"authorization_url" text,
	"amount_pesewas" integer NOT NULL,
	"currency" text DEFAULT 'GHS' NOT NULL,
	"status" "transcript_payment_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_payments_provider_reference_unique" UNIQUE("provider_reference")
);
--> statement-breakpoint
CREATE TABLE "transcript_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tracking_code" text NOT NULL,
	"applicant_clerk_user_id" text NOT NULL,
	"transcript_type" "transcript_type" NOT NULL,
	"copy_count" integer NOT NULL,
	"delivery_method" "delivery_method" NOT NULL,
	"delivery_region" text,
	"student_name" text NOT NULL,
	"student_index" text NOT NULL,
	"student_category" "student_category" NOT NULL,
	"education_status" "education_status" DEFAULT 'regular' NOT NULL,
	"programme" text NOT NULL,
	"department" text,
	"applicant_status" "applicant_status" NOT NULL,
	"admission_year" integer NOT NULL,
	"completion_year" integer,
	"phone" text NOT NULL,
	"reason" text,
	"foreign_institution" text,
	"foreign_country" text,
	"recipient_name" text,
	"recipient_phone" text,
	"delivery_city" text,
	"delivery_address" text,
	"status" "request_status" DEFAULT 'awaiting_payment' NOT NULL,
	"service_fee_pesewas" integer NOT NULL,
	"delivery_fee_pesewas" integer NOT NULL,
	"total_pesewas" integer NOT NULL,
	"expected_days_min" integer,
	"expected_days_max" integer,
	"currency" text DEFAULT 'GHS' NOT NULL,
	"courier_name" text,
	"courier_tracking_number" text,
	"issue_reason" text,
	"transcript_object_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_requests_tracking_code_unique" UNIQUE("tracking_code")
);
--> statement-breakpoint
CREATE TABLE "transcript_services" (
	"type" "transcript_type" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"unit_price_pesewas" integer,
	"expected_days_min" integer,
	"expected_days_max" integer,
	"active" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transcript_uploaded_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"object_path" text NOT NULL,
	"owner_clerk_user_id" text NOT NULL,
	"request_id" uuid,
	"document_type" "transcript_document_type" NOT NULL,
	"original_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transcript_uploaded_documents_object_path_unique" UNIQUE("object_path")
);
--> statement-breakpoint
CREATE TABLE "transcript_user_roles" (
	"clerk_user_id" text PRIMARY KEY NOT NULL,
	"email" text,
	"role" "account_role" DEFAULT 'applicant' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transcript_request_status_history" ADD CONSTRAINT "transcript_request_status_history_request_id_transcript_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."transcript_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_payments" ADD CONSTRAINT "transcript_payments_request_id_transcript_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."transcript_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_uploaded_documents" ADD CONSTRAINT "transcript_uploaded_documents_request_id_transcript_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."transcript_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transcript_history_request_idx" ON "transcript_request_status_history" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE INDEX "transcript_payments_request_idx" ON "transcript_payments" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "transcript_requests_applicant_idx" ON "transcript_requests" USING btree ("applicant_clerk_user_id","created_at");--> statement-breakpoint
CREATE INDEX "transcript_requests_status_idx" ON "transcript_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "transcript_requests_student_idx" ON "transcript_requests" USING btree ("student_index");--> statement-breakpoint
CREATE INDEX "transcript_documents_owner_idx" ON "transcript_uploaded_documents" USING btree ("owner_clerk_user_id");--> statement-breakpoint
CREATE INDEX "transcript_documents_request_idx" ON "transcript_uploaded_documents" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transcript_single_admin_idx" ON "transcript_user_roles" USING btree ("role") WHERE "transcript_user_roles"."role" = 'admin';--> statement-breakpoint
CREATE INDEX "transcript_roles_email_idx" ON "transcript_user_roles" USING btree ("email");