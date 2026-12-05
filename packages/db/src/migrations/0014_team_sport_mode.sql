CREATE TYPE "public"."team_sport_mode" AS ENUM('classic', 'multisport');--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "sport_mode" "team_sport_mode" DEFAULT 'classic' NOT NULL;--> statement-breakpoint
UPDATE "team" SET "sport_mode" = 'multisport' WHERE "id" IN (SELECT DISTINCT "team_id" FROM "routine" WHERE "discipline" <> 'strength');
