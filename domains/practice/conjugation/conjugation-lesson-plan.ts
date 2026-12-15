import {
  regularGroupOfInfinitive,
  type ConjugationLanguageConfig,
  type ConjugationLessonAddress,
  type ConjugationLessonIdentity,
} from "@/domains/curriculum/conjugation";

import { isVerbEligibleForConjugation } from "./conjugation-eligibility";
import type {
  ConjugationClassification,
  ConjugationContentEntry,
  ConjugationLessonStanding,
  ConjugationVerbCandidate,
} from "./conjugation-types";

/**
 * Which lesson teaches which item (spec 28 §8), as pure functions of the
 * learner's verbs, the published content and the lessons on record. Nothing
 * here reads a database or a clock.
 *
 * A lesson is one of two kinds. A **shared** lesson teaches a regular pattern —
 * every regular verb with the same infinitive ending in a tense — so a learner
 * takes it once, not once per verb. An **irregular** lesson belongs to one verb
 * (spec 28 §8.2). Which a verb needs is the administrator's classification of
 * its published conjugation, never a guess from its spelling: a verb
 * classified irregular needs its own lesson even though its infinitive ends in
 * `-ar`.
 */

/** A lesson, as the learner sees it addressed: which one, in which tense. */
export type ConjugationLessonRef = {
  address: ConjugationLessonAddress;
  tenseCode: string;
};

/** A stable string for one lesson in one tense, for sets and maps. */
export function lessonRefKey(ref: ConjugationLessonRef): string {
  return ref.address.kind === "shared"
    ? `shared:${ref.address.groupCode}:${ref.tenseCode}`
    : `irregular:${ref.address.learningItemId}:${ref.tenseCode}`;
}

/** The lesson a stored lesson is, or `null` for a row too incomplete to address (a shared lesson without a group, an irregular one without its verb). */
export function lessonRefFromIdentity(
  identity: ConjugationLessonIdentity,
): ConjugationLessonRef | null {
  if (identity.kind === "shared") {
    return identity.groupCode
      ? {
          address: { kind: "shared", groupCode: identity.groupCode },
          tenseCode: identity.tenseCode,
        }
      : null;
  }
  return identity.learningItemId
    ? {
        address: { kind: "irregular", learningItemId: identity.learningItemId },
        tenseCode: identity.tenseCode,
      }
    : null;
}

/**
 * The lesson a verb's conjugation in one tense needs: its own when an
 * administrator classified it irregular, otherwise the shared lesson for its
 * infinitive's group. `null` for a regular verb whose infinitive has no group
 * (a phrase, say) — no lesson can teach it, so it is not offered.
 */
export function resolveLessonRef({
  config,
  verb,
  tenseCode,
  classification,
}: {
  config: ConjugationLanguageConfig;
  verb: Pick<ConjugationVerbCandidate, "learningItemId" | "infinitive">;
  tenseCode: string;
  classification: ConjugationClassification;
}): ConjugationLessonRef | null {
  if (classification === "irregular") {
    return {
      address: { kind: "irregular", learningItemId: verb.learningItemId },
      tenseCode,
    };
  }
  const group = regularGroupOfInfinitive(config, verb.infinitive);
  return group
    ? { address: { kind: "shared", groupCode: group.code }, tenseCode }
    : null;
}

/** The lessons that can be taken now, and the lessons this learner has completed, each as {@link lessonRefKey}s. */
export type ConjugationLessonSets = {
  published: ReadonlySet<string>;
  completed: ReadonlySet<string>;
};

export type ConjugationLessonRecords = {
  /** Every lesson currently published in the language. */
  published: readonly ConjugationLessonIdentity[];
  /** Every lesson this learner has completed, whatever has become of it since. */
  completed: readonly ConjugationLessonIdentity[];
};

export function buildLessonSets(
  records: ConjugationLessonRecords,
): ConjugationLessonSets {
  const keysOf = (identities: readonly ConjugationLessonIdentity[]) =>
    new Set(
      identities.flatMap((identity) => {
        const ref = lessonRefFromIdentity(identity);
        return ref ? [lessonRefKey(ref)] : [];
      }),
    );
  return {
    published: keysOf(records.published),
    completed: keysOf(records.completed),
  };
}

