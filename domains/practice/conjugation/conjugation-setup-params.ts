import {
  CONJUGATION_LESSON_HREF,
  CONJUGATION_MAX_SELECTED_VERBS,
  CONJUGATION_SESSION_HREF,
  CONJUGATION_SETUP_HREF,
  DEFAULT_CONJUGATION_MASTERED_EXERCISE,
  DEFAULT_CONJUGATION_MODE,
  DEFAULT_CONJUGATION_SESSION_SIZE,
} from "./conjugation-config";
import {
  ALL_TENSES,
  CONJUGATION_MASTERED_EXERCISES,
  CONJUGATION_SESSION_MODES,
  CONJUGATION_SESSION_SIZES,
  CONJUGATION_TYPE_FILTERS,
  type ConjugationMasteredExercise,
  type ConjugationSessionSize,
  type ConjugationSetupParams,
} from "./conjugation-types";

/** What Next.js hands a page for one query parameter: absent, one value, or a repeated key. */
type RawParam = string | string[] | undefined;

export type RawConjugationSearchParams = {
  mode?: RawParam;
  tense?: RawParam;
  type?: RawParam;
  verb?: RawParam;
  size?: RawParam;
  exercise?: RawParam;
};

const TENSE_CODE_PATTERN = /^[a-z][a-z0-9_]{0,63}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function first(value: RawParam): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function all(value: RawParam): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Reads the setup page's URL state. Every value is untrusted, so each one is
 * checked against a closed set or a strict shape and an unrecognized value
 * falls back to its default — the same rule as `parsePracticeSkillFilter`. A
 * stale bookmark or a hand-edited URL therefore always renders a valid page.
 *
 * This only checks *shape*. Whether a tense exists for the language, and
 * whether a ticked verb is one the learner may practice, depends on their own
 * data and is decided by `buildConjugationSetupView`: a ticked verb id is
 * never trusted just because it is a well-formed UUID.
 */
export function parseConjugationSetupParams(
  raw: RawConjugationSearchParams,
): ConjugationSetupParams {
  const mode =
    CONJUGATION_SESSION_MODES.find(
      (candidate) => candidate === first(raw.mode),
    ) ?? DEFAULT_CONJUGATION_MODE;

  const tenseValue = first(raw.tense);
  const tense =
    tenseValue !== undefined && TENSE_CODE_PATTERN.test(tenseValue)
      ? tenseValue
      : ALL_TENSES;

  const type =
    CONJUGATION_TYPE_FILTERS.find(
      (candidate) => candidate === first(raw.type),
    ) ?? "all";

  const verbIds: string[] = [];
  for (const candidate of all(raw.verb)) {
    const id = candidate.toLowerCase();
    if (UUID_PATTERN.test(id) && !verbIds.includes(id)) verbIds.push(id);
    if (verbIds.length >= CONJUGATION_MAX_SELECTED_VERBS) break;
  }

  // A default is never written into the result: `size` and `exercise` are
  // present only when the learner chose something else, so the common value
  // stays `{ mode, tense, type, verbIds }` and the common URL stays short.
  const sizeValue = Number(first(raw.size));
  const size = CONJUGATION_SESSION_SIZES.find(
    (candidate) => candidate === sizeValue,
  );
  const exercise = CONJUGATION_MASTERED_EXERCISES.find(
    (candidate) => candidate === first(raw.exercise),
  );

  return {
    mode,
    tense,
    type,
    verbIds,
    ...(size !== undefined && size !== DEFAULT_CONJUGATION_SESSION_SIZE
      ? { size }
      : {}),
    ...(exercise !== undefined &&
    exercise !== DEFAULT_CONJUGATION_MASTERED_EXERCISE
      ? { exercise }
      : {}),
  };
}

/** How many items one session practices: the learner's choice, or the default. */
export function resolveSessionSize(
  params: Pick<ConjugationSetupParams, "size">,
): ConjugationSessionSize {
  return params.size ?? DEFAULT_CONJUGATION_SESSION_SIZE;
}

/** What Mastered items are practiced with: the learner's choice, or the default. */
export function resolveMasteredExercise(
  params: Pick<ConjugationSetupParams, "exercise">,
): ConjugationMasteredExercise {
  return params.exercise ?? DEFAULT_CONJUGATION_MASTERED_EXERCISE;
}

/**
 * The setup page's own URL for a set of filters. Defaults are left out so the
 * common URL stays `/practice/conjugation`, and ticked verbs are carried only
 * in Specific mode, where they mean something.
 */
export function buildConjugationSetupHref(
  params: ConjugationSetupParams,
): string {
  return withParams(CONJUGATION_SETUP_HREF, params);
}

/**
 * The session's URL for the same filters. It carries exactly what the setup
 * page's URL does, and it is read back by the same parser, so what the learner
 * chose is what the session is built from — rebuilt on the server from the
 * learner's own data, never from anything in this URL beyond the choice itself.
 */
export function buildConjugationSessionHref(
  params: ConjugationSetupParams,
): string {
  return withParams(CONJUGATION_SESSION_HREF, params);
}

/** Where a completed lesson is read again. `key` is the regular group or the verb's id; the tense travels beside it. */
export function buildConjugationLessonHref(
  key: string,
  tenseCode: string,
): string {
  return `${CONJUGATION_LESSON_HREF}/${encodeURIComponent(key)}?${new URLSearchParams({ tense: tenseCode })}`;
}

function withParams(path: string, params: ConjugationSetupParams): string {
  const query = new URLSearchParams();
  if (params.mode !== DEFAULT_CONJUGATION_MODE) query.set("mode", params.mode);
  if (params.tense !== ALL_TENSES) query.set("tense", params.tense);
  if (params.type !== "all") query.set("type", params.type);
  if (params.mode === "specific") {
    for (const verbId of params.verbIds) query.append("verb", verbId);
  }
  if (resolveSessionSize(params) !== DEFAULT_CONJUGATION_SESSION_SIZE) {
    query.set("size", String(resolveSessionSize(params)));
  }
  if (
    resolveMasteredExercise(params) !== DEFAULT_CONJUGATION_MASTERED_EXERCISE
  ) {
    query.set("exercise", resolveMasteredExercise(params));
  }
  const queryString = query.toString();
  return queryString ? `${path}?${queryString}` : path;
}
