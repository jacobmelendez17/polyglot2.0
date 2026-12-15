/**
 * What a lesson shows that is worked out from the verb rather than written by
 * a person (spec 28 §8.3: "Stem and ending breakdowns", "Highlighted
 * conjugation changes"; §8.2: "Which conjugated forms are irregular", "Which
 * forms follow regular patterns").
 *
 * Everything here is a pure function of the infinitive and the published
 * forms. It is a *presentation* of those forms: it never decides which form is
 * correct, never writes one, and says nothing about whether a verb *is*
 * regular — that is an administrator's classification. It only says, for one
 * form, whether it is exactly what the language's regular pattern would give.
 */

import {
  baseInfinitive,
  findConjugationTense,
  findRegularGroup,
  regularGroupOfInfinitive,
  type ConjugationLanguageConfig,
} from "./conjugation-config";
import { getRegularEndings } from "./regular-conjugation";

export type ConjugationFormBreakdown = {
  /** Anything before the stem: a reflexive pronoun and its space (`me `). Empty for most forms. */
  lead: string;
  /** The part of the form that is the verb's stem, or — for a form that departs from the pattern — the part before it departs. */
  stem: string;
  /** The ending a regular verb takes here, or — for a form that departs from the pattern — everything from the first letter that differs. */
  ending: string;
  /** Whether the form is exactly what the regular pattern gives for this verb. */
  followsRegularPattern: boolean;
};

/**
 * Splits one published form into stem and ending, and says whether it follows
 * the regular pattern. `null` when no pattern applies — the infinitive is not
 * one of the language's regular shapes, or the language has no regular rules
 * for the tense — so the caller shows the form whole instead of guessing a
 * split.
 */
export function breakDownConjugatedForm({
  config,
  tenseCode,
  infinitive,
  subjectCode,
  form,
}: {
  config: ConjugationLanguageConfig;
  tenseCode: string;
  infinitive: string;
  subjectCode: string;
  form: string;
}): ConjugationFormBreakdown | null {
  const group = regularGroupOfInfinitive(config, infinitive);
  const base = baseInfinitive(config, infinitive);
  if (!group || !base) return null;

  const ending = getRegularEndings({
    languageCode: config.languageCode,
    tenseCode,
    groupCode: group.code,
  })?.[subjectCode];
  if (ending === undefined) return null;

  const stem = base.slice(0, base.length - group.code.length);
  const expected = stem + ending;
  const shown = form.normalize("NFC");
  const lowered = shown.toLowerCase();

  if (lowered.endsWith(expected)) {
    const lead = shown.slice(0, shown.length - expected.length);
    return {
      lead,
      stem: shown.slice(lead.length, lead.length + stem.length),
      ending: shown.slice(lead.length + stem.length),
      followsRegularPattern: true,
    };
  }

  let shared = 0;
  while (
    shared < lowered.length &&
    shared < expected.length &&
    lowered[shared] === expected[shared]
  ) {
    shared += 1;
  }
  return {
    lead: "",
    stem: shown.slice(0, shared),
    ending: shown.slice(shared),
    followsRegularPattern: false,
  };
}

/** "-AR verbs · Present indicative": what a shared lesson is called, from configuration alone. */
export function describeSharedLesson(
  config: ConjugationLanguageConfig,
  tenseCode: string,
  groupCode: string,
): string | null {
  const group = findRegularGroup(config, groupCode);
  const tense = findConjugationTense(config, tenseCode);
  if (!group || !tense) return null;
  return `Regular ${group.label} verbs · ${tense.label}`;
}

/** "tener · Present indicative": what an irregular verb's own lesson is called. */
export function describeIrregularLesson(
  config: ConjugationLanguageConfig,
  tenseCode: string,
  infinitive: string,
): string | null {
  const tense = findConjugationTense(config, tenseCode);
  if (!tense) return null;
  return `${infinitive} (irregular) · ${tense.label}`;
}
