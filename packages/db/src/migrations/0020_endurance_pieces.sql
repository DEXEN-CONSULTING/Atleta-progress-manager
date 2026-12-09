CREATE TABLE "endurance_piece" (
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
);
--> statement-breakpoint
ALTER TABLE "endurance_piece" ADD CONSTRAINT "endurance_piece_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "endurance_piece" ADD CONSTRAINT "endurance_piece_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "endurance_piece_team_idx" ON "endurance_piece" USING btree ("team_id","discipline");