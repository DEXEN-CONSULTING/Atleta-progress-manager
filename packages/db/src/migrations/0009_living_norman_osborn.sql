CREATE TABLE "athlete_zone_set" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	"discipline" "discipline" NOT NULL,
	"zones" jsonb NOT NULL,
	"reference" jsonb,
	"effective_from" date NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "athlete_zone_set_version_unq" UNIQUE("team_id","athlete_id","discipline","effective_from"),
	CONSTRAINT "athlete_zone_set_not_strength" CHECK ("athlete_zone_set"."discipline" <> 'strength')
);
--> statement-breakpoint
ALTER TABLE "athlete_zone_set" ADD CONSTRAINT "athlete_zone_set_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_zone_set" ADD CONSTRAINT "athlete_zone_set_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_zone_set" ADD CONSTRAINT "athlete_zone_set_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "athlete_zone_set_lookup_idx" ON "athlete_zone_set" USING btree ("team_id","athlete_id","discipline","effective_from" DESC NULLS LAST);