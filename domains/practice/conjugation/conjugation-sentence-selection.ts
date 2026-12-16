import type { AttemptPrompt } from "./conjugation-attempt-repository";

/**
 * Which sentence a learner is given for each subject (spec 28 §23, owner
 * decision 2026-12-15): one sentence per subject, and when several fit, one
 * picked at random — but not the one they were shown last time, unless it is the
 * only one there is. `random` is injected so the choice can be tested.
 *
 * `null` when any subject has no sentence at all: a set is all six or it is not
 * a set, and an exercise is never built from a partial one.
 */
export function chooseSentenceSet({
  subjects,
  candidates,
  lastShown,
  random = Math.random,
}: {
  subjects: readonly string[];
  candidates: readonly { id: string; subjectCode: string }[];
  /** The sentence last shown for each subject, by subject code. */
  lastShown: ReadonlyMap<string, string>;
  random?: () => number;
}): AttemptPrompt[] | null {
  const prompts: AttemptPrompt[] = [];
  for (const subjectCode of subjects) {
    const options = candidates.filter(
      (candidate) => candidate.subjectCode === subjectCode,
    );
    if (options.length === 0) return null;
    const fresh = options.filter(
      (option) => option.id !== lastShown.get(subjectCode),
    );
    const pool = fresh.length > 0 ? fresh : options;
    const chosen =
      pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!;
    prompts.push({ subjectCode, sentenceId: chosen.id });
  }
  return prompts;
}
