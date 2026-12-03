CREATE TYPE "public"."season_phase_kind" AS ENUM('transition', 'base', 'build', 'specific', 'competition');--> statement-breakpoint
CREATE TYPE "public"."training_plan_kind" AS ENUM('meso', 'week');--> statement-breakpoint
CREATE TYPE "public"."template_visibility" AS ENUM('personal', 'team');--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "kind" "training_plan_kind" DEFAULT 'meso' NOT NULL;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "visibility" "template_visibility" DEFAULT 'personal' NOT NULL;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "published_at" timestamp;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "published_by" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "level" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "phase" "season_phase_kind";--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "visibility" "template_visibility" DEFAULT 'personal' NOT NULL;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "published_at" timestamp;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "published_by" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD CONSTRAINT "training_plan_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routine" ADD CONSTRAINT "routine_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;