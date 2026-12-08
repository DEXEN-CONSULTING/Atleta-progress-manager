CREATE TYPE "public"."team_zone_method" AS ENUM('generic', 'aiym');--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "zone_method" "team_zone_method" DEFAULT 'generic' NOT NULL;