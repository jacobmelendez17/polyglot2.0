import {
  describeIrregularLesson,
  describeSharedLesson,
  findConjugationTense,
  type ConjugationLanguageConfig,
} from "@/domains/curriculum/conjugation";
import { SRS_STAGE_LABELS } from "@/domains/srs";
import { formatRelativeTime } from "@/lib/time/format-relative-time";

import {
  CONJUGATION_MINIMUM_VERB_STAGE,
  CONJUGATION_MASTERED_EXERCISE_LABELS,
  CONJUGATION_MODE_DEFINITIONS,
} from "./conjugation-config";
import {
  isVerbEligibleForConjugation,
  resolveConjugationItemState,
} from "./conjugation-eligibility";
import {
  buildStepId,
  exercisesForItem,
  selectSessionItems,
  type ConjugationSessionStep,
  type SessionPoolItem,
} from "./conjugation-exercise-plan";
import { exerciseKindForStage } from "./conjugation-schedule";
import {
  buildLessonSets,
  lessonRefFromIdentity,
  lessonRefKey,
  planPendingLessons,
  resolveLessonRef,
  resolveLessonStanding,
  type ConjugationLessonPlanEntry,
  type ConjugationLessonRecords,
  type ConjugationLessonRef,
} from "./conjugation-lesson-plan";
import {
  buildConjugationLessonHref,
  buildConjugationSessionHref,
  buildConjugationSetupHref,
  resolveMasteredExercise,
  resolveSessionSize,
} from "./conjugation-setup-params";
import {
  ALL_TENSES,
  CONJUGATION_MASTERED_EXERCISES,
  CONJUGATION_SESSION_MODES,
  CONJUGATION_SESSION_SIZES,
  type ConjugationContentEntry,
  type ConjugationExerciseKind,
  type ConjugationFilterOptionView,
  type ConjugationItemState,
  type ConjugationItemView,
  type ConjugationLessonStanding,
  type ConjugationModeOptionView,
  type ConjugationOverviewView,
  type ConjugationProgressEntry,
  type ConjugationReadyView,
  type ConjugationReplayLessonView,
  type ConjugationSessionMode,
  type ConjugationSessionPreviewView,
  type ConjugationSetupParams,
  type ConjugationSetupView,
  type ConjugationStage,
  type ConjugationTypeFilter,
  type ConjugationUnlockSummary,
  type ConjugationVerbCandidate,
  type ConjugationVerbRowView,
} from "./conjugation-types";

export type ConjugationSetupInput = {
  config: ConjugationLanguageConfig;
  unlock: ConjugationUnlockSummary;
  verbs: readonly ConjugationVerbCandidate[];
  isVerbListTruncated: boolean;
  content: readonly ConjugationContentEntry[];
  progress: readonly ConjugationProgressEntry[];
  /** The lessons that can be taken, and the ones this learner has completed. */
  lessons: ConjugationLessonRecords;
  /**
   * The verbs, tenses and sentence kinds that have a complete set of published
   * sentences this learner may be given (one per subject). Left out, nothing
   * has sentences — every Stage 2 and 3 item then waits.
   */
  sentenceSets?: readonly {
    learningItemId: string;
    tenseCode: string;
    kind: Exclude<ConjugationExerciseKind, "chart">;
  }[];
  params: ConjugationSetupParams;
  /** Used only to decide what is due and to word "in 3 days"; never to change anything. */
  now: Date;
};

type WorkingItem = ConjugationItemView & {
  hasContent: boolean;
  /** When the item is next due. Stays inside this module: the learner sees `nextReviewLabel`. */
  nextReviewAt: Date | null;
  /** The sentence exercises this learner could be given for the item now. */
  sentenceKinds: ReadonlySet<Exclude<ConjugationExerciseKind, "chart">>;
  /** The lesson this item needs, or `null` when none can teach it. Stays inside this module. */
  lessonRef: ConjugationLessonRef | null;
  lessonStanding: ConjugationLessonStanding;
};

type WorkingRow = {
  candidate: ConjugationVerbCandidate;
  isEligible: boolean;
  items: WorkingItem[];
};

