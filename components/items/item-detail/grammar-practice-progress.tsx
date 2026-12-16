import Link from "next/link";

import { EMPTY_FIELD } from "@/domains/curriculum";
import type { VerbGrammarProgressView } from "@/domains/practice/conjugation";

/**
 * A verb's Grammar Practice progress, beneath its vocabulary progress (spec 28
 * §18). Its own heading, its own words and its own accuracy — never folded into
 * the vocabulary rows above it, so the learner can tell "how well I know the
 * word" from "how well I conjugate it" at a glance.
 *
 * Every state is words, not just color: the stage label states where the tense
 * stands, and "Next practice" says whether it can be practiced now.
 */
export function GrammarPracticeProgress({
  view,
}: {
  view: VerbGrammarProgressView;
}) {
  return (
    <section
      aria-labelledby="item-grammar-practice-heading"
      className="flex flex-col gap-3 border-t border-border pt-6"
    >
      <div>
        <h3
          id="item-grammar-practice-heading"
          className="font-heading text-xl font-semibold text-foreground"
        >
          Grammar Practice
        </h3>
        <p className="mt-1 text-sm text-foreground">
          How you are doing with this verb&apos;s conjugations — separate from
          its vocabulary stage above.
        </p>
      </div>

      {view.lockedReason ? (
        <p className="text-base text-foreground">{view.lockedReason}</p>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-120 border-collapse text-left text-sm text-foreground">
          <caption className="sr-only">
            Grammar Practice progress by tense
          </caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-2 pr-4 font-semibold">
                Tense
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Stage
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Next practice
              </th>
              <th scope="col" className="py-2 pr-4 font-semibold">
                Right first time
              </th>
              <th scope="col" className="py-2 font-semibold">
                Exercises done
              </th>
            </tr>
          </thead>
          <tbody>
            {view.tenses.map((tense) => (
              <tr
                key={tense.tenseCode}
                data-state={tense.state}
                className="border-b border-border last:border-b-0"
              >
                <th scope="row" className="py-2 pr-4 font-medium">
                  {tense.tenseLabel}
                </th>
                <td className="py-2 pr-4">{tense.progressLabel}</td>
                <td className="py-2 pr-4">
                  {tense.nextPractice ?? EMPTY_FIELD}
                </td>
                <td className="py-2 pr-4">
                  {tense.accuracyPercent === null
                    ? EMPTY_FIELD
                    : `${tense.accuracyPercent}%`}
                </td>
                <td className="py-2">{String(tense.exercisesFinished)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Link
        href={view.practiceHref}
        className="w-fit rounded-md text-sm font-medium text-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        Open Grammar Practice
      </Link>
    </section>
  );
}
