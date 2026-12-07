ALTER TYPE "public"."event_modality" ADD VALUE 'hyrox';--> statement-breakpoint
ALTER TABLE "season_template" ADD COLUMN "sport" "event_modality";--> statement-breakpoint
ALTER TABLE "season_template" ADD COLUMN "distance" text;--> statement-breakpoint
ALTER TABLE "season_template" ADD COLUMN "level_swim" text;--> statement-breakpoint
ALTER TABLE "season_template" ADD COLUMN "level_bike" text;--> statement-breakpoint
ALTER TABLE "season_template" ADD COLUMN "level_run" text;--> statement-breakpoint
ALTER TABLE "season_template" ADD COLUMN "content_tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "sport" "event_modality";--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "distance" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "level_swim" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "level_bike" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "level_run" text;--> statement-breakpoint
ALTER TABLE "training_plan" ADD COLUMN "content_tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "sport" "event_modality";--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "distance" text;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "level_swim" text;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "level_bike" text;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "level_run" text;--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "content_tags" text[] DEFAULT '{}'::text[] NOT NULL;