-- ═══════════════════════════════════════════════════════════════════════════
-- 01 · Esquema de base de datos
-- Generado por packages/db/scripts/build-sql.ts — no editar a mano.
-- Idempotente: seguro de re-ejecutar.
-- ═══════════════════════════════════════════════════════════════════════════
-- Incluye las migraciones: 0000_youtube_baseline, 0001_happy_blockbuster, 0002_flat_mongu, 0003_big_wendell_vaughn, 0004_furry_miss_america, 0005_lying_the_renegades, 0006_swift_carnage, 0007_real_titanium_man, 0008_high_paper_doll, 0009_living_norman_osborn, 0010_romantic_crystal, 0011_long_alex_wilder, 0012_closed_tomas, 0013_skinny_slipstream, 0014_team_sport_mode, 0015_lame_doctor_faustus, 0016_template_attributes, 0017_clammy_marrow, 0018_single_athlete_sessions, 0019_global_events, 0020_endurance_pieces, 0021_admin_access_team_location
-- La API también corre el migrador de Drizzle al arrancar; como aquí se registra el hash,
-- no intentará volver a crear las tablas.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS drizzle;
CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
);

-- Migración 0000_youtube_baseline
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'c98616675d4be33c01de7b48258700961d579b5142e40cb57f1178149c0108c6') THEN
    RAISE NOTICE 'Migración 0000_youtube_baseline ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."body_zone" AS ENUM('upper', 'lower', 'core')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."muscle_role" AS ENUM('primary', 'secondary')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."exercise_difficulty" AS ENUM('beginner', 'intermediate', 'advanced')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."exercise_movement_pattern" AS ENUM('push', 'pull', 'squat', 'hinge', 'carry', 'rotation', 'isometric', 'mobility', 'core')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."exercise_suitable_for" AS ENUM('warmup', 'evaluation')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."video_orientation" AS ENUM('horizontal', 'vertical')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."report_source" AS ENUM('ai', 'coach')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."routine_category" AS ENUM('evaluation', 'training')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."athlete_session_status" AS ENUM('scheduled', 'active', 'cancelled', 'completed')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."rm_source" AS ENUM('auto', 'manual')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."session_status" AS ENUM('scheduled', 'active', 'completed', 'cancelled')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."set_status" AS ENUM('valid', 'invalid')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."team_role" AS ENUM('coach', 'athlete')$stmt$;
  EXECUTE $stmt$CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean NOT NULL,
	"image" text,
	"created_at" timestamp NOT NULL,
	"updated_at" timestamp NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp,
	"updated_at" timestamp
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "equipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"is_global" boolean DEFAULT false NOT NULL,
	"created_by" text
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "exercise_equipment" (
	"exercise_id" uuid NOT NULL,
	"equipment_id" uuid NOT NULL,
	CONSTRAINT "exercise_equipment_exercise_id_equipment_id_pk" PRIMARY KEY("exercise_id","equipment_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "exercise_muscle" (
	"exercise_id" uuid NOT NULL,
	"muscle_id" uuid NOT NULL,
	"role" "muscle_role" NOT NULL,
	CONSTRAINT "exercise_muscle_exercise_id_muscle_id_pk" PRIMARY KEY("exercise_id","muscle_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "muscle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"muscle_group_id" uuid NOT NULL,
	CONSTRAINT "muscle_name_group_unique" UNIQUE("name","muscle_group_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "muscle_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"body_zone" "body_zone" NOT NULL,
	CONSTRAINT "muscle_group_name_unique" UNIQUE("name")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "exercise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"difficulty" "exercise_difficulty",
	"movement_patterns" "exercise_movement_pattern"[] DEFAULT '{}'::exercise_movement_pattern[] NOT NULL,
	"suitable_for" "exercise_suitable_for",
	"contraindications" text,
	"youtube_video_id" text,
	"youtube_title" text,
	"video_orientation" "video_orientation" DEFAULT 'horizontal' NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"owner_user_id" text,
	"owner_team_id" uuid,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "exercise_save" (
	"user_id" text NOT NULL,
	"exercise_id" uuid NOT NULL,
	"saved_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "exercise_save_user_id_exercise_id_pk" PRIMARY KEY("user_id","exercise_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "user_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"rest_timer_enabled" boolean DEFAULT false NOT NULL,
	"rest_timer_seconds" integer DEFAULT 90 NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "exercise_progress_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" text NOT NULL,
	"exercise_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"content" text NOT NULL,
	"report_source" "report_source" DEFAULT 'ai' NOT NULL,
	"seen_at" timestamp with time zone,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"trigger_rm_id" uuid,
	CONSTRAINT "uq_report_athlete_exercise" UNIQUE("athlete_id","exercise_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "routine" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"team_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"category" "routine_category" DEFAULT 'training' NOT NULL,
	"content" jsonb DEFAULT '{"v":1,"items":[]}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "athlete_exercise_rm" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_id" text NOT NULL,
	"exercise_id" uuid NOT NULL,
	"rm_lbs" numeric(6, 2) NOT NULL,
	"source" "rm_source" NOT NULL,
	"session_id" uuid,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "athlete_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	"status" "athlete_session_status" DEFAULT 'active' NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"rpe" integer
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "athlete_session_exercise_cancelled" (
	"athlete_session_id" uuid NOT NULL,
	"session_exercise_id" uuid NOT NULL,
	CONSTRAINT "athlete_session_exercise_cancelled_athlete_session_id_session_exercise_id_pk" PRIMARY KEY("athlete_session_id","session_exercise_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "session_exercise" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"order" integer NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "session_set_target" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_exercise_id" uuid NOT NULL,
	"set_number" integer NOT NULL,
	"set_type" text DEFAULT 'reps' NOT NULL,
	"target_reps" integer,
	"target_duration_seconds" integer,
	"target_percent" numeric(5, 2)
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "set_record" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"athlete_session_id" uuid NOT NULL,
	"session_exercise_id" uuid NOT NULL,
	"session_set_target_id" uuid,
	"set_number" integer NOT NULL,
	"reps" integer NOT NULL,
	"weight_lbs" numeric(6, 2) DEFAULT '0' NOT NULL,
	"status" "set_status" DEFAULT 'valid' NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "training_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid,
	"team_id" uuid NOT NULL,
	"started_by" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scheduled_date" date,
	"status" "session_status" DEFAULT 'active' NOT NULL,
	"content" jsonb
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "team" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"max_athletes" integer DEFAULT 1 NOT NULL,
	"max_coaches" integer DEFAULT 1 NOT NULL,
	"logo_data_url" text,
	"brand_palette" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "team_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"team_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "team_group_member" (
	"group_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	CONSTRAINT "team_group_member_group_id_athlete_id_pk" PRIMARY KEY("group_id","athlete_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "team_invite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"token" text NOT NULL,
	"created_by" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "team_invite_token_unique" UNIQUE("token")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "team_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "team_role" NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "equipment" ADD CONSTRAINT "equipment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_equipment" ADD CONSTRAINT "exercise_equipment_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_equipment" ADD CONSTRAINT "exercise_equipment_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_muscle" ADD CONSTRAINT "exercise_muscle_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_muscle" ADD CONSTRAINT "exercise_muscle_muscle_id_muscle_id_fk" FOREIGN KEY ("muscle_id") REFERENCES "public"."muscle"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "muscle" ADD CONSTRAINT "muscle_muscle_group_id_muscle_group_id_fk" FOREIGN KEY ("muscle_group_id") REFERENCES "public"."muscle_group"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise" ADD CONSTRAINT "exercise_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise" ADD CONSTRAINT "exercise_owner_team_id_team_id_fk" FOREIGN KEY ("owner_team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise" ADD CONSTRAINT "exercise_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_save" ADD CONSTRAINT "exercise_save_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_save" ADD CONSTRAINT "exercise_save_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_progress_report" ADD CONSTRAINT "exercise_progress_report_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_progress_report" ADD CONSTRAINT "exercise_progress_report_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_progress_report" ADD CONSTRAINT "exercise_progress_report_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "exercise_progress_report" ADD CONSTRAINT "exercise_progress_report_trigger_rm_id_athlete_exercise_rm_id_fk" FOREIGN KEY ("trigger_rm_id") REFERENCES "public"."athlete_exercise_rm"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD CONSTRAINT "routine_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD CONSTRAINT "routine_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_exercise_rm" ADD CONSTRAINT "athlete_exercise_rm_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_exercise_rm" ADD CONSTRAINT "athlete_exercise_rm_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_exercise_rm" ADD CONSTRAINT "athlete_exercise_rm_session_id_training_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_session"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_session" ADD CONSTRAINT "athlete_session_session_id_training_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_session"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_session" ADD CONSTRAINT "athlete_session_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_session_exercise_cancelled" ADD CONSTRAINT "athlete_session_exercise_cancelled_athlete_session_id_athlete_session_id_fk" FOREIGN KEY ("athlete_session_id") REFERENCES "public"."athlete_session"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_session_exercise_cancelled" ADD CONSTRAINT "athlete_session_exercise_cancelled_session_exercise_id_session_exercise_id_fk" FOREIGN KEY ("session_exercise_id") REFERENCES "public"."session_exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "session_exercise" ADD CONSTRAINT "session_exercise_session_id_training_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."training_session"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "session_exercise" ADD CONSTRAINT "session_exercise_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "session_set_target" ADD CONSTRAINT "session_set_target_session_exercise_id_session_exercise_id_fk" FOREIGN KEY ("session_exercise_id") REFERENCES "public"."session_exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "set_record" ADD CONSTRAINT "set_record_athlete_session_id_athlete_session_id_fk" FOREIGN KEY ("athlete_session_id") REFERENCES "public"."athlete_session"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "set_record" ADD CONSTRAINT "set_record_session_exercise_id_session_exercise_id_fk" FOREIGN KEY ("session_exercise_id") REFERENCES "public"."session_exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "set_record" ADD CONSTRAINT "set_record_session_set_target_id_session_set_target_id_fk" FOREIGN KEY ("session_set_target_id") REFERENCES "public"."session_set_target"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "set_record" ADD CONSTRAINT "set_record_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD CONSTRAINT "training_session_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD CONSTRAINT "training_session_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD CONSTRAINT "training_session_started_by_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_group" ADD CONSTRAINT "team_group_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_group" ADD CONSTRAINT "team_group_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_group_member" ADD CONSTRAINT "team_group_member_group_id_team_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."team_group"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_group_member" ADD CONSTRAINT "team_group_member_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_invite" ADD CONSTRAINT "team_invite_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_invite" ADD CONSTRAINT "team_invite_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_member" ADD CONSTRAINT "team_member_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_member" ADD CONSTRAINT "team_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "equipment_global_name_unique" ON "equipment" USING btree ("name") WHERE "is_global" = true AND "created_by" IS NULL$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "exercise_name_system_unique" ON "exercise" USING btree ("name") WHERE "owner_user_id" IS NULL AND "owner_team_id" IS NULL$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "exercise_name_user_unique" ON "exercise" USING btree ("name","owner_user_id") WHERE "owner_user_id" IS NOT NULL$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "exercise_name_team_unique" ON "exercise" USING btree ("name","owner_team_id") WHERE "owner_team_id" IS NOT NULL$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('c98616675d4be33c01de7b48258700961d579b5142e40cb57f1178149c0108c6', 1789240808304);
END
$migration$;

-- Migración 0001_happy_blockbuster
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '4dd0917bb419e1636ed19c9d659a53fbfc0ea04125a1c3ae3844424793c0fd10') THEN
    RAISE NOTICE 'Migración 0001_happy_blockbuster ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$ALTER TABLE "user_preferences" ADD COLUMN "rest_auto_continue" boolean DEFAULT true NOT NULL$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('4dd0917bb419e1636ed19c9d659a53fbfc0ea04125a1c3ae3844424793c0fd10', 1789417995465);
END
$migration$;

-- Migración 0002_flat_mongu
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'fa6aa76c11cbeee93f22e9f03b01c14a5c0dad4127bc64c00d360c4b0bda005f') THEN
    RAISE NOTICE 'Migración 0002_flat_mongu ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$ALTER TABLE "team_member" ADD COLUMN "self_athlete" boolean DEFAULT false NOT NULL$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('fa6aa76c11cbeee93f22e9f03b01c14a5c0dad4127bc64c00d360c4b0bda005f', 1789435184618);
END
$migration$;

-- Migración 0003_big_wendell_vaughn
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '49447fc82f00d83939bcadf0a4538a70e0bf9a6b26f7ea73de73b728ecb0f64e') THEN
    RAISE NOTICE 'Migración 0003_big_wendell_vaughn ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."guest_workout_status" AS ENUM('active', 'completed', 'claimed')$stmt$;
  EXECUTE $stmt$CREATE TABLE "guest_set_record" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"guest_workout_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"exercise_order" integer NOT NULL,
	"set_number" integer NOT NULL,
	"reps" integer NOT NULL,
	"weight_lbs" numeric(6, 2) DEFAULT '0' NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "guest_workout" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_id" uuid NOT NULL,
	"routine_id" uuid,
	"team_id" uuid NOT NULL,
	"token" text NOT NULL,
	"routine_name" text NOT NULL,
	"content" jsonb NOT NULL,
	"status" "guest_workout_status" DEFAULT 'active' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"claimed_by" text,
	"claimed_at" timestamp with time zone,
	"claimed_session_id" uuid,
	CONSTRAINT "guest_workout_token_unique" UNIQUE("token")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "routine_share" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"routine_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"code" text NOT NULL,
	"created_by" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "routine_share_code_unique" UNIQUE("code")
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_set_record" ADD CONSTRAINT "guest_set_record_guest_workout_id_guest_workout_id_fk" FOREIGN KEY ("guest_workout_id") REFERENCES "public"."guest_workout"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_set_record" ADD CONSTRAINT "guest_set_record_exercise_id_exercise_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_workout" ADD CONSTRAINT "guest_workout_share_id_routine_share_id_fk" FOREIGN KEY ("share_id") REFERENCES "public"."routine_share"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_workout" ADD CONSTRAINT "guest_workout_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_workout" ADD CONSTRAINT "guest_workout_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_workout" ADD CONSTRAINT "guest_workout_claimed_by_user_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "guest_workout" ADD CONSTRAINT "guest_workout_claimed_session_id_training_session_id_fk" FOREIGN KEY ("claimed_session_id") REFERENCES "public"."training_session"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine_share" ADD CONSTRAINT "routine_share_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine_share" ADD CONSTRAINT "routine_share_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine_share" ADD CONSTRAINT "routine_share_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "guest_set_record_workout_idx" ON "guest_set_record" USING btree ("guest_workout_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "guest_workout_share_idx" ON "guest_workout" USING btree ("share_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "routine_share_routine_idx" ON "routine_share" USING btree ("routine_id")$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('49447fc82f00d83939bcadf0a4538a70e0bf9a6b26f7ea73de73b728ecb0f64e', 1789449083879);
END
$migration$;

-- Migración 0004_furry_miss_america
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '1b574d3184614fef022e2fbaf5ad18f4e2cdc97c9a84482429cbfe0b7108e7d0') THEN
    RAISE NOTICE 'Migración 0004_furry_miss_america ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$ALTER TABLE "user_preferences" ADD COLUMN "onboarding" jsonb$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('1b574d3184614fef022e2fbaf5ad18f4e2cdc97c9a84482429cbfe0b7108e7d0', 1790918083402);
END
$migration$;

-- Migración 0005_lying_the_renegades
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'b748e0bca862e181022a6c98e9cb5d27af23eba5abd4b6a136ff0aaa507f2075') THEN
    RAISE NOTICE 'Migración 0005_lying_the_renegades ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."training_plan_assignment_status" AS ENUM('active', 'cancelled')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."training_plan_status" AS ENUM('draft', 'active', 'archived')$stmt$;
  EXECUTE $stmt$CREATE TABLE "mcp_personal_token" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"token_prefix" text NOT NULL,
	"scopes" text[] NOT NULL,
	"expires_at" timestamp,
	"last_used_at" timestamp,
	"revoked_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_personal_token_token_hash_unique" UNIQUE("token_hash")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "oauth_access_token" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text,
	"client_id" text NOT NULL,
	"session_id" text,
	"user_id" text,
	"reference_id" text,
	"refresh_id" text,
	"expires_at" timestamp,
	"created_at" timestamp,
	"scopes" text[] NOT NULL,
	CONSTRAINT "oauth_access_token_token_unique" UNIQUE("token")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "oauth_client" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"client_secret" text,
	"disabled" boolean DEFAULT false,
	"skip_consent" boolean,
	"enable_end_session" boolean,
	"subject_type" text,
	"scopes" text[],
	"user_id" text,
	"created_at" timestamp,
	"updated_at" timestamp,
	"name" text,
	"uri" text,
	"icon" text,
	"contacts" text[],
	"tos" text,
	"policy" text,
	"software_id" text,
	"software_version" text,
	"software_statement" text,
	"redirect_uris" text[] NOT NULL,
	"post_logout_redirect_uris" text[],
	"token_endpoint_auth_method" text,
	"grant_types" text[],
	"response_types" text[],
	"public" boolean,
	"type" text,
	"require_pkce" boolean,
	"reference_id" text,
	"metadata" jsonb,
	CONSTRAINT "oauth_client_client_id_unique" UNIQUE("client_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "oauth_consent" (
	"id" text PRIMARY KEY NOT NULL,
	"client_id" text NOT NULL,
	"user_id" text,
	"reference_id" text,
	"scopes" text[] NOT NULL,
	"created_at" timestamp,
	"updated_at" timestamp
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "oauth_refresh_token" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"client_id" text NOT NULL,
	"session_id" text,
	"user_id" text NOT NULL,
	"reference_id" text,
	"expires_at" timestamp,
	"created_at" timestamp,
	"revoked" timestamp,
	"auth_time" timestamp,
	"scopes" text[] NOT NULL,
	CONSTRAINT "oauth_refresh_token_token_unique" UNIQUE("token")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "training_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"goal" text,
	"weeks_count" integer NOT NULL,
	"status" "training_plan_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "training_plan_weeks_check" CHECK ("training_plan"."weeks_count" between 1 and 16)
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "training_plan_assignment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid,
	"team_id" uuid NOT NULL,
	"assigned_by" text NOT NULL,
	"start_date" date NOT NULL,
	"status" "training_plan_assignment_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"cancelled_at" timestamp
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "training_plan_week" (
	"plan_id" uuid NOT NULL,
	"week_number" integer NOT NULL,
	"name" text,
	"focus" text,
	"notes" text,
	CONSTRAINT "training_plan_week_plan_id_week_number_pk" PRIMARY KEY("plan_id","week_number")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "training_plan_workout" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"week_number" integer NOT NULL,
	"weekday" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"routine_id" uuid,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "training_plan_workout_weekday_check" CHECK ("training_plan_workout"."weekday" between 1 and 7)
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "archived_at" timestamp$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD COLUMN "plan_assignment_id" uuid$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD COLUMN "plan_workout_id" uuid$stmt$;
  EXECUTE $stmt$ALTER TABLE "mcp_personal_token" ADD CONSTRAINT "mcp_personal_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_access_token" ADD CONSTRAINT "oauth_access_token_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_access_token" ADD CONSTRAINT "oauth_access_token_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_access_token" ADD CONSTRAINT "oauth_access_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_access_token" ADD CONSTRAINT "oauth_access_token_refresh_id_oauth_refresh_token_id_fk" FOREIGN KEY ("refresh_id") REFERENCES "public"."oauth_refresh_token"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_client" ADD CONSTRAINT "oauth_client_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_consent" ADD CONSTRAINT "oauth_consent_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_consent" ADD CONSTRAINT "oauth_consent_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_session_id_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."session"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "oauth_refresh_token" ADD CONSTRAINT "oauth_refresh_token_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD CONSTRAINT "training_plan_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD CONSTRAINT "training_plan_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_assignment" ADD CONSTRAINT "training_plan_assignment_plan_id_training_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."training_plan"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_assignment" ADD CONSTRAINT "training_plan_assignment_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_assignment" ADD CONSTRAINT "training_plan_assignment_assigned_by_user_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_week" ADD CONSTRAINT "training_plan_week_plan_id_training_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."training_plan"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_workout" ADD CONSTRAINT "training_plan_workout_routine_id_routine_id_fk" FOREIGN KEY ("routine_id") REFERENCES "public"."routine"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_workout" ADD CONSTRAINT "training_plan_workout_week_fk" FOREIGN KEY ("plan_id","week_number") REFERENCES "public"."training_plan_week"("plan_id","week_number") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "mcp_personal_token_user_idx" ON "mcp_personal_token" USING btree ("user_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "oauth_consent_user_client_idx" ON "oauth_consent" USING btree ("user_id","client_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "training_plan_team_idx" ON "training_plan" USING btree ("team_id")$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "training_plan_workout_slot_unique" ON "training_plan_workout" USING btree ("plan_id","week_number","weekday","position")$stmt$;
  EXECUTE $stmt$CREATE INDEX "training_plan_workout_routine_idx" ON "training_plan_workout" USING btree ("routine_id")$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD CONSTRAINT "training_session_plan_assignment_id_training_plan_assignment_id_fk" FOREIGN KEY ("plan_assignment_id") REFERENCES "public"."training_plan_assignment"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD CONSTRAINT "training_session_plan_workout_id_training_plan_workout_id_fk" FOREIGN KEY ("plan_workout_id") REFERENCES "public"."training_plan_workout"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "training_session_plan_assignment_idx" ON "training_session" USING btree ("plan_assignment_id")$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('b748e0bca862e181022a6c98e9cb5d27af23eba5abd4b6a136ff0aaa507f2075', 1792855246172);
END
$migration$;

-- Migración 0006_swift_carnage
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '2bcf70b4091bf528de5660cb26de45bed9552df3ed4bf8e307edbeb876f9598d') THEN
    RAISE NOTICE 'Migración 0006_swift_carnage ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TABLE "push_device" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"token" text NOT NULL,
	"platform" text DEFAULT 'android' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_device_token_unique" UNIQUE("token")
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "push_device" ADD CONSTRAINT "push_device_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "push_device_user_idx" ON "push_device" USING btree ("user_id")$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('2bcf70b4091bf528de5660cb26de45bed9552df3ed4bf8e307edbeb876f9598d', 1793242265431);
END
$migration$;

-- Migración 0007_real_titanium_man
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '15333968cf2a516603e7a38fb4e07e09697bfcbc76b01f8f789ad3ab2ed26ae6') THEN
    RAISE NOTICE 'Migración 0007_real_titanium_man ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."routine_kind" AS ENUM('warmup', 'main', 'recovery')$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "kind" "routine_kind"$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD COLUMN "kind" "routine_kind"$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD COLUMN "position" integer DEFAULT 0 NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD COLUMN "scheduled_time" time$stmt$;
  EXECUTE $stmt$CREATE INDEX "training_session_team_date_position_idx" ON "training_session" USING btree ("team_id","scheduled_date","position")$stmt$;
  EXECUTE $stmt$UPDATE "routine" SET "kind" = 'main' WHERE "category" = 'training' AND "kind" IS NULL$stmt$;
  EXECUTE $stmt$UPDATE "training_session" ts SET "kind" = COALESCE(
  (SELECT r."kind" FROM "routine" r WHERE r."id" = ts."routine_id" AND r."category" = 'training'),
  'main'
) WHERE ts."kind" IS NULL AND NOT EXISTS (
  SELECT 1 FROM "routine" r WHERE r."id" = ts."routine_id" AND r."category" = 'evaluation'
)$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('15333968cf2a516603e7a38fb4e07e09697bfcbc76b01f8f789ad3ab2ed26ae6', 1793481683870);
END
$migration$;

-- Migración 0008_high_paper_doll
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '1319ab67d3894ec15e90885172b730c9802f2463789ae80f8abb834d0a9262e8') THEN
    RAISE NOTICE 'Migración 0008_high_paper_doll ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."discipline" AS ENUM('strength', 'swim', 'bike', 'run')$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "discipline" "discipline" DEFAULT 'strength' NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_session" ADD COLUMN "discipline" "discipline" DEFAULT 'strength' NOT NULL$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('1319ab67d3894ec15e90885172b730c9802f2463789ae80f8abb834d0a9262e8', 1796174906027);
END
$migration$;

-- Migración 0009_living_norman_osborn
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '395ac7c24e3fa73b907f4a20901007a4d8e5392bd0231489678c9acd07fca4fa') THEN
    RAISE NOTICE 'Migración 0009_living_norman_osborn ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TABLE "athlete_zone_set" (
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
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_zone_set" ADD CONSTRAINT "athlete_zone_set_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_zone_set" ADD CONSTRAINT "athlete_zone_set_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_zone_set" ADD CONSTRAINT "athlete_zone_set_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "athlete_zone_set_lookup_idx" ON "athlete_zone_set" USING btree ("team_id","athlete_id","discipline","effective_from" DESC NULLS LAST)$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('395ac7c24e3fa73b907f4a20901007a4d8e5392bd0231489678c9acd07fca4fa', 1796176133264);
END
$migration$;

-- Migración 0010_romantic_crystal
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '2087e04fc80e2e2163144b4d60bb82f8ebaa46f21da70ca30de4d3932bcf1214') THEN
    RAISE NOTICE 'Migración 0010_romantic_crystal ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$ALTER TABLE "athlete_session" ADD COLUMN "comment" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_session" ADD CONSTRAINT "athlete_session_rpe_range" CHECK ("athlete_session"."rpe" IS NULL OR "athlete_session"."rpe" BETWEEN 1 AND 10)$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('2087e04fc80e2e2163144b4d60bb82f8ebaa46f21da70ca30de4d3932bcf1214', 1796178434481);
END
$migration$;

-- Migración 0011_long_alex_wilder
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '0794facf43425fff4fbd11d5cbd99c891ab30bc3f6d821b42e198a5b7f74acad') THEN
    RAISE NOTICE 'Migración 0011_long_alex_wilder ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."load_method" AS ENUM('eco', 'srpe')$stmt$;
  EXECUTE $stmt$CREATE TABLE "team_load_model" (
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
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_load_model" ADD CONSTRAINT "team_load_model_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_load_model" ADD CONSTRAINT "team_load_model_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('0794facf43425fff4fbd11d5cbd99c891ab30bc3f6d821b42e198a5b7f74acad', 1796315295241);
END
$migration$;

-- Migración 0012_closed_tomas
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'c7f3bfb497e3ca5877ba926d0167e3abe00e51651fc5ece367a7c5f4128730f9') THEN
    RAISE NOTICE 'Migración 0012_closed_tomas ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."season_phase_kind" AS ENUM('transition', 'base', 'build', 'specific', 'competition')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."training_plan_kind" AS ENUM('meso', 'week')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."template_visibility" AS ENUM('personal', 'team')$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "kind" "training_plan_kind" DEFAULT 'meso' NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "visibility" "template_visibility" DEFAULT 'personal' NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "published_at" timestamp$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "published_by" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "level" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "phase" "season_phase_kind"$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "visibility" "template_visibility" DEFAULT 'personal' NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "published_at" timestamp$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "published_by" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD CONSTRAINT "training_plan_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD CONSTRAINT "routine_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('c7f3bfb497e3ca5877ba926d0167e3abe00e51651fc5ece367a7c5f4128730f9', 1796316189836);
END
$migration$;

-- Migración 0013_skinny_slipstream
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '6c7d16ce5573f30600921ea8d19a033fe615d7aa2d8766403c3504cd06a14211') THEN
    RAISE NOTICE 'Migración 0013_skinny_slipstream ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."athlete_test_kind" AS ENUM('ftp', 'threshold_pace', 'css', 'hr_max', 'other')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."athlete_test_status" AS ENUM('planned', 'done', 'cancelled')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."event_modality" AS ENUM('triathlon', 'duathlon', 'aquathlon', 'swim', 'bike', 'run', 'other')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."event_priority" AS ENUM('A', 'B', 'C')$stmt$;
  EXECUTE $stmt$CREATE TYPE "public"."season_status" AS ENUM('draft', 'active', 'archived')$stmt$;
  EXECUTE $stmt$CREATE TABLE "athlete_test" (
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
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "season" (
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
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "season_event" (
	"season_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"priority" "event_priority" NOT NULL,
	CONSTRAINT "season_event_season_id_event_id_pk" PRIMARY KEY("season_id","event_id")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "season_phase" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"kind" "season_phase_kind" NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	CONSTRAINT "season_phase_dates_check" CHECK ("season_phase"."end_date" >= "season_phase"."start_date")
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "season_template" (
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
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "team_event" (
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
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_assignment" ADD COLUMN "season_id" uuid$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_assignment" ADD COLUMN "phase" "season_phase_kind"$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_zone_set_id_athlete_zone_set_id_fk" FOREIGN KEY ("zone_set_id") REFERENCES "public"."athlete_zone_set"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "athlete_test" ADD CONSTRAINT "athlete_test_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season" ADD CONSTRAINT "season_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season" ADD CONSTRAINT "season_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season" ADD CONSTRAINT "season_template_id_season_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."season_template"("id") ON DELETE set null ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season" ADD CONSTRAINT "season_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_event" ADD CONSTRAINT "season_event_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_event" ADD CONSTRAINT "season_event_event_id_team_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."team_event"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_phase" ADD CONSTRAINT "season_phase_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD CONSTRAINT "season_template_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD CONSTRAINT "season_template_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_event" ADD CONSTRAINT "team_event_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_event" ADD CONSTRAINT "team_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "athlete_test_athlete_idx" ON "athlete_test" USING btree ("team_id","athlete_id","test_date")$stmt$;
  EXECUTE $stmt$CREATE INDEX "athlete_test_season_idx" ON "athlete_test" USING btree ("season_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "season_team_athlete_idx" ON "season" USING btree ("team_id","athlete_id","start_date")$stmt$;
  EXECUTE $stmt$CREATE INDEX "season_event_event_idx" ON "season_event" USING btree ("event_id")$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "season_event_single_a_idx" ON "season_event" USING btree ("season_id") WHERE "season_event"."priority" = 'A'$stmt$;
  EXECUTE $stmt$CREATE INDEX "season_phase_season_idx" ON "season_phase" USING btree ("season_id","start_date")$stmt$;
  EXECUTE $stmt$CREATE INDEX "season_template_team_idx" ON "season_template" USING btree ("team_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "team_event_team_date_idx" ON "team_event" USING btree ("team_id","event_date")$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan_assignment" ADD CONSTRAINT "training_plan_assignment_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE set null ON UPDATE no action$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('6c7d16ce5573f30600921ea8d19a033fe615d7aa2d8766403c3504cd06a14211', 1796319029841);
END
$migration$;

-- Migración 0014_team_sport_mode
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'e382372101372c04304808d3fa98bbeb3836cccdb0dddc26ec882332a47bf028') THEN
    RAISE NOTICE 'Migración 0014_team_sport_mode ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."team_sport_mode" AS ENUM('classic', 'multisport')$stmt$;
  EXECUTE $stmt$ALTER TABLE "team" ADD COLUMN "sport_mode" "team_sport_mode" DEFAULT 'classic' NOT NULL$stmt$;
  EXECUTE $stmt$UPDATE "team" SET "sport_mode" = 'multisport' WHERE "id" IN (SELECT DISTINCT "team_id" FROM "routine" WHERE "discipline" <> 'strength')$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('e382372101372c04304808d3fa98bbeb3836cccdb0dddc26ec882332a47bf028', 1796501397559);
END
$migration$;

-- Migración 0015_lame_doctor_faustus
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '1012748c940ee99128190cbcdafd4d193228715017bbc1230008b2f8d2bf7158') THEN
    RAISE NOTICE 'Migración 0015_lame_doctor_faustus ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$ALTER TABLE "team_load_model" DROP CONSTRAINT "team_load_model_zone_count"$stmt$;
  EXECUTE $stmt$ALTER TABLE "team_load_model" ADD CONSTRAINT "team_load_model_zone_count" CHECK ("team_load_model"."zone_count" IN (5, 7, 8, 10))$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('1012748c940ee99128190cbcdafd4d193228715017bbc1230008b2f8d2bf7158', 1796671194013);
END
$migration$;

-- Migración 0016_template_attributes
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'a34c3304bde0f91de7e5819e23f875197884114e8e3c54536e00e8dd8fc9a359') THEN
    RAISE NOTICE 'Migración 0016_template_attributes ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$ALTER TYPE "public"."event_modality" ADD VALUE 'hyrox'$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD COLUMN "sport" "event_modality"$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD COLUMN "distance" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD COLUMN "level_swim" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD COLUMN "level_bike" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD COLUMN "level_run" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "season_template" ADD COLUMN "content_tags" text[] DEFAULT '{}'::text[] NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "sport" "event_modality"$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "distance" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "level_swim" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "level_bike" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "level_run" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "training_plan" ADD COLUMN "content_tags" text[] DEFAULT '{}'::text[] NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "sport" "event_modality"$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "distance" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "level_swim" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "level_bike" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "level_run" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "routine" ADD COLUMN "content_tags" text[] DEFAULT '{}'::text[] NOT NULL$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('a34c3304bde0f91de7e5819e23f875197884114e8e3c54536e00e8dd8fc9a359', 1796675697775);
END
$migration$;

-- Migración 0017_clammy_marrow
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'be9ca7e8043fa494d936c4d59613b4205667f77baca84e57407e5ff749399682') THEN
    RAISE NOTICE 'Migración 0017_clammy_marrow ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."team_zone_method" AS ENUM('generic', 'aiym')$stmt$;
  EXECUTE $stmt$ALTER TABLE "team" ADD COLUMN "zone_method" "team_zone_method" DEFAULT 'generic' NOT NULL$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('be9ca7e8043fa494d936c4d59613b4205667f77baca84e57407e5ff749399682', 1796676177591);
END
$migration$;

-- Migración 0018_single_athlete_sessions
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'b374b808323d6481f860f89b909d959b714d878e88d1fc9d2520cfb542eb1af0') THEN
    RAISE NOTICE 'Migración 0018_single_athlete_sessions ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$-- Sesiones compartidas heredadas (antes del 2026-12-07 una asignación a varios atletas creaba una sola
-- training_session con varios athlete_session). Cada atleta extra pasa a su propia sesión: copia de la
-- sesión, de sus ejercicios y de sus series objetivo; sus registros (set_record), ejercicios cancelados y
-- RM obtenidos en esa sesión se reapuntan a la copia. El primer atleta (por id) se queda en la original.
-- Al final, un índice único impide volver a tener dos atletas en una sesión.
DO $$
DECLARE
  a RECORD;
  new_sid uuid;
BEGIN
  CREATE TEMP TABLE _split_ex (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _split_tg (old_id uuid PRIMARY KEY, new_id uuid NOT NULL) ON COMMIT DROP;
  CREATE TEMP TABLE _split_sessions (id uuid PRIMARY KEY) ON COMMIT DROP;
  FOR a IN
    SELECT ats.id AS as_id, ats.athlete_id, ats.session_id
    FROM "athlete_session" ats
    WHERE ats.id NOT IN (SELECT DISTINCT ON (session_id) id FROM "athlete_session" ORDER BY session_id, id)
    ORDER BY ats.session_id, ats.id
  LOOP
    new_sid := gen_random_uuid();
    INSERT INTO _split_sessions (id) VALUES (new_sid), (a.session_id) ON CONFLICT DO NOTHING;
    INSERT INTO "training_session" (id, routine_id, team_id, started_by, started_at, scheduled_date, kind, discipline, position, scheduled_time, status, content, plan_assignment_id, plan_workout_id)
      SELECT new_sid, routine_id, team_id, started_by, started_at, scheduled_date, kind, discipline, position, scheduled_time, status, content, plan_assignment_id, plan_workout_id
      FROM "training_session" WHERE id = a.session_id;

    DELETE FROM _split_ex;
    DELETE FROM _split_tg;
    INSERT INTO _split_ex (old_id, new_id) SELECT id, gen_random_uuid() FROM "session_exercise" WHERE session_id = a.session_id;
    INSERT INTO "session_exercise" (id, session_id, exercise_id, "order")
      SELECT m.new_id, new_sid, se.exercise_id, se."order" FROM "session_exercise" se JOIN _split_ex m ON m.old_id = se.id;
    INSERT INTO _split_tg (old_id, new_id)
      SELECT t.id, gen_random_uuid() FROM "session_set_target" t JOIN _split_ex m ON m.old_id = t.session_exercise_id;
    INSERT INTO "session_set_target" (id, session_exercise_id, set_number, set_type, target_reps, target_duration_seconds, target_percent)
      SELECT tm.new_id, em.new_id, t.set_number, t.set_type, t.target_reps, t.target_duration_seconds, t.target_percent
      FROM "session_set_target" t JOIN _split_tg tm ON tm.old_id = t.id JOIN _split_ex em ON em.old_id = t.session_exercise_id;

    UPDATE "athlete_session" SET session_id = new_sid WHERE id = a.as_id;
    UPDATE "set_record" r SET session_exercise_id = m.new_id FROM _split_ex m WHERE r.athlete_session_id = a.as_id AND r.session_exercise_id = m.old_id;
    UPDATE "set_record" r SET session_set_target_id = m.new_id FROM _split_tg m WHERE r.athlete_session_id = a.as_id AND r.session_set_target_id = m.old_id;
    UPDATE "athlete_session_exercise_cancelled" c SET session_exercise_id = m.new_id FROM _split_ex m WHERE c.athlete_session_id = a.as_id AND c.session_exercise_id = m.old_id;
    UPDATE "athlete_exercise_rm" SET session_id = new_sid WHERE session_id = a.session_id AND athlete_id = a.athlete_id;
  END LOOP;

  -- La sesión compartida seguía abierta mientras algún atleta no terminaba; ya separada, cada sesión sigue
  -- el estado de su único atleta (igual que completeMySession / skipMyStep con un atleta).
  UPDATE "training_session" s
    SET status = CASE WHEN ats.status = 'completed' THEN 'completed'::session_status ELSE 'cancelled'::session_status END
    FROM "athlete_session" ats
    WHERE ats.session_id = s.id
      AND s.id IN (SELECT id FROM _split_sessions)
      AND s.status IN ('active', 'scheduled')
      AND ats.status IN ('completed', 'cancelled');
END $$$stmt$;
  EXECUTE $stmt$CREATE UNIQUE INDEX "athlete_session_session_unique" ON "athlete_session" USING btree ("session_id")$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('b374b808323d6481f860f89b909d959b714d878e88d1fc9d2520cfb542eb1af0', 1796749272383);
END
$migration$;

-- Migración 0019_global_events
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'af4f0bc021015cb78ce563dac26f0527d59db9c3b5dedcc9ebfdafe6b5ab4bb8') THEN
    RAISE NOTICE 'Migración 0019_global_events ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."global_event_visibility" AS ENUM('public', 'team', 'athlete')$stmt$;
  EXECUTE $stmt$CREATE TABLE "global_event" (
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
)$stmt$;
  EXECUTE $stmt$CREATE TABLE "global_event_enrollment" (
	"event_id" uuid NOT NULL,
	"athlete_id" text NOT NULL,
	"team_id" uuid NOT NULL,
	"enrolled_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "global_event_enrollment_event_id_athlete_id_pk" PRIMARY KEY("event_id","athlete_id")
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event" ADD CONSTRAINT "global_event_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event" ADD CONSTRAINT "global_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event" ADD CONSTRAINT "global_event_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_event_id_global_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."global_event"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_athlete_id_user_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "global_event_enrollment" ADD CONSTRAINT "global_event_enrollment_enrolled_by_user_id_fk" FOREIGN KEY ("enrolled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "global_event_dates_idx" ON "global_event" USING btree ("start_date","end_date")$stmt$;
  EXECUTE $stmt$CREATE INDEX "global_event_team_idx" ON "global_event" USING btree ("team_id")$stmt$;
  EXECUTE $stmt$CREATE INDEX "global_event_enrollment_team_idx" ON "global_event_enrollment" USING btree ("team_id","athlete_id")$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('af4f0bc021015cb78ce563dac26f0527d59db9c3b5dedcc9ebfdafe6b5ab4bb8', 1796764122540);
END
$migration$;

-- Migración 0020_endurance_pieces
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = 'c08640642cf31af655662c4dcb1fbf3f1a9ae6417d48bd89bad0d724b79d8b73') THEN
    RAISE NOTICE 'Migración 0020_endurance_pieces ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TABLE "endurance_piece" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"discipline" "discipline" NOT NULL,
	"name" text NOT NULL,
	"group" text DEFAULT 'main' NOT NULL,
	"nodes" jsonb NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
)$stmt$;
  EXECUTE $stmt$ALTER TABLE "endurance_piece" ADD CONSTRAINT "endurance_piece_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action$stmt$;
  EXECUTE $stmt$ALTER TABLE "endurance_piece" ADD CONSTRAINT "endurance_piece_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action$stmt$;
  EXECUTE $stmt$CREATE INDEX "endurance_piece_team_idx" ON "endurance_piece" USING btree ("team_id","discipline")$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('c08640642cf31af655662c4dcb1fbf3f1a9ae6417d48bd89bad0d724b79d8b73', 1796781832313);
END
$migration$;

-- Migración 0021_admin_access_team_location
DO $migration$
BEGIN
  IF EXISTS (SELECT 1 FROM drizzle.__drizzle_migrations WHERE hash = '83215f6196767fc742884f90482714f58b0706799fcdcddef117f06d00dce6f4') THEN
    RAISE NOTICE 'Migración 0021_admin_access_team_location ya aplicada, se omite';
    RETURN;
  END IF;
  EXECUTE $stmt$CREATE TYPE "public"."user_access_status" AS ENUM('approved', 'pending', 'rejected')$stmt$;
  EXECUTE $stmt$ALTER TABLE "user" ADD COLUMN "is_admin" boolean DEFAULT false NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "user" ADD COLUMN "access_status" "user_access_status" DEFAULT 'approved' NOT NULL$stmt$;
  EXECUTE $stmt$ALTER TABLE "user" ADD COLUMN "access_decided_at" timestamp$stmt$;
  EXECUTE $stmt$ALTER TABLE "user" ADD COLUMN "access_decided_by" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "team" ADD COLUMN "city" text$stmt$;
  EXECUTE $stmt$ALTER TABLE "team" ADD COLUMN "address" text$stmt$;
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('83215f6196767fc742884f90482714f58b0706799fcdcddef117f06d00dce6f4', 1796836027360);
END
$migration$;
