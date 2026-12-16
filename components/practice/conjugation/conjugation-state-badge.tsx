import {
  CircleCheck,
  CircleDashed,
  Clock,
  Hourglass,
  Lock,
  RotateCcw,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

import type { ConjugationItemState } from "@/domains/practice/conjugation";
import { cn } from "@/lib/utils";

/**
 * Spec 28 §7.3: "The interface must distinguish unavailable, locked, new,
 * reviewable, and mastered content" — and §20 forbids color as the only cue.
 * Every state therefore has its own icon *and* its own words; color only
 * reinforces them. Locked reuses the dashed muted treatment the level pages
 * already give locked content, so "not yet" looks the same everywhere.
 *
 * Every label is primary text, in a tint or an outline rather than on a solid
 * fill: muted text and the Master green behind light text both fall short of
 * 4.5:1 in the light theme (code-standards.md, ui-context.md), and these words
 * are the state.
 */
const STATE_PRESENTATION: Record<
  ConjugationItemState,
  { label: string; Icon: LucideIcon; className: string }
> = {
  locked: {
    label: "Locked",
    Icon: Lock,
    className: "border border-dashed border-border bg-muted text-foreground",
  },
  unavailable: {
    label: "No content yet",
    Icon: CircleDashed,
    className: "border border-border bg-background text-foreground",
  },
  new: {
    label: "New",
    Icon: Sparkles,
    className: "bg-primary/15 text-foreground",
  },
  reviewable: {
    label: "Review due",
    Icon: RotateCcw,
    className: "bg-state-warning/30 text-foreground",
  },
  scheduled: {
    label: "Scheduled",
    Icon: Clock,
    className: "bg-secondary text-secondary-foreground",
  },
  waiting: {
    label: "Content not available yet",
    Icon: Hourglass,
    className: "border border-border bg-secondary text-secondary-foreground",
  },
  mastered: {
    label: "Mastered",
    Icon: CircleCheck,
    className: "border border-srs-master bg-srs-master/25 text-foreground",
  },
};

export function conjugationStateLabel(state: ConjugationItemState): string {
  return STATE_PRESENTATION[state].label;
}

export function ConjugationStateBadge({
  state,
  className,
}: {
  state: ConjugationItemState;
  className?: string;
}) {
  const { label, Icon, className: stateClassName } = STATE_PRESENTATION[state];
  return (
    <span
      data-state={state}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium",
        stateClassName,
        className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}
