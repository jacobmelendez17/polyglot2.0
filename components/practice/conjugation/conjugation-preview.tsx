import { Button } from "@/components/ui/button";
import type { ConjugationSessionPreviewView } from "@/domains/practice/conjugation";

/**
 * Spec 28 §7.3: "a clear session preview indicating what the learner is about
 * to practice". The sentence is the server's answer for the mode and filters
 * in the URL.
 *
 * Start is disabled, with the reason beside it: practice sessions are a later
 * unit of spec 28, and a button that did nothing — or linked to a page that
 * does not exist — would be worse than one that says so.
 */
export function ConjugationPreview({
  preview,
}: {
  preview: ConjugationSessionPreviewView;
}) {
  return (
    <section
      aria-labelledby="conjugation-preview-heading"
      data-practice-tone="grammar"
      className="practice-sketch flex flex-col gap-3 border-t-4 border-t-(--c) bg-card p-4 lg:sticky lg:top-20"
    >
      <h2
        id="conjugation-preview-heading"
        className="font-heading text-lg font-semibold text-foreground"
      >
        Session preview
      </h2>

      <p aria-live="polite" className="text-sm text-foreground">
        {preview.summary}
      </p>

      {preview.totalCount > 0 ? (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {[
            { label: "New", value: preview.newCount },
            { label: "Reviews", value: preview.reviewCount },
            { label: "Mastered", value: preview.masteredCount },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="rounded-[10px] bg-background px-2 py-1.5"
            >
              <dt className="text-xs text-foreground">{label}</dt>
              <dd className="font-heading text-xl font-semibold text-foreground">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="flex flex-col items-start gap-1.5">
        <Button
          type="button"
          disabled
          aria-describedby="conjugation-start-reason"
        >
          Start session
        </Button>
        <p id="conjugation-start-reason" className="text-sm text-foreground">
          {preview.startUnavailableReason}
        </p>
      </div>
    </section>
  );
}
