CREATE TYPE "public"."conjugation_lesson_kind" AS ENUM('shared', 'irregular');--> statement-breakpoint
CREATE TABLE "conjugation_lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"language_id" uuid NOT NULL,
	"tense_code" text NOT NULL,
	"kind" "conjugation_lesson_kind" NOT NULL,
	"group_code" text,
	"conjugation_id" uuid,
	"status" "curriculum_status" DEFAULT 'pending' NOT NULL,
	"content" jsonb NOT NULL,
	"draft" jsonb,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conjugation_lessons_id_language_key" UNIQUE("id","language_id"),
	CONSTRAINT "conjugation_lessons_shared_key" UNIQUE("language_id","tense_code","group_code"),
	CONSTRAINT "conjugation_lessons_conjugation_key" UNIQUE("conjugation_id"),
	CONSTRAINT "conjugation_lessons_kind_target" CHECK (("conjugation_lessons"."kind" = 'shared' and "conjugation_lessons"."group_code" is not null and "conjugation_lessons"."conjugation_id" is null)
        or ("conjugation_lessons"."kind" = 'irregular' and "conjugation_lessons"."conjugation_id" is not null and "conjugation_lessons"."group_code" is null)),
	CONSTRAINT "conjugation_lessons_tense_code_not_blank" CHECK (length(btrim("conjugation_lessons"."tense_code")) > 0),
	CONSTRAINT "conjugation_lessons_group_code_not_blank" CHECK ("conjugation_lessons"."group_code" is null or length(btrim("conjugation_lessons"."group_code")) > 0),
	CONSTRAINT "conjugation_lessons_content_is_object" CHECK (jsonb_typeof("conjugation_lessons"."content") = 'object'),
	CONSTRAINT "conjugation_lessons_draft_is_object" CHECK ("conjugation_lessons"."draft" is null or jsonb_typeof("conjugation_lessons"."draft") = 'object'),
	CONSTRAINT "conjugation_lessons_version_positive" CHECK ("conjugation_lessons"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "user_conjugation_lesson_completions" (
	"user_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"language_id" uuid NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_conjugation_lesson_completions_pkey" PRIMARY KEY("user_id","lesson_id")
);
--> statement-breakpoint
ALTER TABLE "conjugation_lessons" ADD CONSTRAINT "conjugation_lessons_language_id_languages_id_fk" FOREIGN KEY ("language_id") REFERENCES "public"."languages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conjugation_lessons" ADD CONSTRAINT "conjugation_lessons_conjugation_id_verb_conjugations_id_fk" FOREIGN KEY ("conjugation_id") REFERENCES "public"."verb_conjugations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_conjugation_lesson_completions" ADD CONSTRAINT "user_conjugation_lesson_completions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_conjugation_lesson_completions" ADD CONSTRAINT "user_conjugation_lesson_completions_lesson_language_fk" FOREIGN KEY ("lesson_id","language_id") REFERENCES "public"."conjugation_lessons"("id","language_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_conjugation_lesson_completions_user_language_idx" ON "user_conjugation_lesson_completions" USING btree ("user_id","language_id");