CREATE TYPE "public"."conjugation_classification" AS ENUM('regular', 'irregular');--> statement-breakpoint
CREATE TYPE "public"."conjugation_form_origin" AS ENUM('generated', 'authored');--> statement-breakpoint
CREATE TYPE "public"."conjugation_stage" AS ENUM('stage_1', 'stage_2', 'stage_3', 'mastered');--> statement-breakpoint
CREATE TABLE "user_conjugation_progress" (
	"user_id" uuid NOT NULL,
	"learning_item_id" uuid NOT NULL,
	"language_id" uuid NOT NULL,
	"tense_code" text NOT NULL,
	"stage" "conjugation_stage" NOT NULL,
	"next_review_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_conjugation_progress_pkey" PRIMARY KEY("user_id","learning_item_id","tense_code")
);
--> statement-breakpoint
CREATE TABLE "verb_conjugation_forms" (
	"conjugation_id" uuid NOT NULL,
	"subject_code" text NOT NULL,
	"form" text NOT NULL,
	"origin" "conjugation_form_origin" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verb_conjugation_forms_conjugation_id_subject_code_pk" PRIMARY KEY("conjugation_id","subject_code"),
	CONSTRAINT "verb_conjugation_forms_form_not_blank" CHECK (length(btrim("verb_conjugation_forms"."form")) > 0)
);
--> statement-breakpoint
CREATE TABLE "verb_conjugations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learning_item_id" uuid NOT NULL,
	"language_id" uuid NOT NULL,
	"tense_code" text NOT NULL,
	"classification" "conjugation_classification" NOT NULL,
	"status" "curriculum_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verb_conjugations_item_tense_key" UNIQUE("learning_item_id","tense_code"),
	CONSTRAINT "verb_conjugations_tense_code_not_blank" CHECK (length(btrim("verb_conjugations"."tense_code")) > 0)
);
--> statement-breakpoint
ALTER TABLE "user_conjugation_progress" ADD CONSTRAINT "user_conjugation_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_conjugation_progress" ADD CONSTRAINT "user_conjugation_progress_learning_item_language_fk" FOREIGN KEY ("learning_item_id","language_id") REFERENCES "public"."learning_items"("id","language_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verb_conjugation_forms" ADD CONSTRAINT "verb_conjugation_forms_conjugation_id_verb_conjugations_id_fk" FOREIGN KEY ("conjugation_id") REFERENCES "public"."verb_conjugations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verb_conjugations" ADD CONSTRAINT "verb_conjugations_learning_item_language_fk" FOREIGN KEY ("learning_item_id","language_id") REFERENCES "public"."learning_items"("id","language_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_conjugation_progress_due_review_idx" ON "user_conjugation_progress" USING btree ("user_id","language_id","next_review_at");