/**
 * Where the learner stands with one lesson. Completed wins over published: a
 * learner who has been taught a lesson stays taught if it is later withdrawn,
 * since nothing they did depended on text that has since changed.
 */
export function resolveLessonStanding(
  ref: ConjugationLessonRef | null,
  sets: ConjugationLessonSets,
): ConjugationLessonStanding {
  if (!ref) return "not_ready";
  const key = lessonRefKey(ref);
  if (sets.completed.has(key)) return "done";
  return sets.published.has(key) ? "needed" : "not_ready";
}

/** The verb a lesson is illustrated with: its chart is the lesson's worked example, and its forms are the quiz. */
export type ConjugationTeachingVerb = {
  learningItemId: string;
  infinitive: string;
  meaning: string;
};

/**
 * The verb that illustrates a lesson. For an irregular lesson that is its own
 * verb. For a shared lesson it is the earliest verb in curriculum order — the
 * list is already in that order — that this learner is eligible for, whose
 * published, complete conjugation is regular, and whose infinitive is in the
 * lesson's group. Earliest, so the example is the word the learner met first,
 * and a fixed rule, so the same learner sees the same example every time and
 * filters or ticked verbs never change it.
 *
 * Because it is the earliest verb that itself *needs this lesson*, a lesson
 * with a new item to teach always has a teaching verb.
 */
export function chooseTeachingVerb({
  config,
  ref,
  verbs,
  content,
}: {
  config: ConjugationLanguageConfig;
  ref: ConjugationLessonRef;
  verbs: readonly ConjugationVerbCandidate[];
  content: readonly ConjugationContentEntry[];
}): ConjugationTeachingVerb | null {
  const wanted = lessonRefKey(ref);
  const classificationOf = new Map(
    content.map((entry) => [
      `${entry.learningItemId}:${entry.tenseCode}`,
      entry.classification,
    ]),
  );
  for (const verb of verbs) {
    if (!isVerbEligibleForConjugation(verb.highestSrsStageReached)) continue;
    const classification = classificationOf.get(
      `${verb.learningItemId}:${ref.tenseCode}`,
    );
    if (!classification) continue;
    const verbRef = resolveLessonRef({
      config,
      verb,
      tenseCode: ref.tenseCode,
      classification,
    });
    if (verbRef && lessonRefKey(verbRef) === wanted) {
      return {
        learningItemId: verb.learningItemId,
        infinitive: verb.infinitive,
        meaning: verb.meaning,
      };
    }
  }
  return null;
}

/** One lesson a session would teach, with the verb that illustrates it. */
export type ConjugationLessonPlanEntry = {
  ref: ConjugationLessonRef;
  teachingVerb: ConjugationTeachingVerb;
};

/**
 * The lessons a session must begin with: one per lesson the pool's new items
 * still need, in the order the pool first needs them (the pool is in
 * curriculum order, so the learner meets patterns in the order they met the
 * verbs). A lesson two items share appears once.
 */
export function planPendingLessons({
  config,
  needed,
  verbs,
  content,
}: {
  config: ConjugationLanguageConfig;
  /** The lessons the pool's new items need, one entry per item, in pool order. */
  needed: readonly ConjugationLessonRef[];
  verbs: readonly ConjugationVerbCandidate[];
  content: readonly ConjugationContentEntry[];
}): ConjugationLessonPlanEntry[] {
  const seen = new Set<string>();
  const plan: ConjugationLessonPlanEntry[] = [];
  for (const ref of needed) {
    const key = lessonRefKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    const teachingVerb = chooseTeachingVerb({ config, ref, verbs, content });
    // Unreachable for a lesson an item needs (see `chooseTeachingVerb`), and
    // skipped rather than thrown: a plan that omits a lesson it cannot teach is
    // safe, one that fails the whole page is not.
    if (teachingVerb) plan.push({ ref, teachingVerb });
  }
  return plan;
}