/**
 * Which item states a mode would practice. Specific mode adds a restriction
 * on top of this — only the ticked verbs — but never widens it: manual
 * selection "must not bypass lesson requirements, SRS scheduling, or
 * curriculum prerequisites" (spec 28 §7.2), so a ticked verb whose items are
 * not due contributes nothing.
 */
const MODE_POOL_STATES: Record<
  ConjugationSessionMode,
  readonly ConjugationItemState[]
> = {
  new: ["new"],
  review: ["reviewable"],
  mixed: ["new", "reviewable"],
  mastered: ["mastered"],
  specific: ["new", "reviewable", "mastered"],
};

const TYPE_FILTER_LABELS: Record<ConjugationTypeFilter, string> = {
  all: "All verb types",
  regular: "Regular verbs",
  irregular: "Irregular verbs",
};

const itemKey = (learningItemId: string, tenseCode: string) =>
  `${learningItemId}:${tenseCode}`;

function isPracticeableIn(
  item: WorkingItem,
  mode: ConjugationSessionMode,
): boolean {
  // An item whose content has been withdrawn can still be Mastered, but it
  // cannot be practiced: no exercise is ever built without approved content.
  return item.hasContent && MODE_POOL_STATES[mode].includes(item.state);
}

/**
 * The learner-facing fields only. `hasContent` decides what can be practiced
 * and stays inside this module; naming the fields (rather than spreading the
 * rest) keeps it out of what the page receives, and a field added to the view
 * type is a compile error here until it is carried across.
 */
function toItemView(item: WorkingItem): ConjugationItemView {
  return {
    tenseCode: item.tenseCode,
    tenseLabel: item.tenseLabel,
    state: item.state,
    stage: item.stage,
    classification: item.classification,
    nextReviewLabel: item.nextReviewLabel,
    lesson: item.lesson,
  };
}

function plural(count: number, noun: string): string {
  return count === 1 ? noun : `${noun}s`;
}

function describeLockedReason(candidate: ConjugationVerbCandidate): string {
  const target = SRS_STAGE_LABELS[CONJUGATION_MINIMUM_VERB_STAGE];
  return candidate.highestSrsStageReached === null
    ? `Learn this word, then reach ${target} to unlock it.`
    : `Reach ${target} to unlock it. Highest so far: ${SRS_STAGE_LABELS[candidate.highestSrsStageReached]}.`;
}

function toWorkingRows(input: ConjugationSetupInput): WorkingRow[] {
  const { config, verbs, content, progress, lessons, now } = input;
  const contentByKey = new Map(
    content.map((entry) => [
      itemKey(entry.learningItemId, entry.tenseCode),
      entry,
    ]),
  );
  const progressByKey = new Map(
    progress.map((entry) => [
      itemKey(entry.learningItemId, entry.tenseCode),
      entry,
    ]),
  );
  const lessonSets = buildLessonSets(lessons);
  const sentenceKindsByKey = new Map<
    string,
    Set<Exclude<ConjugationExerciseKind, "chart">>
  >();
  for (const set of input.sentenceSets ?? []) {
    const key = itemKey(set.learningItemId, set.tenseCode);
    const kinds = sentenceKindsByKey.get(key) ?? new Set();
    kinds.add(set.kind);
    sentenceKindsByKey.set(key, kinds);
  }

  return verbs.map((candidate) => {
    const isEligible = isVerbEligibleForConjugation(
      candidate.highestSrsStageReached,
    );
    const items = config.tenses.map((tense): WorkingItem => {
      const key = itemKey(candidate.learningItemId, tense.code);
      const contentEntry = contentByKey.get(key);
      const progressEntry = progressByKey.get(key) ?? null;
      const lessonRef = contentEntry
        ? resolveLessonRef({
            config,
            verb: candidate,
            tenseCode: tense.code,
            classification: contentEntry.classification,
          })
        : null;
      const lessonStanding = resolveLessonStanding(lessonRef, lessonSets);
      const sentenceKinds = sentenceKindsByKey.get(key) ?? new Set();
      // The chart needs nothing beyond the conjugation itself; a sentence
      // stage needs a complete published set of its kind.
      const neededKind = progressEntry
        ? exerciseKindForStage(progressEntry.stage)
        : null;
      const state = resolveConjugationItemState({
        isVerbEligible: isEligible,
        hasContent: contentEntry !== undefined,
        lesson: lessonStanding,
        progress: progressEntry,
        now,
        nextExerciseAvailable:
          neededKind === null ||
          neededKind === "chart" ||
          sentenceKinds.has(neededKind),
      });
      const hasStage =
        state === "reviewable" ||
        state === "scheduled" ||
        state === "waiting" ||
        state === "mastered";
      return {
        tenseCode: tense.code,
        tenseLabel: tense.label,
        state,
        stage: hasStage && progressEntry ? progressEntry.stage : null,
        classification: contentEntry?.classification ?? null,
        nextReviewLabel:
          state === "scheduled" && progressEntry?.nextReviewAt
            ? formatRelativeTime(progressEntry.nextReviewAt, now)
            : null,
        // Only a new item has a lesson still to show; once an item is in the
        // progression (or cannot be started) the lesson is not its story.
        lesson:
          state === "new"
            ? lessonStanding === "done"
              ? "done"
              : "needed"
            : null,
        hasContent: contentEntry !== undefined,
        nextReviewAt: progressEntry?.nextReviewAt ?? null,
        sentenceKinds,
        lessonRef,
        lessonStanding,
      };
    });
    return { candidate, isEligible, items };
  });
}

