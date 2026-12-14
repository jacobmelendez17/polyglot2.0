CREATE TABLE "verb_conjugation_drafts" (
	"conjugation_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verb_conjugation_drafts_data_is_object" CHECK (jsonb_typeof("verb_conjugation_drafts"."data") = 'object')
);
--> statement-breakpoint
ALTER TABLE "verb_conjugation_forms" ADD COLUMN "accepted_variations" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "verb_conjugations" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "verb_conjugations" ADD COLUMN "explanation" text;--> statement-breakpoint
ALTER TABLE "verb_conjugation_drafts" ADD CONSTRAINT "verb_conjugation_drafts_conjugation_id_verb_conjugations_id_fk" FOREIGN KEY ("conjugation_id") REFERENCES "public"."verb_conjugations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verb_conjugation_drafts" ADD CONSTRAINT "verb_conjugation_drafts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "verb_conjugation_drafts_created_by_idx" ON "verb_conjugation_drafts" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "verb_conjugations" ADD CONSTRAINT "verb_conjugations_explanation_not_blank" CHECK ("verb_conjugations"."explanation" is null or length(btrim("verb_conjugations"."explanation")) > 0);--> statement-breakpoint
ALTER TABLE "verb_conjugations" ADD CONSTRAINT "verb_conjugations_version_positive" CHECK ("verb_conjugations"."version" > 0);