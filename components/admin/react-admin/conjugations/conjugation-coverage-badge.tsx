import { Archive, CircleDashed, Clock, Check, PencilLine } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ConjugationCoverageStatus } from "@/domains/curriculum/conjugation";

import { COVERAGE_LABELS } from "./conjugation-labels";

/**
 * Every label is primary text, in a tint or an outline rather than in the state
 * color itself: muted text, and the warning and success colors used as text,
 * fall short of 4.5:1 in the light theme (ui-context.md), and these words are
 * the state. The learner-side badges follow the same rule.
 */
const CONFIG: Record<
  ConjugationCoverageStatus,
  { icon: typeof Check; className: string }
> = {
  missing: {
    icon: CircleDashed,
    className:
      "border border-dashed border-border bg-background text-foreground",
  },
  pending: { icon: Clock, className: "bg-state-warning/30 text-foreground" },
  published: { icon: Check, className: "bg-state-success/25 text-foreground" },
  changes_pending: {
    icon: PencilLine,
    className: "bg-state-warning/30 text-foreground",
  },
  archived: {
    icon: Archive,
    className: "border border-border bg-muted text-foreground",
  },
};

/** Where one conjugation stands. An icon and text together, never color alone (ui-context.md's accessibility rule). */
export function ConjugationCoverageBadge({
  status,
}: {
  status: ConjugationCoverageStatus;
}) {
  const { icon: Icon, className } = CONFIG[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {COVERAGE_LABELS[status]}
    </span>
  );
}
