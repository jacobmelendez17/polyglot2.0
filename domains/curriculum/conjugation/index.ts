/**
 * Client-safe public surface for `domains/curriculum/conjugation`: language
 * configuration, the deterministic regular-form generator, and their types.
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
export { generateRegularForms } from "./regular-conjugation";
export type {
  RegularFormGenerationFailure,
  RegularFormGenerationResult,
} from "./regular-conjugation";
export type { PublishedConjugationSummary } from "./conjugation-content-repository";
