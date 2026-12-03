CREATE TYPE "public"."athlete_test_kind" AS ENUM('ftp', 'threshold_pace', 'css', 'hr_max', 'other');--> statement-breakpoint
CREATE TYPE "public"."athlete_test_status" AS ENUM('planned', 'done', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."event_modality" AS ENUM('triathlon', 'duathlon', 'aquathlon', 'swim', 'bike', 'run', 'other');--> statement-breakpoint
CREATE TYPE "public"."event_priority" AS ENUM('A', 'B', 'C');--> statement-breakpoint
CREATE TYPE "public"."season_status" AS ENUM('draft', 'active', 'archived');--> statement-breakpoint
CREATE TABLE "athlete_test" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	"season_id" uuid,
	"discipline" "discipline" NOT NULL,
	"kind" "athlete_test_kind" NOT NULL,
	"test_date" date NOT NULL,
	"status" "athlete_test_status" DEFAULT 'planned' NOT NULL,
	"result" jsonb,
	"zone_set_id" uuid,
	"notes" text,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "athlete_test_not_strength" CHECK ("athlete_test"."discipline" <> 'strength')
);
--> statement-breakpoint
CREATE TABLE "season" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" "season_status" DEFAULT 'draft' NOT NULL,
	"template_id" uuid,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "season_dates_check" CHECK ("season"."end_date" >= "season"."start_date" AND "season"."end_date" - "season"."start_date" <= 380)
);
--> statement-breakpoint
CREATE TABLE "season_event" (
	"season_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"priority" "event_priority" NOT NULL,
	CONSTRAINT "season_event_season_id_event_id_pk" PRIMARY KEY("season_id","event_id")
);
--> statement-breakpoint
CREATE TABLE "season_phase" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"kind" "season_phase_kind" NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	CONSTRAINT "season_phase_dates_check" CHECK ("season_phase"."end_date" >= "season_phase"."start_date")
);
--> statement-breakpoint
CREATE TABLE "season_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"weeks_count" integer NOT NULL,
	"visibility" "template_visibility" DEFAULT 'personal' NOT NULL,
	"level" text,
	"published_at" timestamp,
	"structure" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "season_template_weeks_check" CHECK ("season_template"."weeks_count" between 1 and 54)
);
--> statement-breakpoint
CREATE TABLE "team_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"event_date" date NOT NULL,
	"modality" "event_modality" NOT NULL,
	"distance_label" text,
	"location" text,
	"notes" text,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "training_plan_assignment" ADD COLUMN "season_id" uuid;--> statement-breakpoint
ALTER TABLE "training_plan_assignment" ADD COLUMN "phase" "season_phase_kind";--> statement-breakpoint
ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_zone_set_id_athlete_zone_set_id_fk" FOREIGN KEY ("zone_set_id") REFERENCES "public"."athlete_zone_set"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season" ADD CONSTRAINT "season_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season" ADD CONSTRAINT "season_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season" ADD CONSTRAINT "season_template_id_season_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."season_template"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season" ADD CONSTRAINT "season_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_event" ADD CONSTRAINT "season_event_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_event" ADD CONSTRAINT "season_event_event_id_team_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."team_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_phase" ADD CONSTRAINT "season_phase_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_template" ADD CONSTRAINT "season_template_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_template" ADD CONSTRAINT "season_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_event" ADD CONSTRAINT "team_event_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_event" ADD CONSTRAINT "team_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "athlete_test_athlete_idx" ON "athlete_test" USING btree ("team_id","athlete_id","test_date");--> statement-breakpoint
CREATE INDEX "athlete_test_season_idx" ON "athlete_test" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "season_team_athlete_idx" ON "season" USING btree ("team_id","athlete_id","start_date");--> statement-breakpoint
CREATE INDEX "season_event_event_idx" ON "season_event" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "season_event_single_a_idx" ON "season_event" USING btree ("season_id") WHERE "season_event"."priority" = 'A';--> statement-breakpoint
CREATE INDEX "season_phase_season_idx" ON "season_phase" USING btree ("season_id","start_date");--> statement-breakpoint
CREATE INDEX "season_template_team_idx" ON "season_template" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "team_event_team_date_idx" ON "team_event" USING btree ("team_id","event_date");--> statement-breakpoint
ALTER TABLE "training_plan_assignment" ADD CONSTRAINT "training_plan_assignment_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE set null ON UPDATE no action;