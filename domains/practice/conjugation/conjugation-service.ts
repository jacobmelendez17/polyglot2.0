import type { DbClient } from "@/db/client";
import {
  getConjugationConfig,
  type ConjugationLanguageConfig,
} from "@/domains/curriculum/conjugation";
import { getPublishedConjugationSummaries } from "@/domains/curriculum/conjugation/conjugation-content-repository";
import { getLanguageById } from "@/domains/curriculum/curriculum-repository";
import { resolveUserNow } from "@/domains/users/user-clock";

import { CONJUGATION_VERB_LIST_LIMIT } from "./conjugation-config";
import {
  getConjugationQualifyingStages,
  summarizeConjugationUnlock,
} from "./conjugation-eligibility";
import {
  countQualifyingVerbs,
  listConjugationProgress,
  listVerbCandidates,
  type ConjugationVerbScope,
} from "./conjugation-repository";
import { buildConjugationSetupView } from "./conjugation-setup-view";
import type {
  ConjugationSetupParams,
  ConjugationSetupView,
  ConjugationUnlockSummary,
} from "./conjugation-types";

export type ConjugationFeatureState = {
  config: ConjugationLanguageConfig;
  unlock: ConjugationUnlockSummary;
};

type LearnerScope = {
  userId: string;
  languageId: string;
  /** The learner's NSFW preference, resolved at the server binding (spec 20). */
  includeNsfw: boolean;
};

/**
 * Whether Grammar Practice applies to this learner's active language, and how
 * close they are to it (spec 28 §5.1). Calculated here, on the server, from
 * the database; nothing a browser sends can make a learner "qualify".
 *
 * `null` means the language has no conjugation system configured. That is a
 * supported situation, not an error: the hub shows no Grammar Practice entry
 * point and the setup route says so.
 */
export async function getConjugationFeatureState(
  db: DbClient,
  { userId, languageId, includeNsfw }: LearnerScope,
): Promise<ConjugationFeatureState | null> {
  const language = await getLanguageById(db, languageId);
  const config = language ? getConjugationConfig(language.code) : null;
  if (!config) return null;

  const qualifyingVerbCount = await countQualifyingVerbs(
    db,
    {
      userId,
      languageId,
      verbPartOfSpeech: config.verbPartOfSpeech,
      includeNsfw,
    },
    getConjugationQualifyingStages(),
  );
  return { config, unlock: summarizeConjugationUnlock(qualifyingVerbCount) };
}

/**
 * The Grammar Practice setup page's read model. Reads only: it never writes
 * progress, never touches core vocabulary SRS, and returns no unlock or stage
 * value a client could be tempted to trust.
 *
 * A learner who has not unlocked the feature gets the locked view *before* any
 * verb, content or progress is read, so visiting the URL directly reveals
 * nothing the hub did not.
 *
 * `now` goes through `resolveUserNow`, so a sandbox persona sees its own
 * simulated clock, like every other time-sensitive read.
 */
export async function getConjugationSetup(
  db: DbClient,
  scope: LearnerScope & { params: ConjugationSetupParams },
): Promise<ConjugationSetupView> {
  const feature = await getConjugationFeatureState(db, scope);
  if (!feature) return { status: "unsupported_language" };
  if (!feature.unlock.isUnlocked) {
    return { status: "locked", unlock: feature.unlock };
  }

  const { config, unlock } = feature;
  const verbScope: ConjugationVerbScope = {
    userId: scope.userId,
    languageId: scope.languageId,
    verbPartOfSpeech: config.verbPartOfSpeech,
    includeNsfw: scope.includeNsfw,
  };

  const now = await resolveUserNow(db, scope.userId);
  const { verbs, isTruncated } = await listVerbCandidates(
    db,
    verbScope,
    CONJUGATION_VERB_LIST_LIMIT,
  );
  const learningItemIds = verbs.map((verb) => verb.learningItemId);

  const [content, progress] = await Promise.all([
    getPublishedConjugationSummaries(db, {
      languageId: scope.languageId,
      learningItemIds,
      requiredSubjectCodes: config.subjects.map((subject) => subject.code),
    }),
    listConjugationProgress(db, {
      userId: scope.userId,
      languageId: scope.languageId,
      learningItemIds,
    }),
  ]);

  return buildConjugationSetupView({
    config,
    unlock,
    verbs,
    isVerbListTruncated: isTruncated,
    content,
    progress,
    params: scope.params,
    now,
  });
}
