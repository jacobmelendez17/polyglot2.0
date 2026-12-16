/**
 * Client-safe public surface for `domains/curriculum/conjugation`: language
 * configuration, the deterministic regular-form generator, the known-irregular
 * guard, the rules an administrator's conjugation content must satisfy, and
 * their types.
 * Database access lives in `./conjugation-content-repository.ts`, taken by an
 * injected `DbClient` and bound to the real database by the callers that need
 * it, so nothing here pulls the database client into a browser bundle.
 */
export {
  baseInfinitive,
  findConjugationTense,
  findRegularGroup,
  getConjugationConfig,
  isVerbPartOfSpeech,
  regularGroupOfInfinitive,
} from "./conjugation-config";
export type {
  ConjugationLanguageConfig,
  ConjugationRegularGroup,
  ConjugationSubject,
  ConjugationTense,
} from "./conjugation-config";
export {
  CONJUGATION_CLASSIFICATIONS,
  CONJUGATION_COVERAGE_STATUSES,
  CONJUGATION_EXPLANATION_MAX_LENGTH,
  CONJUGATION_FORM_MAX_LENGTH,
  CONJUGATION_VARIATIONS_MAX,
  conjugationContentSchema,
  conjugationContentsEqual,
  deriveFormOrigins,
  describeGenerationFailure,
  fillMissingFormsFromRules,
  findMissingSubjects,
  formatVariationsText,
  normalizeConjugationContent,
  normalizeConjugationText,
  parseVariationsText,
  validateConjugationContent,
} from "./conjugation-content-rules";
export type {
  ConjugationContent,
  ConjugationContentIssue,
  ConjugationContentIssueCode,
  ConjugationCoverageStatus,
  ConjugationFormContent,
  ConjugationVerbContext,
} from "./conjugation-content-rules";
export type {
  ConjugationClassification,
  ConjugationFormOrigin,
} from "@/db/schema";
export { buildConjugationEditorModel } from "./conjugation-editor-model";
export type {
  ConjugationEditorContent,
  ConjugationEditorForm,
  ConjugationEditorInput,
  ConjugationEditorModel,
  ConjugationEditorRecord,
  ConjugationRecordStatus,
} from "./conjugation-editor-model";
export {
  CONJUGATION_LESSON_ARCHIVE_REASON_MAX,
  CONJUGATION_LESSON_COVERAGE_STATUSES,
  CONJUGATION_LESSON_IRREGULAR_ONLY_FIELDS,
  CONJUGATION_LESSON_KINDS,
  CONJUGATION_LESSON_LIMITS,
  EMPTY_CONJUGATION_LESSON_CONTENT,
  conjugationLessonContentSchema,
  formatLessonKey,
  isLessonContentEmpty,
  lessonContentsEqual,
  lessonFieldLabel,
  normalizeLessonContent,
  normalizeLessonLine,
  normalizeLessonParagraph,
  parseLessonKey,
  validateLessonContent,
} from "./lesson-content-rules";
export type {
  ConjugationLessonAddress,
  ConjugationLessonContent,
  ConjugationLessonCoverageStatus,
  ConjugationLessonExample,
  ConjugationLessonField,
  ConjugationLessonIssue,
  ConjugationLessonIssueCode,
  ConjugationLessonKind,
  ConjugationLessonValidationTarget,
} from "./lesson-content-rules";
export { buildConjugationLessonEditorModel } from "./lesson-editor-model";
export type {
  ConjugationLessonEditorInput,
  ConjugationLessonEditorModel,
  ConjugationLessonRecordStatus,
  ConjugationLessonReference,
} from "./lesson-editor-model";
export {
  breakDownConjugatedForm,
  describeIrregularLesson,
  describeSharedLesson,
} from "./lesson-presentation";
export type { ConjugationFormBreakdown } from "./lesson-presentation";
export {
  CONJUGATION_SENTENCE_KINDS,
  CONJUGATION_SENTENCE_LIMITS,
  SENTENCE_BLANK,
  conjugationSentenceContentSchema,
  normalizeSentenceContent,
  normalizeSentenceLine,
  sentenceContentsEqual,
  splitSentenceAtBlank,
  validateSentenceContent,
} from "./sentence-content-rules";
export type {
  ConjugationSentenceContent,
  ConjugationSentenceField,
  ConjugationSentenceIssue,
  ConjugationSentenceIssueCode,
  ConjugationSentenceKind,
} from "./sentence-content-rules";
export { buildConjugationSentenceEditorModel } from "./sentence-editor-model";
export type {
  ConjugationSentenceCoverage,
  ConjugationSentenceEditorInput,
  ConjugationSentenceEditorModel,
  ConjugationSentenceEditorSentence,
  ConjugationSentenceEditorStatus,
} from "./sentence-editor-model";
export { isKnownIrregularVerb } from "./known-irregular-verbs";
export { generateRegularForms, getRegularEndings } from "./regular-conjugation";
export type {
  RegularFormGenerationFailure,
  RegularFormGenerationResult,
} from "./regular-conjugation";
export type { PublishedConjugationSummary } from "./conjugation-content-repository";
export type {
  ConjugationLessonIdentity,
  PublishedConjugationForms,
  PublishedConjugationLesson,
} from "./lesson-content-repository";
export type { PublishedSentence } from "./sentence-content-repository";
