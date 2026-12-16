import type { DbClient } from "@/db/client";
import {
  getConjugationConfig,
  type ConjugationLanguageConfig,
} from "@/domains/curriculum/conjugation";
import { getPublishedConjugationSummaries } from "@/domains/curriculum/conjugation/conjugation-content-repository";
import { listPublishedLessonIdentities } from "@/domains/curriculum/conjugation/lesson-content-repository";
import { listCompleteSentenceSets } from "@/domains/curriculum/conjugation/sentence-content-repository";
import { getLanguageById } from "@/domains/curriculum/curriculum-repository";
import { resolveUserNow } from "@/domains/users/user-clock";

import {
  CONJUGATION_VERB_LIST_LIMIT,
  DEFAULT_CONJUGATION_MODE,
} from "./conjugation-config";
import {
  getConjugationQualifyingStages,
  summarizeConjugationUnlock,
} from "./conjugation-eligibility";
import { listConjugationStatistics } from "./conjugation-attempt-repository";
import {
  buildVerbGrammarProgressView,
  type VerbGrammarProgressView,
} from "./conjugation-item-progress";
import {
  countQualifyingVerbs,
  getItemLanguageId,
  getVerbCandidate,
  listCompletedLessonIdentities,
  listConjugationProgress,
  listVerbCandidates,
  type ConjugationVerbScope,
} from "./conjugation-repository";
import {
  buildConjugationSetupView,
  type ConjugationSetupInput,
} from "./conjugation-setup-view";
import {
  ALL_TENSES,
  type ConjugationSetupParams,
  type ConjugationSetupView,
  type ConjugationUnlockSummary,
  type ConjugationVerbCandidate,
} from "./conjugation-types";

export type ConjugationFeatureState = {
  config: ConjugationLanguageConfig;
  unlock: ConjugationUnlockSummary;
};

