import type { ConjugationLanguageConfig } from "@/domains/curriculum/conjugation";
import { splitSentenceAtBlank } from "@/domains/curriculum/conjugation";
import type { PublishedSentence } from "@/domains/curriculum/conjugation/sentence-content-repository";
import { LessonError } from "@/lib/errors/lesson-errors";
import { formatRelativeTime } from "@/lib/time/format-relative-time";

import { deriveAttemptProgress } from "./conjugation-attempt";
import type {
  StoredAnswer,
  StoredAttempt,
} from "./conjugation-attempt-repository";
import { CONJUGATION_STAGE_LABELS } from "./conjugation-config";
import type {
  ConjugationExerciseCellView,
  ConjugationExerciseOutcomeView,
  ConjugationExerciseView,
} from "./conjugation-exercise-types";
import { describeStageMove } from "./conjugation-schedule";

/**
 * The learner-facing picture of one exercise, worked out from its recorded
 * answers (spec 28 §9). Pure: every input is already read and already scoped to
 * one learner, and `now` is injected. The state of an exercise is never stored
 * as such — it is what the answers say — so a resumed exercise, a retried
 * request and a freshly started one all produce the view the same way.
 */
export function buildExerciseView({
  config,
  tenseCode,
  verb,
  attempt,
  answers,
  expected,
  sentences,
  now,
}: {
  config: ConjugationLanguageConfig;
  tenseCode: string;
  verb: { infinitive: string; meaning: string };
  attempt: StoredAttempt;
  answers: readonly StoredAnswer[];
  /** The form that is right for each subject, as shown after a miss. */
  expected: ReadonlyMap<string, string>;
  /** Sentence exercises: the sentence given for each subject. */
  sentences: ReadonlyMap<string, PublishedSentence>;
  now: Date;
}): ConjugationExerciseView {
  const tense = config.tenses.find((candidate) => candidate.code === tenseCode);
  if (!tense) throw new LessonError("LESSON_STATE_INVALID");

  const subjectCodes = config.subjects.map((subject) => subject.code);
  const progress = deriveAttemptProgress(subjectCodes, answers);
  const answersBySubject = new Map<string, StoredAnswer[]>();
  for (const answer of answers) {
    const list = answersBySubject.get(answer.subjectCode) ?? [];
    list.push(answer);
    answersBySubject.set(answer.subjectCode, list);
  }

  const cells = config.subjects.map((subject): ConjugationExerciseCellView => {
    const given = answersBySubject.get(subject.code) ?? [];
    const last = given[given.length - 1];
    const isDone = progress.done.includes(subject.code);

    let sentence: ConjugationExerciseCellView["sentence"] = null;
    if (attempt.kind !== "chart") {
      const published = sentences.get(subject.code);
      const parts = published ? splitSentenceAtBlank(published.text) : null;
      if (!published || !parts)
        throw new LessonError("CURRICULUM_VALIDATION_FAILED");
      sentence = {
        before: parts.before,
        after: parts.after,
        hint: verb.infinitive,
        translation: published.translation,
      };
    }

    return {
      subjectCode: subject.code,
      subjectLabel: subject.label,
      status: isDone ? "done" : "pending",
      tryNumber: given.length + 1,
      doneAnswer: isDone && last ? last.answer : null,
      lastMiss:
        !isDone && last && !last.isCorrect
          ? {
              entered: last.answer,
              expected: expected.get(subject.code) ?? "",
            }
          : null,
      sentence,
    };
  });

  return {
    attemptId: attempt.id,
    kind: attempt.kind,
    isSupplemental: attempt.isSupplemental,
    learningItemId: attempt.learningItemId,
    tenseCode,
    infinitive: verb.infinitive,
    meaning: verb.meaning,
    tenseLabel: tense.label,
    stageLabel: attempt.isSupplemental
      ? "Mastered · supplemental practice"
      : CONJUGATION_STAGE_LABELS[attempt.stageBefore],
    cells,
    queue: progress.pending,
    requiredCount: subjectCodes.length,
    doneCount: progress.done.length,
    isFinished: attempt.status === "finished",
    outcome:
      attempt.status === "finished"
        ? buildOutcome({ config, attempt, answers, expected, now })
        : null,
  };
}

function buildOutcome({
  config,
  attempt,
  answers,
  expected,
  now,
}: {
  config: ConjugationLanguageConfig;
  attempt: StoredAttempt;
  answers: readonly StoredAnswer[];
  expected: ReadonlyMap<string, string>;
  now: Date;
}): ConjugationExerciseOutcomeView {
  const firstTries = answers.filter((answer) => answer.tryNumber === 1);
  const missed = config.subjects.flatMap((subject) => {
    const first = firstTries.find(
      (answer) => answer.subjectCode === subject.code,
    );
    return first && !first.isCorrect
      ? [
          {
            subjectLabel: subject.label,
            entered: first.answer,
            expected: expected.get(subject.code) ?? "",
          },
        ]
      : [];
  });

  const graded = !attempt.isSupplemental && attempt.stageAfter !== null;
  return {
    isClean: attempt.isClean === true,
    isSupplemental: attempt.isSupplemental,
    subjectCount: config.subjects.length,
    firstTryCorrectCount: firstTries.filter((answer) => answer.isCorrect)
      .length,
    stageLabel: graded ? CONJUGATION_STAGE_LABELS[attempt.stageAfter!] : null,
    direction: graded
      ? describeStageMove(attempt.stageBefore, attempt.stageAfter!)
      : null,
    nextReviewLabel:
      graded && attempt.nextReviewAt
        ? formatRelativeTime(attempt.nextReviewAt, now)
        : null,
    missed,
  };
}
