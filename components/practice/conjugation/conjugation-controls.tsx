import Link from "next/link";

import type {
  ConjugationFilterOptionView,
  ConjugationModeOptionView,
} from "@/domains/practice/conjugation";

/**
 * Same signpost-link pattern as the Practice hub's skill filter: the choices
 * are URL state, so the server renders the chosen view, the controls are plain
 * links (shareable, back-button friendly, working without JavaScript), and
 * `aria-current` carries the selection — never color alone.
 */
const PILL_CLASSES =
  "inline-flex items-center gap-2 rounded-lg border border-border bg-secondary px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=page]:border-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background";

export function ConjugationModeNav({
  modes,
}: {
  modes: readonly ConjugationModeOptionView[];
}) {
  const active = modes.find((mode) => mode.isActive);

  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="Session mode">
        <ul className="flex flex-wrap gap-2">
          {modes.map((mode) => (
            <li key={mode.mode}>
              <Link
                href={mode.href}
                scroll={false}
                aria-current={mode.isActive ? "page" : undefined}
                className={PILL_CLASSES}
              >
                {mode.label}
                {mode.count === null ? null : (
                  <span
                    className="text-xs"
                    aria-label={`${mode.count} available`}
                  >
                    {mode.count}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {active ? (
        <p className="text-sm text-foreground">{active.description}</p>
      ) : null}
    </div>
  );
}

function FilterGroup({
  label,
  options,
  caption,
}: {
  label: string;
  options: readonly ConjugationFilterOptionView[];
  /** Words shown before the pills, for a choice whose pills do not explain themselves. */
  caption?: string;
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap items-center gap-2">
        {caption ? (
          <li className="text-sm text-foreground" aria-hidden="true">
            {caption}
          </li>
        ) : null}
        {options.map((option) => (
          <li key={option.value}>
            <Link
              href={option.href}
              scroll={false}
              aria-current={option.isActive ? "page" : undefined}
              className={PILL_CLASSES}
            >
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Tense and verb-type filters, how many items a session practices, and — only
 * when the mode can hold Mastered items — what they are practiced with. The tense
 * group is absent until the language has more than one tense.
 */
export function ConjugationFilters({
  tenseOptions,
  typeOptions,
  sizeOptions,
  exerciseOptions,
}: {
  tenseOptions: readonly ConjugationFilterOptionView[];
  typeOptions: readonly ConjugationFilterOptionView[];
  sizeOptions: readonly ConjugationFilterOptionView[];
  exerciseOptions: readonly ConjugationFilterOptionView[];
}) {
  return (
    <div className="flex flex-col gap-2">
      {tenseOptions.length > 0 ? (
        <FilterGroup label="Tense" options={tenseOptions} />
      ) : null}
      <FilterGroup label="Verb type" options={typeOptions} />
      <FilterGroup label="Session size" options={sizeOptions} />
      {exerciseOptions.length > 0 ? (
        <FilterGroup
          label="Practice mastered items with"
          caption="Mastered items:"
          options={exerciseOptions}
        />
      ) : null}
    </div>
  );
}
