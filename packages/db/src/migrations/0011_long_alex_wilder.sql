CREATE TYPE "public"."load_method" AS ENUM('eco', 'srpe');--> statement-breakpoint
CREATE TABLE "team_load_model" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"method" "load_method" NOT NULL,
	"zone_count" smallint NOT NULL,
	"zone_scores" jsonb NOT NULL,
	"discipline_factors" jsonb NOT NULL,
	"effective_from" date NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "team_load_model_version_unq" UNIQUE("team_id","effective_from"),
	CONSTRAINT "team_load_model_zone_count" CHECK ("team_load_model"."zone_count" IN (5, 7, 8)),
	CONSTRAINT "team_load_model_scores_len" CHECK (jsonb_typeof("team_load_model"."zone_scores") = 'array' AND jsonb_array_length("team_load_model"."zone_scores") = "team_load_model"."zone_count")
);
--> statement-breakpoint
ALTER TABLE "team_load_model" ADD CONSTRAINT "team_load_model_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_load_model" ADD CONSTRAINT "team_load_model_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;