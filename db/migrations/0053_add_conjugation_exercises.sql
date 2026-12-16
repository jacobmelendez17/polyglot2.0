CREATE TYPE "public"."conjugation_attempt_status" AS ENUM('in_progress', 'finished');--> statement-breakpoint
CREATE TYPE "public"."conjugation_exercise_kind" AS ENUM('chart', 'simple', 'complex');--> statement-breakpoint
CREATE TABLE "conjugation_sentences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learning_item_id" uuid NOT NULL,
	"language_id" uuid NOT NULL,
	"tense_code" text NOT NULL,
	"subject_code" text NOT NULL,
	"kind" "conjugation_exercise_kind" NOT NULL,
	"status" "curriculum_status" DEFAULT 'pending' NOT NULL,
	"text" text NOT NULL,
	"translation" text NOT NULL,
	"answer" text NOT NULL,
	"accepted_variations" text[] DEFAULT '{}'::text[] NOT NULL,
	"available_from_level" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conjugation_sentences_kind_is_sentence" CHECK ("conjugation_sentences"."kind" in ('simple', 'complex')),
	CONSTRAINT "conjugation_sentences_tense_code_not_blank" CHECK (length(btrim("conjugation_sentences"."tense_code")) > 0),
	CONSTRAINT "conjugation_sentences_subject_code_not_blank" CHECK (length(btrim("conjugation_sentences"."subject_code")) > 0),
	CONSTRAINT "conjugation_sentences_text_not_blank" CHECK (length(btrim("conjugation_sentences"."text")) > 0),
	CONSTRAINT "conjugation_sentences_translation_not_blank" CHECK (length(btrim("conjugation_sentences"."translation")) > 0),
	CONSTRAINT "conjugation_sentences_answer_not_blank" CHECK (length(btrim("conjugation_sentences"."answer")) > 0),
	CONSTRAINT "conjugation_sentences_available_from_level_positive" CHECK ("conjugation_sentences"."available_from_level" > 0),
	CONSTRAINT "conjugation_sentences_version_positive" CHECK ("conjugation_sentences"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "user_conjugation_answers" (
	"attempt_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"subject_code" text NOT NULL,
	"try_number" integer NOT NULL,
	"answer" text NOT NULL,
	"is_correct" boolean NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_conjugation_answers_pkey" PRIMARY KEY("attempt_id","sequence"),
	CONSTRAINT "user_conjugation_answers_try_key" UNIQUE("attempt_id","subject_code","try_number"),
	CONSTRAINT "user_conjugation_answers_sequence_positive" CHECK ("user_conjugation_answers"."sequence" > 0),
	CONSTRAINT "user_conjugation_answers_try_positive" CHECK ("user_conjugation_answers"."try_number" > 0),
	CONSTRAINT "user_conjugation_answers_answer_length" CHECK (length("user_conjugation_answers"."answer") <= 200)
);
--> statement-breakpoint
CREATE TABLE "user_conjugation_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"learning_item_id" uuid NOT NULL,
	"language_id" uuid NOT NULL,
	"tense_code" text NOT NULL,
	"kind" "conjugation_exercise_kind" NOT NULL,
	"is_supplemental" boolean DEFAULT false NOT NULL,
	"stage_before" "conjugation_stage" NOT NULL,
	"status" "conjugation_attempt_status" DEFAULT 'in_progress' NOT NULL,
	"prompts" jsonb,
	"is_clean" boolean,
	"stage_after" "conjugation_stage",
	"next_review_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_conjugation_attempts_prompts_is_array" CHECK ("user_conjugation_attempts"."prompts" is null or jsonb_typeof("user_conjugation_attempts"."prompts") = 'array'),
	CONSTRAINT "user_conjugation_attempts_finished_consistent" CHECK (("user_conjugation_attempts"."status" = 'finished') = ("user_conjugation_attempts"."finished_at" is not null and "user_conjugation_attempts"."is_clean" is not null))
);
--> statement-breakpoint
ALTER TABLE "practice_sessions" ADD COLUMN "source_session_id" uuid;--> statement-breakpoint
ALTER TABLE "conjugation_sentences" ADD CONSTRAINT "conjugation_sentences_learning_item_language_fk" FOREIGN KEY ("learning_item_id","language_id") REFERENCES "public"."learning_items"("id","language_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_conjugation_answers" ADD CONSTRAINT "user_conjugation_answers_attempt_id_user_conjugation_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."user_conjugation_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_conjugation_attempts" ADD CONSTRAINT "user_conjugation_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_conjugation_attempts" ADD CONSTRAINT "user_conjugation_attempts_learning_item_language_fk" FOREIGN KEY ("learning_item_id","language_id") REFERENCES "public"."learning_items"("id","language_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conjugation_sentences_lookup_idx" ON "conjugation_sentences" USING btree ("language_id","learning_item_id","tense_code","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "user_conjugation_attempts_open_key" ON "user_conjugation_attempts" USING btree ("user_id","learning_item_id","tense_code") WHERE "user_conjugation_attempts"."status" = 'in_progress';--> statement-breakpoint
CREATE INDEX "user_conjugation_attempts_user_item_idx" ON "user_conjugation_attempts" USING btree ("user_id","learning_item_id","tense_code","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "practice_sessions_user_source_session_key" ON "practice_sessions" USING btree ("user_id","source_session_id");