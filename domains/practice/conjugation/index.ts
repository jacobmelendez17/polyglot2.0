/**
 * Client-safe public surface for Grammar Practice's learner side: types and
 * pure, database-free helpers only. Everything that touches the database lives
 * in `./server.ts` (see that file for why).
 */
export {
  CONJUGATION_MINIMUM_VERB_STAGE,
  CONJUGATION_SETUP_HREF,
  CONJUGATION_STAGE_LABELS,
  CONJUGATION_UNLOCK_REQUIRED_VERBS,
  describeConjugationUnlockRequirement,
} from "./conjugation-config";
export {
  buildConjugationSetupHref,
  parseConjugationSetupParams,
} from "./conjugation-setup-params";
export type { RawConjugationSearchParams } from "./conjugation-setup-params";
export { ALL_TENSES } from "./conjugation-types";
export type {
  ConjugationClassification,
  ConjugationFilterOptionView,
  ConjugationItemState,
  ConjugationItemView,
  ConjugationModeOptionView,
  ConjugationOverviewView,
  ConjugationReadyView,
  ConjugationSessionMode,
  ConjugationSessionPreviewView,
  ConjugationSetupParams,
  ConjugationSetupView,
  ConjugationStage,
  ConjugationTypeFilter,
  ConjugationUnlockSummary,
  ConjugationVerbRowView,
} from "./conjugation-types";
