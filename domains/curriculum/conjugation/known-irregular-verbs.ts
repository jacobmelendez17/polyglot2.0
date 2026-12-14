/**
 * Verbs the regular rules must never be applied to (spec 28 §16.1: "Prevent
 * automatic regular rules from being incorrectly applied to known irregular
 * forms").
 *
 * The regular generator can refuse an infinitive whose *spelling* tells it the
 * forms change (`coger`, `enviar`). It cannot see a stem change or an irregular
 * `yo` form in the spelling: `poder` and `tener` look exactly like `comer`. So
 * the verbs a learner meets first and most often are listed here, by name,
 * and the generator and the Admin screens both refuse to treat them as regular.
 *
 * **This list is a safety net, not a classification.** It is not exhaustive and
 * never will be; an irregular verb that is missing is still caught by the rule
 * that matters, which is that an administrator classifies every verb and
 * approves every chart before it is published. Only verbs that are certainly
 * irregular in the tense belong here, so the list can refuse a verb but never
 * wrongly forbid a regular one. Verbs the generator already refuses by spelling
 * (`hacer`, `decir`, `traer`, `caer`, `conocer`, `seguir`) are left out:
 * listing them would change nothing.
 */

type KnownIrregularByTense = Readonly<Record<string, ReadonlySet<string>>>;

/** Irregular `yo`, or irregular throughout: the verbs that look regular and are not. */
const SPANISH_IRREGULAR_YO_OR_WHOLLY_IRREGULAR = [
  "ser",
  "estar",
  "haber",
  "dar",
  "saber",
  "caber",
  "ver",
  "poner",
  "salir",
  "tener",
  "venir",
  "valer",
  // Compounds that follow poner / tener / venir / valer.
  "componer",
  "proponer",
  "suponer",
  "imponer",
  "exponer",
  "oponer",
  "disponer",
  "reponer",
  "contener",
  "mantener",
  "obtener",
  "detener",
  "sostener",
  "retener",
  "entretener",
  "convenir",
  "prevenir",
  "intervenir",
  "equivaler",
];

/** Stem-changing verbs: e → ie, o → ue, u → ue and e → i. */
const SPANISH_STEM_CHANGING = [
  // e → ie
  "pensar",
  "empezar",
  "comenzar",
  "cerrar",
  "despertar",
  "entender",
  "perder",
  "querer",
  "preferir",
  "sentir",
  "mentir",
  "divertir",
  "sugerir",
  "recomendar",
  "encender",
  "defender",
  "atender",
  "negar",
  "regar",
  "sentar",
  "calentar",
  "confesar",
  "gobernar",
  "nevar",
  "herir",
  "hervir",
  "convertir",
  "advertir",
  "referir",
  "transferir",
  "temblar",
  "apretar",
  "acertar",
  "sembrar",
  // o → ue
  "poder",
  "volver",
  "devolver",
  "resolver",
  "encontrar",
  "recordar",
  "contar",
  "mostrar",
  "demostrar",
  "costar",
  "dormir",
  "morir",
  "almorzar",
  "probar",
  "aprobar",
  "soñar",
  "volar",
  "mover",
  "llover",
  "doler",
  "acostar",
  "colgar",
  "rogar",
  "sonar",
  "soler",
  "oler",
  "forzar",
  "esforzar",
  "renovar",
  // u → ue
  "jugar",
  // e → i
  "pedir",
  "servir",
  "repetir",
  "competir",
  "vestir",
  "medir",
  "despedir",
  // Other vowel changes
  "adquirir",
  "errar",
];

const SPANISH_PRESENT_INDICATIVE = new Set([
  ...SPANISH_IRREGULAR_YO_OR_WHOLLY_IRREGULAR,
  ...SPANISH_STEM_CHANGING,
]);

const KNOWN_IRREGULAR_VERBS: Readonly<Record<string, KnownIrregularByTense>> = {
  "es-MX": { present_indicative: SPANISH_PRESENT_INDICATIVE },
};

/** The verbs on the list for this language and tense, for tests and tooling that check the list itself. */
export function getKnownIrregularVerbs(
  languageCode: string,
  tenseCode: string,
): readonly string[] {
  return [...(KNOWN_IRREGULAR_VERBS[languageCode]?.[tenseCode] ?? [])];
}

/**
 * Whether this infinitive is a verb the language's regular rules must not be
 * applied to for this tense. Case- and whitespace-insensitive, like the
 * generator. `false` means only "not on the list", never "regular".
 */
export function isKnownIrregularVerb({
  languageCode,
  tenseCode,
  infinitive,
}: {
  languageCode: string;
  tenseCode: string;
  infinitive: string;
}): boolean {
  const verbs = KNOWN_IRREGULAR_VERBS[languageCode]?.[tenseCode];
  if (!verbs) return false;
  return verbs.has(infinitive.trim().normalize("NFC").toLowerCase());
}