function buildOverview(
  rows: readonly WorkingRow[],
  config: ConjugationLanguageConfig,
): ConjugationOverviewView {
  const counts: Record<ConjugationItemState, number> = {
    locked: 0,
    unavailable: 0,
    new: 0,
    reviewable: 0,
    scheduled: 0,
    waiting: 0,
    mastered: 0,
  };
  for (const row of rows) {
    for (const item of row.items) counts[item.state] += 1;
  }
  const trackedCount =
    counts.new +
    counts.reviewable +
    counts.scheduled +
    counts.waiting +
    counts.mastered;

  return {
    eligibleVerbCount: rows.filter((row) => row.isEligible).length,
    listedVerbCount: rows.length,
    newCount: counts.new,
    reviewCount: counts.reviewable,
    scheduledCount: counts.scheduled,
    waitingCount: counts.waiting,
    lockedCount: counts.locked,
    masteredCount: counts.mastered,
    tenseLabels: config.tenses.map((tense) => tense.label),
    trackedCount,
    overallProgressPercent:
      trackedCount === 0
        ? null
        : Math.round((counts.mastered / trackedCount) * 100),
  };
}

function describeEmptyPreview({
  mode,
  hasTickedVerbs,
  isNarrowed,
}: {
  mode: ConjugationSessionMode;
  /** Specific mode only: the URL carried ticked verbs, but none of them can be practiced. */
  hasTickedVerbs: boolean;
  isNarrowed: boolean;
}): string {
  const minimumStage = SRS_STAGE_LABELS[CONJUGATION_MINIMUM_VERB_STAGE];
  const base: Record<ConjugationSessionMode, string> = {
    new: `Nothing new is ready. New conjugations appear when a verb reaches ${minimumStage} and has practice content.`,
    review: "No conjugation reviews are due right now.",
    mixed: "Nothing is new or due for review right now.",
    mastered: "You haven't mastered any conjugations yet.",
    specific: hasTickedVerbs
      ? "The ticked verbs can't be practiced right now."
      : "Tick the verbs you want to practice, then update the selection.",
  };
  return isNarrowed
    ? `${base[mode]} Try a different tense or verb type.`
    : base[mode];
}

type PoolEntry = { row: WorkingRow; item: WorkingItem };

