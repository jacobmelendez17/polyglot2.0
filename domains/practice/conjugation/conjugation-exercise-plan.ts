import { exerciseKindForStage } from "./conjugation-schedule";
import type {
  ConjugationExerciseKind,
  ConjugationMasteredExercise,
  ConjugationStage,
} from "./conjugation-types";

/**
 * Choosing what a Grammar Practice session practices (spec 28 §7, §9, owner
 * decisions 2026-12-15). Pure: the setup read model hands in its pool, already
 * limited to what the mode and filters allow, and this decides the order and
 * the size. Nothing here can make an item practiceable that the pool did not
 * already say was — there are no early reviews, and nothing waiting for its
 * next review is ever in a pool.
 */

/** What the planner needs to know about one practiceable item. */
export type SessionPoolItem = {
  state: "new" | "reviewable" | "mastered";
  /** The learner's stage; `null` for a new item, which has not entered the progression. */
  stage: ConjugationStage | null;
  nextReviewAt: Date | null;
};

const STATE_RANK: Record<SessionPoolItem["state"], number> = {
  reviewable: 0,
  new: 1,
  mastered: 2,
};

/**
 * The items a session practices: **due items first, oldest first** (one with no
 * date set has been waiting longest), **then new items in curriculum order**,
 * then Mastered ones; cut to `size` items. The pool arrives in curriculum
 * order and the sort is stable, so ties keep it.
 */
export function selectSessionItems<T extends SessionPoolItem>(
  pool: readonly T[],
  size: number,
): T[] {
  return pool
    .map((item, order) => ({ item, order }))
    .sort((a, b) => {
      const rank = STATE_RANK[a.item.state] - STATE_RANK[b.item.state];
      if (rank !== 0) return rank;
      if (a.item.state === "reviewable") {
        const aTime =
          a.item.nextReviewAt?.getTime() ?? Number.NEGATIVE_INFINITY;
        const bTime =
          b.item.nextReviewAt?.getTime() ?? Number.NEGATIVE_INFINITY;
        if (aTime !== bTime) return aTime < bTime ? -1 : 1;
      }
      return a.order - b.order;
    })
    .slice(0, Math.max(0, size))
    .map(({ item }) => item);
}

/**
 * The exercises one selected item is practiced with. A new item gets its first
 * chart; a due item gets the exercise its stage asks for; a Mastered item gets
 * what the learner chose, and only the exercises that have content — a sentence
 * exercise with no published set is left out rather than faked.
 */
export function exercisesForItem(
  item: SessionPoolItem,
  masteredExercise: ConjugationMasteredExercise,
  availableSentenceKinds: ReadonlySet<ConjugationExerciseKind>,
): ConjugationExerciseKind[] {
  if (item.state === "new") return ["chart"];
  if (item.state === "reviewable") {
    const kind = item.stage ? exerciseKindForStage(item.stage) : null;
    return kind ? [kind] : [];
  }
  const wanted: ConjugationExerciseKind[] =
    masteredExercise === "all"
      ? ["chart", "simple", "complex"]
      : [masteredExercise];
  return wanted.filter(
    (kind) => kind === "chart" || availableSentenceKinds.has(kind),
  );
}

export type ConjugationSessionStep = {
  /** Stable within a session: the verb, the tense and the exercise. */
  stepId: string;
  learningItemId: string;
  tenseCode: string;
  kind: ConjugationExerciseKind;
  /** Practice of a Mastered item: it changes nothing, whatever the answers. */
  isSupplemental: boolean;
};

export function buildStepId(
  learningItemId: string,
  tenseCode: string,
  kind: ConjugationExerciseKind,
): string {
  return `${learningItemId}:${tenseCode}:${kind}`;
}
