/**
 * Deterministic regular conjugation (spec 28 §16.1): "Regular conjugated forms
 * should be calculated automatically using deterministic, language-specific
 * conjugation rules", while "Prevent automatic regular rules from being
 * incorrectly applied to known irregular forms."
 *
 * This is a pure function of the infinitive. It is deliberately conservative,
 * and the limits below are the reason it can be trusted:
 *
 * - It only produces forms for a verb whose infinitive is a single plain word
 *   ending in a regular ending. Reflexives (`lavarse`), phrases and accented
 *   `-ír` verbs (`reír`) are refused.
 * - It refuses endings where Spanish spelling changes with the vowel that
 *   follows (`coger → cojo`, `vencer → venzo`, `construir → construyo`,
 *   `enviar → envío`), because the ending alone cannot say which form a
 *   particular verb takes. Those are authored, not generated.
 * - It cannot detect a stem change (`poder → puedo`, `pensar → pienso`) or an
 *   irregular `yo` form (`tener → tengo`) from the spelling of the infinitive,
 *   so the most common of them are refused by name (`known-irregular-verbs.ts`).
 *   That list is a safety net and is not exhaustive: whether a verb is regular
 *   for a tense is an administrator's classification
 *   (`verb_conjugations.classification`), and this function is only ever for a
 *   verb classified regular. Never call it to *decide* regularity.
 *
 * It produces forms and nothing else: it does not write them anywhere, and it
 * has no knowledge of learners.
 */

import { getConjugationConfig } from "./conjugation-config";
import { isKnownIrregularVerb } from "./known-irregular-verbs";

export type RegularFormGenerationFailure =
  /** This language has no regular rules for this tense. */
  | "unsupported_tense"
  /** The infinitive is not a single plain word with a regular ending. */
  | "unsupported_infinitive"
  /** The infinitive is regular in pattern but its spelling can change, so its forms must be authored. */
  | "needs_authored_forms"
  /** The verb is on the list of well-known irregular verbs (a stem change, an irregular `yo`), so its forms must be authored. */
  | "known_irregular";

export type RegularFormGenerationResult =
  | {
      ok: true;
      /** One form per configured subject code, in the language's chart order. */
      forms: Readonly<Record<string, string>>;
    }
  | { ok: false; reason: RegularFormGenerationFailure };

type EndingsBySubject = Readonly<Record<string, string>>;

type RegularTenseRules = {
  /** The whole normalized infinitive must match; capture group 1 is the ending. */
  infinitive: RegExp;
  /** Infinitive ending → the ending each subject takes. */
  endings: Readonly<Record<string, EndingsBySubject>>;
  /** Infinitives matching any of these follow a spelling change, so they are never generated. */
  needsAuthoring: readonly RegExp[];
};

/** Builds one ending-per-subject table from the six Mexican Spanish subjects, so a typo cannot silently drop one. */
function spanishEndings(
  yo: string,
  tu: string,
  el: string,
  nosotros: string,
  ustedes: string,
  ellos: string,
): EndingsBySubject {
  return { yo, tu, el, nosotros, ustedes, ellos };
}

const SPANISH_PRESENT_INDICATIVE: RegularTenseRules = {
  // A stem of at least one letter, then -ar / -er / -ir. Letters only, so a
  // space, hyphen, digit or the accent in `-ír` fails here.
  infinitive: /^\p{L}+(ar|er|ir)$/u,
  endings: {
    ar: spanishEndings("o", "as", "a", "amos", "an", "an"),
    er: spanishEndings("o", "es", "e", "emos", "en", "en"),
    ir: spanishEndings("o", "es", "e", "imos", "en", "en"),
  },
  needsAuthoring: [
    // g/c before e or i changes in the `yo` form: coger→cojo, vencer→venzo,
    // conducir→conduzco. (`-guir`/`-quir` end in `uir`, below.)
    /[gc][ei]r$/,
    // `-uir`: a `y` appears (construir→construyo); `-guir`/`-quir` also change.
    /uir$/,
    // `-iar` / `-uar`: the accent moves for some verbs and not others
    // (enviar→envío, continuar→continúo, but estudiar→estudio).
    /[iu]ar$/,
    // `-aer`: caer→caigo, traer→traigo.
    /aer$/,
  ],
};

const RULES_BY_LANGUAGE_AND_TENSE: Readonly<
  Record<string, Readonly<Record<string, RegularTenseRules>>>
> = {
  "es-MX": { present_indicative: SPANISH_PRESENT_INDICATIVE },
};

export function generateRegularForms({
  languageCode,
  tenseCode,
  infinitive,
}: {
  languageCode: string;
  tenseCode: string;
  infinitive: string;
}): RegularFormGenerationResult {
  const config = getConjugationConfig(languageCode);
  const rules = RULES_BY_LANGUAGE_AND_TENSE[languageCode]?.[tenseCode];
  if (!config || !rules) return { ok: false, reason: "unsupported_tense" };

  const normalized = infinitive.trim().normalize("NFC").toLowerCase();
  const match = rules.infinitive.exec(normalized);
  const ending = match?.[1];
  const endings = ending ? rules.endings[ending] : undefined;
  if (!match || !ending || !endings) {
    return { ok: false, reason: "unsupported_infinitive" };
  }

  if (rules.needsAuthoring.some((pattern) => pattern.test(normalized))) {
    return { ok: false, reason: "needs_authored_forms" };
  }
  if (isKnownIrregularVerb({ languageCode, tenseCode, infinitive })) {
    return { ok: false, reason: "known_irregular" };
  }

  const stem = normalized.slice(0, normalized.length - ending.length);
  const forms: Record<string, string> = {};
  for (const subject of config.subjects) {
    const subjectEnding = endings[subject.code];
    // A rule table that does not cover a configured subject is a
    // configuration error. Fail loudly rather than produce a chart with a gap.
    if (subjectEnding === undefined) {
      throw new Error(
        `No ${tenseCode} ending for subject "${subject.code}" in ${languageCode}.`,
      );
    }
    forms[subject.code] = stem + subjectEnding;
  }
  return { ok: true, forms };
}

/**
 * The ending each subject takes in one regular group and tense — the table
 * {@link generateRegularForms} builds a form from, for showing a lesson's
 * stem-and-ending breakdown (spec 28 §8.3). `null` when the language has no
 * regular rules for the tense, or no such group. A table of endings says what a
 * *regular* verb does; it does not say that any particular verb is regular.
 */
export function getRegularEndings({
  languageCode,
  tenseCode,
  groupCode,
}: {
  languageCode: string;
  tenseCode: string;
  groupCode: string;
}): Readonly<Record<string, string>> | null {
  return (
    RULES_BY_LANGUAGE_AND_TENSE[languageCode]?.[tenseCode]?.endings[
      groupCode
    ] ?? null
  );
}
