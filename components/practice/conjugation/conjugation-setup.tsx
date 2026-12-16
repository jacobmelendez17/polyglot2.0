import type { ConjugationSetupView } from "@/domains/practice/conjugation";

import { ConjugationFilters, ConjugationModeNav } from "./conjugation-controls";
import {
  ConjugationLockedPanel,
  ConjugationUnsupportedPanel,
} from "./conjugation-locked";
import { ConjugationOverview } from "./conjugation-overview";
import { ConjugationPreview } from "./conjugation-preview";
import { ConjugationReplayLessons } from "./conjugation-replay-lessons";
import { ConjugationVerbList } from "./conjugation-verb-list";

const CONTAINER_CLASSES =
  "mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-3 py-6 sm:px-7";

/**
 * Pure composition of the Grammar Practice setup page from its read model;
 * used directly in tests. A Server Component: every control is URL state, so
 * nothing here needs client state.
 */
export function ConjugationSetup({ view }: { view: ConjugationSetupView }) {
  if (view.status === "unsupported_language") {
    return (
      <div className={CONTAINER_CLASSES}>
        <ConjugationUnsupportedPanel />
      </div>
    );
  }

  if (view.status === "locked") {
    return (
      <div className={CONTAINER_CLASSES}>
        <ConjugationLockedPanel unlock={view.unlock} />
      </div>
    );
  }

  return (
    <div className={CONTAINER_CLASSES}>
      <ConjugationOverview
        overview={view.overview}
        isVerbListTruncated={view.isVerbListTruncated}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section
          aria-labelledby="conjugation-choose-heading"
          className="flex min-w-0 flex-col gap-4"
        >
          <h2
            id="conjugation-choose-heading"
            className="font-heading text-lg font-semibold text-foreground"
          >
            Choose what to practice
          </h2>
          <ConjugationModeNav modes={view.modes} />
          <ConjugationFilters
            tenseOptions={view.tenseOptions}
            typeOptions={view.typeOptions}
            sizeOptions={view.sizeOptions}
            exerciseOptions={view.exerciseOptions}
          />
          <ConjugationVerbList
            verbs={view.verbs}
            params={view.params}
            unfilteredVerbCount={view.unfilteredVerbCount}
          />
        </section>

        <div className="flex flex-col gap-4 lg:sticky lg:top-20">
          <ConjugationPreview preview={view.preview} />
          <ConjugationReplayLessons lessons={view.replayLessons} />
        </div>
      </div>
    </div>
  );
}
