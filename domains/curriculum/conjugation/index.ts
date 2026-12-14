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
  findConjugationTense,
  getConjugationConfig,
  isVerbPartOfSpeech,
} from "./conjugation-config";
export type {
  ConjugationLanguageConfig,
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
export { isKnownIrregularVerb } from "./known-irregular-verbs";
export { generateRegularForms } from "./regular-conjugation";
export type {
  RegularFormGenerationFailure,
  RegularFormGenerationResult,
} from "./regular-conjugation";
export type { PublishedConjugationSummary } from "./conjugation-content-repository";