function buildPreview({
  mode,
  pool,
  selected,
  lessonCount,
  exerciseCount,
  params,
  hasTickedVerbs,
  isNarrowed,
}: {
  mode: ConjugationSessionMode;
  /** Everything the mode and filters allow. */
  pool: readonly PoolEntry[];
  /** What one session practices: the pool, cut to the chosen session size. */
  selected: readonly PoolEntry[];
  /** How many lessons the selected new items still need. */
  lessonCount: number;
  /** How many exercises the selected items can be practiced with once their lessons are done. */
  exerciseCount: number;
  params: ConjugationSetupParams;
  hasTickedVerbs: boolean;
  isNarrowed: boolean;
}): ConjugationSessionPreviewView {
  const countIn = (state: ConjugationItemState) =>
    selected.filter(({ item }) => item.state === state).length;
  const newCount = countIn("new");
  const reviewCount = countIn("reviewable");
  const masteredCount = countIn("mastered");
  const verbCount = new Set(
    selected.map(({ row }) => row.candidate.learningItemId),
  ).size;

  if (pool.length === 0) {
    return {
      newCount,
      reviewCount,
      masteredCount,
      totalCount: 0,
      verbCount: 0,
      summary: describeEmptyPreview({ mode, hasTickedVerbs, isNarrowed }),
      lessonCount: 0,
      sessionItemCount: 0,
      startHref: null,
      startUnavailableReason:
        "There is nothing to practice with these settings.",
    };
  }

  const parts: string[] = [];
  if (newCount > 0)
    parts.push(`${newCount} new ${plural(newCount, "conjugation")}`);
  if (reviewCount > 0)
    parts.push(`${reviewCount} ${plural(reviewCount, "review")}`);
  if (masteredCount > 0)
    parts.push(
      `${masteredCount} mastered ${plural(masteredCount, "conjugation")}`,
    );
  const list = new Intl.ListFormat("en", {
    style: "long",
    type: "conjunction",
  }).format(parts);
  const later = pool.length - selected.length;
  const sentences = [
    `Practice ${list} from ${verbCount} ${plural(verbCount, "verb")}.`,
    later > 0
      ? `${later} more ${plural(later, "conjugation")} will wait for a later session.`
      : null,
    lessonCount === 1
      ? "You'll begin with a short lesson that ends with a quiz."
      : lessonCount > 1
        ? `You'll begin with ${lessonCount} short lessons, each ending with a quiz.`
        : null,
  ].filter((sentence): sentence is string => sentence !== null);
  const summary = sentences.join(" ");

  // A session is its lessons first and then its exercises, so Start is
  // offered whenever either is ahead.
  if (lessonCount > 0 || exerciseCount > 0) {
    return {
      newCount,
      reviewCount,
      masteredCount,
      totalCount: pool.length,
      verbCount,
      summary,
      lessonCount,
      sessionItemCount: selected.length,
      startHref: buildConjugationSessionHref(params),
      startUnavailableReason: null,
    };
  }

  return {
    newCount,
    reviewCount,
    masteredCount,
    totalCount: pool.length,
    verbCount,
    summary,
    lessonCount: 0,
    sessionItemCount: selected.length,
    startHref: null,
    startUnavailableReason:
      "There is nothing to practice with these settings yet.",
  };
}

/**
 * The completed lessons a learner may read again: those still published, in the
 * order the language teaches them (by tense, shared patterns before a verb's
 * own, then the verb in curriculum order). A completed lesson that has since
 * been withdrawn is not offered — there is nothing to show — and one whose
 * verb is no longer in the learner's list has no title to give.
 */
