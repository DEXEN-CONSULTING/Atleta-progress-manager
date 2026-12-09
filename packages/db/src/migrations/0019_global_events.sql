CREATE TYPE "public"."global_event_visibility" AS ENUM('public', 'team', 'athlete');--> statement-breakpoint
CREATE TABLE "global_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"visibility" "global_event_visibility" DEFAULT 'public' NOT NULL,
	"athlete_id" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"image_thumb_data_url" text,
	"image_data_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "global_event_dates_check" CHECK ("global_event"."end_date" >= "global_event"."start_date"),
	CONSTRAINT "global_event_athlete_check" CHECK (("global_event"."visibility" = 'athlete') = ("global_event"."athlete_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "global_event_enrollment" (
	"event_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	"team_id" uuid NOT NULL,
	"enrolled_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "global_event_enrollment_event_id_athlete_id_pk" PRIMARY KEY("event_id","athlete_id")
);
--> statement-breakpoint
ALTER TABLE "global_event" ADD CONSTRAINT "global_event_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_event" ADD CONSTRAINT "global_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_event" ADD CONSTRAINT "global_event_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_event_id_global_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."global_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_enrolled_by_user_id_fk" FOREIGN KEY ("enrolled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "global_event_dates_idx" ON "global_event" USING btree ("start_date","end_date");--> statement-breakpoint
CREATE INDEX "global_event_team_idx" ON "global_event" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "global_event_enrollment_team_idx" ON "global_event_enrollment" USING btree ("team_id","athlete_id");