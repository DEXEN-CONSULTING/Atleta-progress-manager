CREATE TYPE "public"."user_access_status" AS ENUM('approved', 'pending', 'rejected');--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "access_status" "user_access_status" DEFAULT 'approved' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "access_decided_at" timestamp;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "access_decided_by" text;--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "address" text;