function buildReplayLessons(
  input: ConjugationSetupInput,
): ConjugationReplayLessonView[] {
  const { config, verbs, lessons } = input;
  const publishedKeys = new Set(
    lessons.published.flatMap((identity) => {
      const ref = lessonRefFromIdentity(identity);
      return ref ? [lessonRefKey(ref)] : [];
    }),
  );
  const infinitiveOf = new Map(
    verbs.map((verb) => [verb.learningItemId, verb.infinitive]),
  );
  const tenseOrder = new Map(config.tenses.map((tense, i) => [tense.code, i]));
  const groupOrder = new Map(
    config.regularGroups.map((group, i) => [group.code, i]),
  );
  const verbOrder = new Map(verbs.map((verb, i) => [verb.learningItemId, i]));

  const entries = lessons.completed.flatMap((identity) => {
    const ref = lessonRefFromIdentity(identity);
    if (!ref || !publishedKeys.has(lessonRefKey(ref))) return [];
    const tenseIndex = tenseOrder.get(ref.tenseCode);
    if (tenseIndex === undefined) return [];

    if (ref.address.kind === "shared") {
      const title = describeSharedLesson(
        config,
        ref.tenseCode,
        ref.address.groupCode,
      );
      if (!title) return [];
      return [
        {
          sort: [tenseIndex, 0, groupOrder.get(ref.address.groupCode) ?? 0],
          view: {
            key: ref.address.groupCode,
            tenseCode: ref.tenseCode,
            title,
            href: buildConjugationLessonHref(
              ref.address.groupCode,
              ref.tenseCode,
            ),
          },
        },
      ];
    }

    const infinitive = infinitiveOf.get(ref.address.learningItemId);
    const title = infinitive
      ? describeIrregularLesson(config, ref.tenseCode, infinitive)
      : null;
    if (!title) return [];
    return [
      {
        sort: [tenseIndex, 1, verbOrder.get(ref.address.learningItemId) ?? 0],
        view: {
          key: ref.address.learningItemId,
          tenseCode: ref.tenseCode,
          title,
          href: buildConjugationLessonHref(
            ref.address.learningItemId,
            ref.tenseCode,
          ),
        },
      },
    ];
  });

  return entries
    .sort((a, b) => {
      for (let i = 0; i < a.sort.length; i += 1) {
        const difference = a.sort[i]! - b.sort[i]!;
        if (difference !== 0) return difference;
      }
      return 0;
    })
    .map((entry) => entry.view);
}

/**
 * Everything both the setup page and a lesson session need to agree on: the
 * learner's rows, which of them the filters show, which verbs are ticked, and
 * what each mode would practice. One definition, so the preview that promises
 * "2 lessons" and the session that teaches them can never disagree.
 */
function prepareSetup(input: ConjugationSetupInput) {
  const { config } = input;

  // A tense the language does not offer (a stale bookmark) is the same as no filter.
  const tense = findConjugationTense(config, input.params.tense)
    ? input.params.tense
    : ALL_TENSES;
  const params: ConjugationSetupParams = { ...input.params, tense };

  const allRows = toWorkingRows(input);

  // Filters narrow what is listed and previewed, never the overview: the
  // learner's standing must not change because they looked at one tense.
  const shownTenseCodes =
    tense === ALL_TENSES ? config.tenses.map((t) => t.code) : [tense];
  const isNarrowed = tense !== ALL_TENSES || params.type !== "all";
  const rows = allRows
    .map((row) => ({
      ...row,
      items: row.items.filter(
        (item) =>
          shownTenseCodes.includes(item.tenseCode) &&
          (params.type === "all" || item.classification === params.type),
      ),
    }))
    .filter((row) => row.items.length > 0);

  const isSpecific = params.mode === "specific";
  const ticked = new Set(isSpecific ? params.verbIds : []);

  const rowViews = rows.map((row) => {
    // Selectable only when something can actually be practiced now. A locked
    // verb, a verb with no content, and a verb with nothing due are not.
    const isSelectable =
      isSpecific &&
      row.isEligible &&
      row.items.some((item) => isPracticeableIn(item, "specific"));
    return {
      row,
      isSelectable,
      isSelected: isSelectable && ticked.has(row.candidate.learningItemId),
    };
  });
  const selectedIds = new Set(
    rowViews
      .filter((view) => view.isSelected)
      .map((view) => view.row.candidate.learningItemId),
  );

  const poolFor = (mode: ConjugationSessionMode): PoolEntry[] =>
    rows.flatMap((row) =>
      row.items
        .filter(
          (item) =>
            isPracticeableIn(item, mode) &&
            (mode !== "specific" ||
              selectedIds.has(row.candidate.learningItemId)),
        )
        .map((item) => ({ row, item })),
    );

  /**
   * What one session practices out of a pool: due items first, oldest first,
   * then new items in curriculum order, cut to the chosen size. Lessons and
   * exercises are both planned from this selection, so the lessons a session
   * begins with are only those its own items need.
   */
  const selectFor = (pool: readonly PoolEntry[]): PoolEntry[] =>
    selectSessionItems(
      pool.map((entry) => ({
        entry,
        // Every pool entry's state is one of the three a pool can hold.
        state: entry.item.state as SessionPoolItem["state"],
        stage: entry.item.stage,
        nextReviewAt: entry.item.nextReviewAt,
      })),
      resolveSessionSize(params),
    ).map(({ entry }) => entry);

  /** The lessons a selection's new items still need, as the lessons a session would begin with. */
  const lessonPlanFor = (selected: readonly PoolEntry[]) =>
    planPendingLessons({
      config,
      needed: selected.flatMap(({ item }) =>
        item.state === "new" &&
        item.lessonStanding === "needed" &&
        item.lessonRef
          ? [item.lessonRef]
          : [],
      ),
      verbs: input.verbs,
      content: input.content,
    });

  /** The exercises a selection is practiced with, in order. A new item waits for its lesson. */
  const exerciseStepsFor = (
    selected: readonly PoolEntry[],
  ): ConjugationSessionStep[] =>
    selected.flatMap(({ row, item }) => {
      if (item.state === "new" && item.lessonStanding !== "done") return [];
      return exercisesForItem(
        {
          state: item.state as SessionPoolItem["state"],
          stage: item.stage,
          nextReviewAt: item.nextReviewAt,
        },
        resolveMasteredExercise(params),
        item.sentenceKinds,
      ).map((kind) => ({
        stepId: buildStepId(row.candidate.learningItemId, item.tenseCode, kind),
        learningItemId: row.candidate.learningItemId,
        tenseCode: item.tenseCode,
        kind,
        isSupplemental: item.state === "mastered",
      }));
    });

  return {
    params,
    tense,
    isNarrowed,
    isSpecific,
    allRows,
    rows,
    rowViews,
    poolFor,
    selectFor,
    lessonPlanFor,
    exerciseStepsFor,
  };
}

