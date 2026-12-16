import type {
  ConjugationLessonChartRow,
  ConjugationLessonCompletionResult,
  ConjugationLessonQuestionView,
  ConjugationLessonQuizResult,
  ConjugationLessonQuizStats,
  ConjugationLessonReplay,
  ConjugationLessonStartResult,
  ConjugationLessonStudyView,
} from "@/domains/practice/conjugation";
import { EMPTY_CONJUGATION_LESSON_CONTENT } from "@/domains/curriculum/conjugation";

/**
 * Fixtures for the learner lesson screens' tests, shaped exactly as the server
 * answers (the domain's own types, so a fixture that drifts from the contract
 * fails to compile). None carries an expected answer except where the server
 * itself would have revealed one — in the feedback to a wrong answer.
 */

export const LESSON_TOKEN = "lesson-token-0";
export const SESSION_ID = "6f1f5f0e-1b3c-4f43-9d0e-5c3f4a7f9a10";
export const CHARACTER_HELPERS = ["á", "é", "í", "ó", "ú", "ñ", "¿", "¡"];

const SUBJECTS = [
  { code: "yo", label: "yo" },
  { code: "nosotros", label: "nosotros / nosotras" },
  { code: "tu", label: "tú" },
  { code: "ustedes", label: "ustedes" },
  { code: "el", label: "él / ella / usted" },
  { code: "ellos", label: "ellos / ellas" },
] as const;

const HABLAR_FORMS: Record<string, [form: string, ending: string]> = {
  yo: ["hablo", "o"],
  nosotros: ["hablamos", "amos"],
  tu: ["hablas", "as"],
  ustedes: ["hablan", "an"],
  el: ["habla", "a"],
  ellos: ["hablan", "an"],
};

/** `hablar`'s chart, each form split at the regular pattern's ending. */
export const HABLAR_CHART: ConjugationLessonChartRow[] = SUBJECTS.map(
  ({ code, label }) => {
    const [form, ending] = HABLAR_FORMS[code];
    return {
      subjectCode: code,
      subjectLabel: label,
      form,
      breakdown: {
        lead: "",
        stem: form.slice(0, form.length - ending.length),
        ending,
        followsRegularPattern: true,
      },
    };
  },
);

/** `tener`'s chart: `tengo` departs from the pattern, the rest follow it. */
export const TENER_CHART: ConjugationLessonChartRow[] = [
  {
    subjectCode: "yo",
    subjectLabel: "yo",
    form: "tengo",
    breakdown: {
      lead: "",
      stem: "t",
      ending: "engo",
      followsRegularPattern: false,
    },
  },
  {
    subjectCode: "nosotros",
    subjectLabel: "nosotros / nosotras",
    form: "tenemos",
    breakdown: {
      lead: "",
      stem: "ten",
      ending: "emos",
      followsRegularPattern: true,
    },
  },
  {
    // A form no pattern applies to is shown whole, never split by a guess.
    subjectCode: "tu",
    subjectLabel: "tú",
    form: "tienes",
    breakdown: null,
  },
];

export const SHARED_STUDY: ConjugationLessonStudyView = {
  kind: "shared",
  title: "Regular -AR verbs · Present indicative",
  tenseLabel: "Present indicative",
  groupLabel: "-AR",
  verb: { infinitive: "hablar", meaning: "to speak" },
  chart: HABLAR_CHART,
  endings: [
    { subjectCode: "yo", subjectLabel: "yo", ending: "o" },
    {
      subjectCode: "nosotros",
      subjectLabel: "nosotros / nosotras",
      ending: "amos",
    },
    { subjectCode: "tu", subjectLabel: "tú", ending: "as" },
    { subjectCode: "ustedes", subjectLabel: "ustedes", ending: "an" },
    { subjectCode: "el", subjectLabel: "él / ella / usted", ending: "a" },
    { subjectCode: "ellos", subjectLabel: "ellos / ellas", ending: "an" },
  ],
  content: {
    ...EMPTY_CONJUGATION_LESSON_CONTENT,
    tenseUsage: "Use the present for what is true now.\n\nAlso for habits.",
    explanation: "Drop -ar and add the ending for the subject.",
    examples: [
      { sentence: "Yo hablo español.", translation: "I speak Spanish." },
      { sentence: "Ellos hablan mucho.", translation: "They talk a lot." },
    ],
    commonMistakes: ["Keeping the -ar before the ending."],
    usageNotes: ["Subject pronouns are often dropped."],
  },
};

export const IRREGULAR_STUDY: ConjugationLessonStudyView = {
  kind: "irregular",
  title: "tener (irregular) · Present indicative",
  tenseLabel: "Present indicative",
  groupLabel: null,
  verb: { infinitive: "tener", meaning: "to have" },
  chart: TENER_CHART,
  endings: null,
  content: {
    ...EMPTY_CONJUGATION_LESSON_CONTENT,
    explanation: "Tener changes its stem in some forms.",
    stemChanges: "e → ie in the tú form.",
    irregularEndings: "Yo takes -go.",
    similarPatterns: "Venir follows the same pattern.",
  },
};

export const SESSION_INITIAL: Extract<
  ConjugationLessonStartResult,
  { kind: "session" }
> = {
  kind: "session",
  token: LESSON_TOKEN,
  sessionId: SESSION_ID,
  study: SHARED_STUDY,
  characterHelpers: CHARACTER_HELPERS,
  languageCode: "es-MX",
};

export const REPLAY: ConjugationLessonReplay = {
  study: SHARED_STUDY,
  languageCode: "es-MX",
};

export const COMPLETION: ConjugationLessonCompletionResult = {
  title: "Regular -AR verbs · Present indicative",
  accuracy: 83,
  alreadyCompleted: false,
  remainingLessonCount: 0,
  nextStep: null,
  nextHref: null,
};

export function question(
  subjectCode: (typeof SUBJECTS)[number]["code"],
): ConjugationLessonQuestionView {
  const subject = SUBJECTS.find((entry) => entry.code === subjectCode)!;
  return {
    questionId: `hablar::${subjectCode}`,
    subjectCode,
    subjectLabel: subject.label,
    infinitive: "hablar",
    meaning: "to speak",
    tenseLabel: "Present indicative",
  };
}

export function stats(
  overrides: Partial<ConjugationLessonQuizStats> = {},
): ConjugationLessonQuizStats {
  return {
    requiredCount: 6,
    satisfiedCount: 0,
    attempts: 0,
    correctAttempts: 0,
    ...overrides,
  };
}

/** What starting the quiz, or answering a question, returns. */
export function quizResult(
  overrides: Partial<ConjugationLessonQuizResult> = {},
): ConjugationLessonQuizResult {
  return {
    token: "quiz-token",
    phase: "quiz",
    currentQuestion: question("yo"),
    quizStats: stats(),
    characterHelpers: CHARACTER_HELPERS,
    ...overrides,
  };
}