export type LearnerScope = {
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

/** What the setup page and a lesson session are both built from, or why there is none. */
export type ConjugationSetupData =
  | { status: "unsupported_language" }
  | { status: "locked"; unlock: ConjugationUnlockSummary }
  | { status: "ready"; input: ConjugationSetupInput };

/**
 * Reads everything the setup read model — and a lesson session — is composed
 * from, for one learner: their verbs, the published content, their progress,
 * and the lessons on record. Reads only: it never writes progress, never
 * touches core vocabulary SRS, and returns no unlock or stage value a client
 * could be tempted to trust.
 *
 * A learner who has not unlocked the feature gets `locked` *before* any verb,
 * content, lesson or progress is read, so visiting a URL directly reveals
 * nothing the hub did not.
 *
 * `now` defaults to `resolveUserNow`, so a sandbox persona sees its own
 * simulated clock, like every other time-sensitive read.
 */
export async function loadConjugationSetupInput(
  db: DbClient,
  scope: LearnerScope & { params: ConjugationSetupParams; now?: Date },
): Promise<ConjugationSetupData> {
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

  const now = scope.now ?? (await resolveUserNow(db, scope.userId));
  const { verbs, isTruncated } = await listVerbCandidates(
    db,
    verbScope,
    CONJUGATION_VERB_LIST_LIMIT,
  );
  const learningItemIds = verbs.map((verb) => verb.learningItemId);

  const requiredSubjectCodes = config.subjects.map((subject) => subject.code);
  const [content, progress, published, completed, sentenceSets] =
    await Promise.all([
      getPublishedConjugationSummaries(db, {
        languageId: scope.languageId,
        learningItemIds,
        requiredSubjectCodes,
      }),
      listConjugationProgress(db, {
        userId: scope.userId,
        languageId: scope.languageId,
        learningItemIds,
      }),
      listPublishedLessonIdentities(db, scope.languageId),
      listCompletedLessonIdentities(db, {
        userId: scope.userId,
        languageId: scope.languageId,
      }),
      listCompleteSentenceSets(db, {
        userId: scope.userId,
        languageId: scope.languageId,
        learningItemIds,
        requiredSubjectCodes,
      }),
    ]);

  return {
    status: "ready",
    input: {
      config,
      unlock,
      verbs,
      isVerbListTruncated: isTruncated,
      content,
      progress,
      lessons: { published, completed },
      sentenceSets,
      params: scope.params,
      now,
    },
  };
}

/** The Grammar Practice setup page's read model (spec 28 §7). */
export async function getConjugationSetup(
  db: DbClient,
  scope: LearnerScope & { params: ConjugationSetupParams },
): Promise<ConjugationSetupView> {
  const data = await loadConjugationSetupInput(db, scope);
  if (data.status === "unsupported_language") return data;
  if (data.status === "locked") return data;
  return buildConjugationSetupView(data.input);
}

/** The filters a single verb is read under: none. Every tense of the verb is wanted, whatever the learner last picked. */
const SINGLE_VERB_PARAMS: ConjugationSetupParams = {
  mode: DEFAULT_CONJUGATION_MODE,
  tense: ALL_TENSES,
  type: "all",
  verbIds: [],
};

/**
 * What the setup read model is composed from, for one verb: the same content,
 * progress, lessons and sentence sets the full list loads, narrowed to the verb
 * — so a decision about one verb (may it be practiced? what does its page show?)
 * is made by the very rules the setup page applies to the whole list.
 *
 * `null` when none applies: the language has no conjugation system, the learner
 * has not unlocked Grammar Practice, or the word is not a verb they may see. All
 * three read the same to a caller, so an id reveals nothing the setup page does
 * not.
 */
export async function loadVerbSetupInput(
  db: DbClient,
  scope: LearnerScope & { learningItemId: string; now: Date },
): Promise<{
  input: ConjugationSetupInput;
  verb: ConjugationVerbCandidate;
} | null> {
  const feature = await getConjugationFeatureState(db, scope);
  if (!feature?.unlock.isUnlocked) return null;
  const { config, unlock } = feature;

  const verb = await getVerbCandidate(
    db,
    {
      userId: scope.userId,
      languageId: scope.languageId,
      verbPartOfSpeech: config.verbPartOfSpeech,
      includeNsfw: scope.includeNsfw,
    },
    scope.learningItemId,
  );
  if (!verb) return null;

  const requiredSubjectCodes = config.subjects.map((subject) => subject.code);
  const learningItemIds = [verb.learningItemId];
  const [content, progress, published, completed, sentenceSets] =
    await Promise.all([
      getPublishedConjugationSummaries(db, {
        languageId: scope.languageId,
        learningItemIds,
        requiredSubjectCodes,
      }),
      listConjugationProgress(db, {
        userId: scope.userId,
        languageId: scope.languageId,
        learningItemIds,
      }),
      listPublishedLessonIdentities(db, scope.languageId),
      listCompletedLessonIdentities(db, {
        userId: scope.userId,
        languageId: scope.languageId,
      }),
      listCompleteSentenceSets(db, {
        userId: scope.userId,
        languageId: scope.languageId,
        learningItemIds,
        requiredSubjectCodes,
      }),
    ]);

  return {
    verb,
    input: {
      config,
      unlock,
      verbs: [verb],
      isVerbListTruncated: false,
      content,
      progress,
      lessons: { published, completed },
      sentenceSets,
      params: SINGLE_VERB_PARAMS,
      now: scope.now,
    },
  };
}

/**
 * A verb's own Grammar Practice progress, for its item page (spec 28 §18):
 * where each tense stands and how the learner has done in it. Read from the
 * same rules as the setup page, but kept apart from core vocabulary SRS — its
 * own stages, its own accuracy — so the two can never be mistaken for each
 * other. A read; it changes nothing.
 *
 * `null` for anything that is not a verb this learner has a Grammar Practice
 * standing in: a non-verb, a language without conjugation, a feature not yet
 * unlocked. The page then shows nothing, never an empty box.
 */
export async function getVerbGrammarProgress(
  db: DbClient,
  scope: {
    userId: string;
    learningItemId: string;
    includeNsfw: boolean;
    now?: Date;
  },
): Promise<VerbGrammarProgressView | null> {
  const languageId = await getItemLanguageId(db, scope.learningItemId);
  if (!languageId) return null;

  const now = scope.now ?? (await resolveUserNow(db, scope.userId));
  const loaded = await loadVerbSetupInput(db, { ...scope, languageId, now });
  if (!loaded) return null;

  const view = buildConjugationSetupView(loaded.input);
  if (view.status !== "ready") return null;
  const row = view.verbs.find(
    (candidate) => candidate.learningItemId === loaded.verb.learningItemId,
  );
  if (!row) return null;

  // A verb below Familiar 1 has no practice behind it to count.
  const statistics = row.isEligible
    ? await listConjugationStatistics(db, {
        userId: scope.userId,
        learningItemId: row.learningItemId,
      })
    : [];
  return buildVerbGrammarProgressView(row, statistics);
}
