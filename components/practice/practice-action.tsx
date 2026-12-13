import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";

type PracticeActionProps = {
  /** Null until the destination route ships, or while the feature is locked; renders a disabled control instead of a link. */
  href: string | null;
  children: ReactNode;
  variant?: "default" | "outline";
  className?: string;
  /** What the disabled control says. "Coming soon" for an unbuilt route; "Locked" for an unlock the learner has not earned yet. */
  disabledLabel?: string;
  /** Shown before the disabled label, so a state is never carried by the words alone. */
  disabledIcon?: ReactNode;
};

/**
 * The hub's one way to render a "go somewhere" button. Centralizing the
 * unbuilt-route case here is what keeps every card from linking to a 404:
 * shipping a practice only flips its catalog `href`, and every action for it
 * lights up together. The same disabled control carries "Locked" for a
 * feature that exists but has not been unlocked.
 */
export function PracticeAction({
  href,
  children,
  variant = "default",
  className,
  disabledLabel = "Coming soon",
  disabledIcon,
}: PracticeActionProps) {
  if (href === null) {
    return (
      <Button variant="outline" size="sm" disabled className={className}>
        {disabledIcon}
        {disabledLabel}
      </Button>
    );
  }

  return (
    <Button asChild variant={variant} size="sm" className={className}>
      <Link href={href}>
        {children}
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </Button>
  );
}
