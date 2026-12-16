"use client";

import { useState, useTransition } from "react";

import { resetGrammarPracticeAction } from "@/app/(app)/settings/danger/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/**
 * Spec 28 §19 — Reset Grammar Practice, for the learner's active language.
 * The dialog says what goes and, as plainly, what stays: the point of a
 * dedicated reset is that it cannot be mistaken for the vocabulary one.
 */
export function ResetGrammarPracticePanel() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  function handleReset() {
    setError(null);
    startTransition(async () => {
      const result = await resetGrammarPracticeAction({
        idempotencyKey: crypto.randomUUID(),
      });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setOpen(false);
      setSuccessMessage(
        result.data.affectedItemCount === 0
          ? "You had no Grammar Practice progress in this language — nothing was reset."
          : "Grammar Practice progress for this language was reset.",
      );
    });
  }

  return (
    <div className="border-b border-border py-4 first:pt-0 last:border-b-0">
      <h3 className="text-sm font-medium text-foreground">
        Reset Grammar Practice
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Starts conjugation practice over for your current language: lessons,
        stages, review dates, mastery and statistics. Your vocabulary and
        grammar progress is not affected.
      </p>

      <div className="mt-2">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="destructive">Reset Grammar Practice</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reset Grammar Practice?</DialogTitle>
              <DialogDescription>
                This removes the conjugation lessons you have completed, every
                verb&apos;s stage and review date, mastered conjugations,
                unfinished exercises and your conjugation statistics for your
                current language. You will need to take the lessons again.
              </DialogDescription>
            </DialogHeader>

            <p className="text-sm text-muted-foreground">
              Your vocabulary and grammar progress, and your history of
              completed practice sessions, are kept. Grammar Practice stays
              unlocked as long as your vocabulary progress qualifies.
            </p>

            {error ? (
              <p role="alert" className="text-sm text-state-error">
                {error}
              </p>
            ) : null}

            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleReset}
                disabled={isPending}
              >
                Confirm Reset
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <p className="mt-1 text-sm" aria-live="polite">
        {successMessage ? (
          <span className="text-state-success">{successMessage}</span>
        ) : null}
      </p>
    </div>
  );
}
