import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ConjugationExerciseExitDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

/**
 * Leaving an exercise halfway (spec 28 §9, owner decision 2026-12-15): the
 * answers given so far are kept for a day, but nothing about the item's stage
 * or schedule changes until the exercise is finished. The wording says both, so
 * a learner neither fears losing their answers nor thinks leaving counted.
 */
export function ConjugationExerciseExitDialog({
  open,
  onOpenChange,
  onConfirm,
}: ConjugationExerciseExitDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Leave this exercise?</DialogTitle>
          <DialogDescription>
            Your answers so far are kept for a day, so you can pick up where you
            stopped. Your progress doesn&apos;t change until you finish the
            exercise.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Keep practicing
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            Leave exercise
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
