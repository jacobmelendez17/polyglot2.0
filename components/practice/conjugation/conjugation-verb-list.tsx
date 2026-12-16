import Form from "next/form";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  ALL_TENSES,
  CONJUGATION_SETUP_HREF,
  CONJUGATION_STAGE_LABELS,
  type ConjugationItemView,
  type ConjugationSetupParams,
  type ConjugationVerbRowView,
} from "@/domains/practice/conjugation";
import { cn } from "@/lib/utils";

import { ConjugationStateBadge } from "./conjugation-state-badge";

const CLASSIFICATION_LABELS = {
  regular: "Regular",
  irregular: "Irregular",
} as const;

/** One tense of one verb: which tense, regular or irregular, where it stands, and when it is next due. */
function ConjugationItemLine({ item }: { item: ConjugationItemView }) {
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="font-medium text-foreground">{item.tenseLabel}</span>
      {item.classification ? (
        <span className="text-xs text-foreground">
          {CLASSIFICATION_LABELS[item.classification]}
        </span>
      ) : null}
      <ConjugationStateBadge state={item.state} />
      {item.stage && item.state !== "mastered" ? (
        <span className="text-xs text-foreground">
          {CONJUGATION_STAGE_LABELS[item.stage]}
        </span>
      ) : null}
      {item.nextReviewLabel ? (
        <span className="text-xs text-foreground">
          Next review {item.nextReviewLabel}
        </span>
      ) : null}
      {item.lesson ? (
        <span className="text-xs text-foreground">
          {item.lesson === "needed" ? "Lesson first" : "Lesson done"}
        </span>
      ) : null}
    </li>
  );
}

function VerbRow({
  verb,
  showCheckbox,
}: {
  verb: ConjugationVerbRowView;
  showCheckbox: boolean;
}) {
  const checkboxId = `conjugation-verb-${verb.learningItemId}`;
  const itemsId = `${checkboxId}-items`;
  const name = (
    <>
      <span className="font-heading text-lg font-semibold text-foreground">
        {verb.infinitive}
      </span>{" "}
      <span className="text-sm text-foreground">{verb.meaning}</span>
    </>
  );

  return (
    <li
      data-eligible={verb.isEligible}
      className={cn(
        "flex flex-col gap-2 rounded-xl p-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4",
        verb.isEligible
          ? "bg-card ring-1 ring-foreground/10"
          : "border border-dashed border-border bg-muted/40",
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {showCheckbox ? (
          <input
            // An uncontrolled checkbox keeps what was last done to it (React
            // marks it as set when it is created), so a new `defaultChecked`
            // alone would not reach it. Going Back to an address with no ticked
            // verbs left the boxes ticked beside a preview that said nothing was
            // selected. Remounting when the server's answer for this verb
            // changes keeps the boxes and the preview telling the same story.
            key={`${verb.isSelected}-${verb.isSelectable}`}
            type="checkbox"
            id={checkboxId}
            name="verb"
            value={verb.learningItemId}
            defaultChecked={verb.isSelected}
            disabled={!verb.isSelectable}
            aria-describedby={itemsId}
            className="mt-1.5 size-4 shrink-0 accent-primary disabled:cursor-not-allowed disabled:opacity-50"
          />
        ) : null}
        <div className="min-w-0">
          {showCheckbox ? (
            <label htmlFor={checkboxId}>{name}</label>
          ) : (
            <p>{name}</p>
          )}
          <p className="text-xs text-foreground">Level {verb.levelNumber}</p>
          {verb.lockedReason ? (
            <p className="mt-1 text-sm text-foreground">{verb.lockedReason}</p>
          ) : null}
        </div>
      </div>

      <ul
        id={itemsId}
        aria-label={`${verb.infinitive} conjugations`}
        className="flex flex-col gap-1.5"
      >
        {verb.items.map((item) => (
          <ConjugationItemLine key={item.tenseCode} item={item} />
        ))}
      </ul>
    </li>
  );
}

type ConjugationVerbListProps = {
  verbs: readonly ConjugationVerbRowView[];
  params: ConjugationSetupParams;
  /** How many verbs exist before filters, to tell "none yet" from "none match". */
  unfilteredVerbCount: number;
};

/**
 * The learner's verbs with where each stands. Locked verbs are listed but can
 * never be ticked — the checkbox is disabled here, and the server ignores a
 * ticked id that is not selectable regardless (`buildConjugationSetupView`).
 *
 * Specific mode is a plain GET form: ticking does nothing until "Update
 * selection", which reloads the page with the chosen verbs in the URL, so the
 * preview is always the server's answer and the page works without JavaScript.
 */
export function ConjugationVerbList({
  verbs,
  params,
  unfilteredVerbCount,
}: ConjugationVerbListProps) {
  if (verbs.length === 0) {
    return unfilteredVerbCount === 0 ? (
      <p className="rounded-xl bg-card p-4 text-sm text-foreground ring-1 ring-foreground/10">
        No verbs found in your unlocked levels yet.
      </p>
    ) : (
      <div className="flex flex-col items-start gap-2 rounded-xl bg-card p-4 text-sm text-foreground ring-1 ring-foreground/10">
        <p>No verbs match these filters.</p>
        <Button asChild size="sm" variant="outline">
          <Link href={CONJUGATION_SETUP_HREF} scroll={false}>
            Clear filters
          </Link>
        </Button>
      </div>
    );
  }

  const isSpecific = params.mode === "specific";
  const list = (
    <ul aria-label="Your verbs" className="flex flex-col gap-2">
      {verbs.map((verb) => (
        <VerbRow
          key={verb.learningItemId}
          verb={verb}
          showCheckbox={isSpecific}
        />
      ))}
    </ul>
  );

  if (!isSpecific) return list;

  return (
    <Form action={CONJUGATION_SETUP_HREF} className="flex flex-col gap-3">
      <input type="hidden" name="mode" value="specific" />
      {params.tense !== ALL_TENSES ? (
        <input type="hidden" name="tense" value={params.tense} />
      ) : null}
      {params.type !== "all" ? (
        <input type="hidden" name="type" value={params.type} />
      ) : null}
      {params.size !== undefined ? (
        <input type="hidden" name="size" value={params.size} />
      ) : null}
      {params.exercise !== undefined ? (
        <input type="hidden" name="exercise" value={params.exercise} />
      ) : null}
      {list}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="outline" size="sm">
          Update selection
        </Button>
        <span className="text-sm text-foreground">
          Applies to the verbs shown.
        </span>
      </div>
    </Form>
  );
}
