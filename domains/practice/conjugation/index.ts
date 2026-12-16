/**
 * Client-safe public surface for Grammar Practice's learner side: types and
 * pure, database-free helpers only. Everything that touches the database lives
 * in `./server.ts` (see that file for why).
 */
export {
  CONJUGATION_ANSWER_MAX_LENGTH,
  CONJUGATION_EXERCISE_LABELS,
  CONJUGATION_LESSON_HREF,
  CONJUGATION_MASTERED_EXERCISE_LABELS,
  CONJUGATION_MINIMUM_VERB_STAGE,
  CONJUGATION_SESSION_HREF,
  CONJUGATION_SETUP_HREF,
  CONJUGATION_STAGE_LABELS,
  CONJUGATION_UNLOCK_REQUIRED_VERBS,
  describeConjugationUnlockRequirement,
} from "./conjugation-config";
export {
  buildConjugationLessonHref,
  buildConjugationSessionHref,
  buildConjugationSetupHref,
  parseConjugationSetupParams,
} from "./conjugation-setup-params";
export type {
  ConjugationAnswerResult,
  ConjugationExerciseCellView,
  ConjugationExerciseOutcomeView,
  ConjugationExerciseSessionView,
  ConjugationExerciseSubmitResult,
  ConjugationExerciseView,
  ConjugationSessionStartResult,
  ConjugationSessionStepView,
} from "./conjugation-exercise-types";
export type {
  ConjugationLessonChartRow,
  ConjugationLessonCompletionResult,
  ConjugationLessonEndingRow,
  ConjugationLessonFeedback,
  ConjugationLessonPhase,
  ConjugationLessonQuestionView,
  ConjugationLessonQuizResult,
  ConjugationLessonQuizStats,
  ConjugationLessonReplay,
  ConjugationLessonStartResult,
  ConjugationLessonStudyView,
} from "./conjugation-lesson-types";
export type {
  VerbGrammarProgressView,
  VerbGrammarTenseView,
} from "./conjugation-item-progress";
export type { RawConjugationSearchParams } from "./conjugation-setup-params";
export { ALL_TENSES } from "./conjugation-types";
export type {
  ConjugationClassification,
  ConjugationExerciseKind,
  ConjugationMasteredExercise,
  ConjugationSessionSize,
  ConjugationFilterOptionView,
  ConjugationItemState,
  ConjugationItemView,
  ConjugationLessonStanding,
  ConjugationModeOptionView,
  ConjugationOverviewView,
  ConjugationReadyView,
  ConjugationReplayLessonView,
  ConjugationSessionMode,
  ConjugationSessionPreviewView,
  ConjugationSetupParams,
  ConjugationSetupView,
  ConjugationStage,
  ConjugationTypeFilter,
  ConjugationUnlockSummary,
  ConjugationVerbRowView,
} from "./conjugation-types";