/**
 * The lessons a session for these filters begins with, in order — or none when
 * the learner has not unlocked Grammar Practice. The same answer the setup
 * page's preview counts, from the same rows (see {@link prepareSetup}).
 */
export function planConjugationLessonSession(
  input: ConjugationSetupInput,
): ConjugationLessonPlanEntry[] {
  if (!input.unlock.isUnlocked) return [];
  const prepared = prepareSetup(input);
  return prepared.lessonPlanFor(
    prepared.selectFor(prepared.poolFor(prepared.params.mode)),
  );
}

/**
 * The exercises a session for these filters practices once its lessons are
 * done, in order — or none when the learner has not unlocked Grammar Practice.
 * The same selection the setup page's preview counts, from the same rows, so
 * what Start promises and what the session runs cannot disagree.
 */
export function planConjugationExerciseSession(
  input: ConjugationSetupInput,
): ConjugationSessionStep[] {
  if (!input.unlock.isUnlocked) return [];
  const prepared = prepareSetup(input);
  return prepared.exerciseStepsFor(
    prepared.selectFor(prepared.poolFor(prepared.params.mode)),
  );
}

/** Where one verb in one tense stands for a learner, as the exercise service needs it. */
export type ResolvedConjugationItem = {
  learningItemId: string;
  tenseCode: string;
  state: ConjugationItemState;
  stage: ConjugationStage | null;
  nextReviewAt: Date | null;
  classification: ConjugationItemView["classification"];
  lessonStanding: ConjugationLessonStanding;
  sentenceKinds: ReadonlySet<Exclude<ConjugationExerciseKind, "chart">>;
};

/**
 * The state of every listed verb in every tense, from the same rows and the same
 * rules as the setup page. An exercise is started from this — never from what a
 * browser says about the item — so the screen that offered it and the server
 * that begins it agree by construction.
 */
export function resolveConjugationItems(
  input: ConjugationSetupInput,
): ResolvedConjugationItem[] {
  return toWorkingRows(input).flatMap((row) =>
    row.items.map((item) => ({
      learningItemId: row.candidate.learningItemId,
      tenseCode: item.tenseCode,
      state: item.state,
      stage: item.stage,
      nextReviewAt: item.nextReviewAt,
      classification: item.classification,
      lessonStanding: item.lessonStanding,
      sentenceKinds: item.sentenceKinds,
    })),
  );
}

