import { z } from "zod";

import { CONJUGATION_MAX_SELECTED_VERBS } from "./conjugation-config";
import {
  CONJUGATION_MASTERED_EXERCISES,
  CONJUGATION_SESSION_MODES,
  CONJUGATION_SESSION_SIZES,
  CONJUGATION_TYPE_FILTERS,
} from "./conjugation-types";

/**
 * The signed ephemeral state of one lesson in a Grammar Practice session
 * (spec 28 §8), shaped like spec 07's lesson state and checked the same way:
 * the decoded payload is validated at the trust boundary, so a token that was
 * signed by this server but is not a conjugation-lesson state is still refused.
 *
 * What it holds is only what the server cannot cheaply re-derive and nothing
 * the learner could use to answer: which lesson, which verb illustrates it, how
 * far through the quiz they are, and the filters the session began with (so the
 * server can say what comes next without trusting a client for it). It never
 * holds an expected answer — every answer is graded from the published forms.
 */

export const conjugationLessonPhaseSchema = z.enum([
  "study",
  "quiz",
  "complete",
]);

const setupParamsSchema = z.object({
  mode: z.enum(CONJUGATION_SESSION_MODES),
  tense: z.string().min(1).max(64),
  type: z.enum(CONJUGATION_TYPE_FILTERS),
  verbIds: z
    .array(z.string().min(1).max(64))
    .max(CONJUGATION_MAX_SELECTED_VERBS),
  size: z
    .number()
    .refine((value) =>
      (CONJUGATION_SESSION_SIZES as readonly number[]).includes(value),
    )
    .transform((value) => value as (typeof CONJUGATION_SESSION_SIZES)[number])
    .optional(),
  exercise: z.enum(CONJUGATION_MASTERED_EXERCISES).optional(),
});

const quizQuestionSchema = z.object({
  id: z.string().min(1),
  subjectCode: z.string().min(1),
});

const quizStateSchema = z.object({
  questions: z.array(quizQuestionSchema).min(1),
  satisfiedQuestionIds: z.array(z.string().min(1)),
  /** What is still to be answered, in order. A wrong answer is put back later in it. */
  queue: z.array(z.string().min(1)),
  attempts: z.number().int().min(0),
  correctAttempts: z.number().int().min(0),
});

export const conjugationLessonStateSchema = z.object({
  /** Tells this payload apart from any other state signed with the same key. */
  purpose: z.literal("conjugation-lesson"),
  sessionId: z.string().min(1),
  userId: z.string().min(1),
  languageId: z.string().min(1),
  languageCode: z.string().min(1),
  params: setupParamsSchema,
  lesson: z.object({
    kind: z.enum(["shared", "irregular"]),
    tenseCode: z.string().min(1),
    /** Shared lessons: the regular group. */
    groupCode: z.string().min(1).nullable(),
    /** The verb that illustrates the lesson and supplies the quiz's answers. For an irregular lesson it is also the lesson's own verb. */
    teachingVerb: z.object({
      learningItemId: z.string().min(1),
      infinitive: z.string().min(1),
      meaning: z.string(),
    }),
  }),
  phase: conjugationLessonPhaseSchema,
  quiz: quizStateSchema.optional(),
  issuedAt: z.number().int().positive(),
  expiresAt: z.number().int().positive(),
});

export type ConjugationLessonState = z.infer<
  typeof conjugationLessonStateSchema
>;
export type ConjugationLessonQuizState = z.infer<typeof quizStateSchema>;
