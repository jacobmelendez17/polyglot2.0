import { PronunciationButton } from "@/components/shared/pronunciation-button";
import type { ConjugationLessonChartRow } from "@/domains/practice/conjugation";
import { cn } from "@/lib/utils";

/**
 * One form, split where it follows or departs from the regular pattern (spec
 * 28 §8.3: "stem and ending breakdowns", "highlighted conjugation changes").
 * The split is never colour alone (§20): the ending is bold and underlined, and
 * where a form departs from the pattern the underline is wavy *and* the row
 * says so in words. A form no pattern applies to is shown whole.
 */
function FormText({ row }: { row: ConjugationLessonChartRow }) {
  const { breakdown } = row;
  if (!breakdown) return <span>{row.form}</span>;
  return (
    <span>
      {breakdown.lead}
      <span data-part="stem">{breakdown.stem}</span>
      <span
        data-part="ending"
        data-regular={breakdown.followsRegularPattern}
        className={cn(
          "font-bold underline decoration-2 underline-offset-4",
          breakdown.followsRegularPattern
            ? "decoration-solid"
            : "decoration-wavy",
        )}
      >
        {breakdown.ending}
      </span>
    </span>
  );
}

/** What a screen reader hears beyond the form itself: the same split, in words. */
function describeBreakdown(row: ConjugationLessonChartRow): string | null {
  const { breakdown } = row;
  if (!breakdown) return null;
  return breakdown.followsRegularPattern
    ? `Stem ${breakdown.stem}, ending ${breakdown.ending}.`
    : `Differs from the regular pattern from ${breakdown.ending}.`;
}

type ConjugationLessonChartProps = {
  /** "hablar — to speak", for the chart's accessible name. */
  label: string;
  rows: readonly ConjugationLessonChartRow[];
  languageCode: string;
};

/**
 * The verb's chart: a two-column grid read row by row (spec 28 §10.1), each
 * form with its subject, its stem/ending split and a pronunciation control. A
 * list, so a screen reader announces how many forms there are.
 */
export function ConjugationLessonChart({
  label,
  rows,
  languageCode,
}: ConjugationLessonChartProps) {
  const hasSplit = rows.some((row) => row.breakdown !== null);
  const hasDeparture = rows.some(
    (row) => row.breakdown && !row.breakdown.followsRegularPattern,
  );

  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={label} className="grid grid-cols-2 gap-2">
        {rows.map((row) => {
          const note = describeBreakdown(row);
          const departs = row.breakdown && !row.breakdown.followsRegularPattern;
          return (
            <li
              key={row.subjectCode}
              data-subject={row.subjectCode}
              className="flex min-w-0 flex-col gap-1 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
            >
              <span className="text-sm text-foreground">
                {row.subjectLabel}
              </span>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-heading text-xl font-semibold break-words text-foreground sm:text-2xl">
                <FormText row={row} />
                <PronunciationButton
                  size="sm"
                  text={row.form}
                  languageCode={languageCode}
                  label={`${row.subjectLabel} ${row.form}`}
                />
              </span>
              {departs ? (
                <span className="text-xs text-foreground">
                  Differs from the regular pattern
                </span>
              ) : null}
              {note ? <span className="sr-only">{note}</span> : null}
            </li>
          );
        })}
      </ul>
      {hasSplit ? (
        <p className="text-sm text-foreground">
          The{" "}
          <span className="font-bold underline decoration-2 underline-offset-4">
            underlined
          </span>{" "}
          part is the ending.
          {hasDeparture
            ? " A wavy underline marks where a form differs from the regular pattern."
            : ""}
        </p>
      ) : null}
    </div>
  );
}
