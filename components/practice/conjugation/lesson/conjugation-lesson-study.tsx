import { ExitFocusButton } from "@/components/shared/exit-focus-button";
import { Button } from "@/components/ui/button";
import type { ConjugationLessonStudyView } from "@/domains/practice/conjugation";

import { ConjugationLessonBody } from "./conjugation-lesson-body";

type ConjugationLessonStudyProps = {
  study: ConjugationLessonStudyView;
  languageCode: string;
  isPending: boolean;
  onStartQuiz: () => void;
  onExit: () => void;
};

/**
 * The lesson being read (spec 28 §8): the exit control, the lesson's name, its
 * body, and — once the learner has read it — the way into the quiz. The quiz is
 * always one tap away at the end; nothing is hidden behind a "have you read
 * this" gate, since reading is the learner's to judge.
 */
export function ConjugationLessonStudy({
  study,
  languageCode,
  isPending,
  onStartQuiz,
  onExit,
}: ConjugationLessonStudyProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-4 pb-10 sm:px-6">
      <div className="flex items-center justify-between">
        <ExitFocusButton label="Exit lesson" onClick={onExit} />
        <p className="text-sm text-foreground">Grammar lesson</p>
      </div>

      <header className="flex flex-col gap-1">
        <p className="text-sm text-foreground">{study.tenseLabel}</p>
        <h1 className="font-heading text-3xl font-semibold text-foreground">
          {study.title}
        </h1>
      </header>

      <ConjugationLessonBody study={study} languageCode={languageCode} />

      <footer className="flex flex-col items-start gap-2 border-t border-border pt-6">
        {/* Every action on the Grammar Practice screens uses `secondary`, not
            the default variant: the default's label is below 4.5:1 in both
            themes (a shared token — see Open Questions in the progress
            tracker), and text that carries meaning must reach it. */}
        <Button
          type="button"
          variant="secondary"
          size="lg"
          onClick={onStartQuiz}
          disabled={isPending}
        >
          Start quiz
        </Button>
        <p className="text-sm text-foreground">
          You&apos;ll type each form of{" "}
          {study.verb ? study.verb.infinitive : "the verb"}. Accents matter.
        </p>
      </footer>
    </div>
  );
}
