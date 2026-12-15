/**
 * Language-specific conjugation configuration (spec 28 §5.3, §21).
 *
 * Spec 28 says tense eligibility must be "driven by explicit curriculum
 * prerequisites and language-specific configuration", and that the exact list
 * of advanced tenses, their prerequisites and their release order "must not be
 * invented". So this file lists exactly what spec 28 itself names for Mexican
 * Spanish — the present indicative, and the six subjects of §10.1 — and
 * nothing more. Adding a language, or a tense once its prerequisites are
 * approved, is a change to this data and not to any consumer.
 *
 * Keyed by language *code*, the same way `domains/srs`'s `getCharacterHelpers`
 * is: spec 28 §21 names a `languages` domain for this, but none exists, and
 * inventing one for a single table would be an unrequested architectural
 * change.
 */

export type ConjugationSubject = {
  /** Stable identifier, stored in `verb_conjugation_forms.subject_code`. Never shown to a learner. */
  code: string;
  /** What the learner sees on the chart (spec 28 §10.1). */
  label: string;
};

export type ConjugationTense = {
  /** Stable identifier, stored in `verb_conjugations.tense_code` and `user_conjugation_progress.tense_code`. Never shown to a learner. */
  code: string;
  label: string;
};

/**
 * One regular conjugation pattern: the infinitive ending that decides which
 * set of endings a regular verb takes (spec 28 §8.1: for Spanish, -AR, -ER and
 * -IR). Regular lessons are shared by ending group and tense.
 */
export type ConjugationRegularGroup = {
  /** Stable identifier — the infinitive ending itself (`ar`). Stored in `conjugation_lessons.group_code`. */
  code: string;
  /** What a learner or an administrator reads (`-AR`). */
  label: string;
};

export type ConjugationLanguageConfig = {
  languageCode: string;
  /**
   * The `vocabulary_items.part_of_speech` value, lower-case, that makes a word
   * a verb for Grammar Practice. Compared after trimming and lower-casing, and
   * exactly: a part of speech of `verb (imperative)` is not a verb here.
   */
  verbPartOfSpeech: string;
  /**
   * Every grammatical subject a chart requires, in chart reading order
   * (spec 28 §10.1's two-column grid, read row by row). A conjugation is
   * complete only when it has a form for every one of these.
   */
  subjects: readonly ConjugationSubject[];
  /** The tenses Grammar Practice offers, in the order they are shown. */
  tenses: readonly ConjugationTense[];
  /** The regular conjugation patterns, in the order they are taught (spec 28 §8.1). */
  regularGroups: readonly ConjugationRegularGroup[];
  /**
   * A reflexive infinitive ends with this (`lavarse`); it belongs to the group
   * of the infinitive without it. `null` when the language has no such suffix.
   */
  reflexiveSuffix: string | null;
};

/** Mexican Spanish: six subjects, and deliberately no `vosotros` (spec 28 §3, §10.1). */
const SPANISH_MEXICO: ConjugationLanguageConfig = {
  languageCode: "es-MX",
  verbPartOfSpeech: "verb",
  subjects: [
    { code: "yo", label: "yo" },
    { code: "nosotros", label: "nosotros / nosotras" },
    { code: "tu", label: "tú" },
    { code: "ustedes", label: "ustedes" },
    { code: "el", label: "él / ella / usted" },
    { code: "ellos", label: "ellos / ellas" },
  ],
  // "Initially, Grammar Practice focuses on basic present indicative
  // conjugations" (§5.3). The later tenses in §5.3's table are examples of
  // how unlocking works, not an approved list, so they are not configured.
  tenses: [{ code: "present_indicative", label: "Present indicative" }],
  // Spec 28 §8.1: "the primary regular conjugation groups are -AR, -ER, -IR".
  regularGroups: [
    { code: "ar", label: "-AR" },
    { code: "er", label: "-ER" },
    { code: "ir", label: "-IR" },
  ],
  reflexiveSuffix: "se",
};

const CONFIGS_BY_LANGUAGE_CODE: Readonly<
  Record<string, ConjugationLanguageConfig>
> = {
  [SPANISH_MEXICO.languageCode]: SPANISH_MEXICO,
};

/** The conjugation configuration for a language, or `null` when Grammar Practice does not support it. */
export function getConjugationConfig(
  languageCode: string,
): ConjugationLanguageConfig | null {
  return CONFIGS_BY_LANGUAGE_CODE[languageCode] ?? null;
}

/** The configured tense with this code, or `null` — so a stale or hand-edited URL can never name a tense the language does not have. */
export function findConjugationTense(
  config: ConjugationLanguageConfig,
  tenseCode: string,
): ConjugationTense | null {
  return config.tenses.find((tense) => tense.code === tenseCode) ?? null;
}

/** Whether a vocabulary item's free-text part of speech marks it as a verb for this language. */
export function isVerbPartOfSpeech(
  config: ConjugationLanguageConfig,
  partOfSpeech: string,
): boolean {
  return partOfSpeech.trim().toLowerCase() === config.verbPartOfSpeech;
}

/** The regular group with this code, or `null` — so a stale or hand-edited address can never name a group the language does not have. */
export function findRegularGroup(
  config: ConjugationLanguageConfig,
  groupCode: string,
): ConjugationRegularGroup | null {
  return config.regularGroups.find((group) => group.code === groupCode) ?? null;
}

/**
 * The infinitive reduced to what decides its group: lower-case, Unicode
 * normalized, an accented `-ír` ending written `-ir`, and a reflexive suffix
 * removed (`lavarse` → `lavar`). `null` when what is left is not a single plain
 * word ending in one of the language's groups (a phrase, a hyphenated or
 * otherwise unusual infinitive) — such a verb has no shared lesson.
 */
export function baseInfinitive(
  config: ConjugationLanguageConfig,
  infinitive: string,
): string | null {
  let word = infinitive.trim().normalize("NFC").toLowerCase();
  const endsInGroup = (value: string) =>
    config.regularGroups.some(
      (group) => value.length > group.code.length && value.endsWith(group.code),
    );

  word = word.replace(/ír$/u, "ir");
  const suffix = config.reflexiveSuffix;
  if (suffix && word.endsWith(suffix)) {
    const stripped = word
      .slice(0, word.length - suffix.length)
      .replace(/ír$/u, "ir");
    if (endsInGroup(stripped)) word = stripped;
  }
  if (!/^\p{L}+$/u.test(word)) return null;
  return endsInGroup(word) ? word : null;
}

/** The regular group a verb's infinitive belongs to, or `null` when it has none (see {@link baseInfinitive}). */
export function regularGroupOfInfinitive(
  config: ConjugationLanguageConfig,
  infinitive: string,
): ConjugationRegularGroup | null {
  const base = baseInfinitive(config, infinitive);
  if (base === null) return null;
  return (
    config.regularGroups.find((group) => base.endsWith(group.code)) ?? null
  );
}