/**
 * Pure composition of the Grammar Practice setup page from one learner's
 * verbs, content and progress. Nothing here reads a database, a clock or the
 * request: `now` is injected, and every input is already scoped to one user
 * and one language by the service.
 *
 * It is a read model. It cannot change any SRS value, progress row or unlock,
 * and "Locked verbs cannot be selected" is enforced here, on the server, not
 * left to the checkbox being disabled.
 */
export function buildConjugationSetupView(
  input: ConjugationSetupInput,
): ConjugationSetupView {
  const { config, unlock } = input;

  // Not unlocked: say how far along they are and read nothing else. The
  // service has not loaded verbs, content or progress for this learner.
  if (!unlock.isUnlocked) return { status: "locked", unlock };

  const prepared = prepareSetup(input);
  const { params, tense, isNarrowed, isSpecific, allRows, rowViews } = prepared;
  const overview = buildOverview(allRows, config);

  const verbs = rowViews.map(
    ({ row, isSelectable, isSelected }): ConjugationVerbRowView => ({
      learningItemId: row.candidate.learningItemId,
      infinitive: row.candidate.infinitive,
      meaning: row.candidate.meaning,
      levelNumber: row.candidate.levelNumber,
      isEligible: row.isEligible,
      lockedReason: row.isEligible ? null : describeLockedReason(row.candidate),
      items: row.items.map(toItemView),
      isSelectable,
      isSelected,
    }),
  );

  const modes = CONJUGATION_SESSION_MODES.map(
    (mode): ConjugationModeOptionView => ({
      mode,
      ...CONJUGATION_MODE_DEFINITIONS[mode],
      count: mode === "specific" ? null : prepared.poolFor(mode).length,
      href: buildConjugationSetupHref({ ...params, mode }),
      isActive: mode === params.mode,
    }),
  );

  const filterOption = (
    value: string,
    label: string,
    next: ConjugationSetupParams,
    isActive: boolean,
  ): ConjugationFilterOptionView => ({
    value,
    label,
    href: buildConjugationSetupHref(next),
    isActive,
  });

  // With a single configured tense a tense filter is two links that do the
  // same thing, so none is offered until a second tense exists.
  const tenseOptions =
    config.tenses.length > 1
      ? [
          filterOption(
            ALL_TENSES,
            "All tenses",
            { ...params, tense: ALL_TENSES },
            tense === ALL_TENSES,
          ),
          ...config.tenses.map((option) =>
            filterOption(
              option.code,
              option.label,
              { ...params, tense: option.code },
              tense === option.code,
            ),
          ),
        ]
      : [];

  const typeOptions = (["all", "regular", "irregular"] as const).map((value) =>
    filterOption(
      value,
      TYPE_FILTER_LABELS[value],
      { ...params, type: value },
      params.type === value,
    ),
  );

  const pool = prepared.poolFor(params.mode);
  const selected = prepared.selectFor(pool);

  const sizeOptions = CONJUGATION_SESSION_SIZES.map((value) =>
    filterOption(
      String(value),
      `${value} items`,
      { ...params, size: value },
      resolveSessionSize(params) === value,
    ),
  );
  // Only a mode that can hold Mastered items has anything to choose.
  const exerciseOptions =
    params.mode === "mastered" || params.mode === "specific"
      ? CONJUGATION_MASTERED_EXERCISES.map((value) =>
          filterOption(
            value,
            CONJUGATION_MASTERED_EXERCISE_LABELS[value],
            { ...params, exercise: value },
            resolveMasteredExercise(params) === value,
          ),
        )
      : [];

  const view: ConjugationReadyView = {
    status: "ready",
    unlock,
    params,
    overview,
    modes,
    tenseOptions,
    typeOptions,
    sizeOptions,
    exerciseOptions,
    verbs,
    isVerbListTruncated: input.isVerbListTruncated,
    unfilteredVerbCount: allRows.length,
    preview: buildPreview({
      mode: params.mode,
      pool,
      selected,
      lessonCount: prepared.lessonPlanFor(selected).length,
      exerciseCount: prepared.exerciseStepsFor(selected).length,
      params,
      hasTickedVerbs: isSpecific && params.verbIds.length > 0,
      isNarrowed,
    }),
    replayLessons: buildReplayLessons(input),
  };
  return view;
}
