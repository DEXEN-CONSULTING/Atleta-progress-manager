CREATE TYPE "public"."discipline" AS ENUM('strength', 'swim', 'bike', 'run');--> statement-breakpoint
ALTER TABLE "routine" ADD COLUMN "discipline" "discipline" DEFAULT 'strength' NOT NULL;--> statement-breakpoint
ALTER TABLE "training_session" ADD COLUMN "discipline" "discipline" DEFAULT 'strength' NOT NULL;