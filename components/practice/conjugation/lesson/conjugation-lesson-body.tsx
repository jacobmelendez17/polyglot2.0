import { PronunciationButton } from "@/components/shared/pronunciation-button";
import { lessonFieldLabel } from "@/domains/curriculum/conjugation";
import type { ConjugationLessonStudyView } from "@/domains/practice/conjugation";

import { ConjugationLessonChart } from "./conjugation-lesson-chart";

function Section({
  id,
  heading,
  children,
}: {
  id: string;
  heading: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2
        id={id}
        className="font-heading text-lg font-semibold text-foreground"
      >
        {heading}
      </h2>
      {children}
    </section>
  );
}

/** A written paragraph: blank lines separate paragraphs, a single line break stays one. */
function Paragraphs({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3">
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p
          key={index}
          className="text-base leading-relaxed whitespace-pre-line text-foreground"
        >
          {paragraph}
        </p>
      ))}
    </div>
  );
}

function Notes({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5 text-base leading-relaxed text-foreground">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

type ConjugationLessonBodyProps = {
  study: ConjugationLessonStudyView;
  /** `languages.code` (`es-MX`), to pick a voice for the pronunciation controls. */
  languageCode: string;
};

/**
 * What a lesson says, in the order spec 28 §8.2 and §8.3 list it: when the
 * tense is used, how it works, the pattern (the endings, and a verb's own
 * chart), the irregular detail where a lesson has any, examples, common
 * mistakes, and notes. A section nobody wrote is simply absent — the page never
 * shows a heading with nothing under it. The same body serves the lesson being
 * taken and the lesson read again, so the two can never differ.
 */
export function ConjugationLessonBody({
  study,
  languageCode,
}: ConjugationLessonBodyProps) {
  const { content, kind } = study;
  const label = (field: Parameters<typeof lessonFieldLabel>[1]) =>
    lessonFieldLabel(kind, field);

  const irregularSections = [
    ["stemChanges", content.stemChanges],
    ["spellingChanges", content.spellingChanges],
    ["irregularEndings", content.irregularEndings],
    ["similarPatterns", content.similarPatterns],
  ] as const;

  return (
    <div className="flex flex-col gap-8">
      {content.tenseUsage ? (
        <Section id="lesson-tense-usage" heading={label("tenseUsage")}>
          <Paragraphs text={content.tenseUsage} />
        </Section>
      ) : null}

      {content.explanation ? (
        <Section id="lesson-explanation" heading={label("explanation")}>
          <Paragraphs text={content.explanation} />
        </Section>
      ) : null}

      {study.endings ? (
        <Section
          id="lesson-endings"
          heading={
            study.groupLabel ? `The ${study.groupLabel} endings` : "The endings"
          }
        >
          <ul
            aria-label={
              study.groupLabel ? `${study.groupLabel} endings` : "Endings"
            }
            className="grid grid-cols-2 gap-2"
          >
            {study.endings.map((entry) => (
              <li
                key={entry.subjectCode}
                data-subject={entry.subjectCode}
                className="flex min-w-0 flex-col gap-1 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
              >
                <span className="text-sm text-foreground">
                  {entry.subjectLabel}
                </span>
                <span className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
                  -{entry.ending}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {study.chart && study.verb ? (
        <Section
          id="lesson-chart"
          heading={
            kind === "shared"
              ? `Example: ${study.verb.infinitive}`
              : `${study.verb.infinitive} — ${study.verb.meaning}`
          }
        >
          {kind === "shared" ? (
            <p className="text-sm text-foreground">
              {study.verb.infinitive} means &ldquo;{study.verb.meaning}&rdquo;.
              Every regular {study.groupLabel} verb follows this pattern.
            </p>
          ) : null}
          <ConjugationLessonChart
            label={`${study.verb.infinitive}, ${study.tenseLabel}`}
            rows={study.chart}
            languageCode={languageCode}
          />
        </Section>
      ) : null}

      {irregularSections.map(([field, text]) =>
        text ? (
          <Section key={field} id={`lesson-${field}`} heading={label(field)}>
            <Paragraphs text={text} />
          </Section>
        ) : null,
      )}

      {content.examples.length > 0 ? (
        <Section id="lesson-examples" heading={label("examples")}>
          <ul className="flex flex-col gap-3">
            {content.examples.map((example, index) => (
              <li
                key={index}
                className="flex items-start justify-between gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
              >
                <div className="min-w-0">
                  <p className="font-heading text-lg font-semibold text-foreground">
                    {example.sentence}
                  </p>
                  <p className="text-sm text-foreground">
                    {example.translation}
                  </p>
                </div>
                <PronunciationButton
                  size="sm"
                  text={example.sentence}
                  languageCode={languageCode}
                  label={example.sentence}
                />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {content.commonMistakes.length > 0 ? (
        <Section id="lesson-mistakes" heading={label("commonMistakes")}>
          <Notes items={content.commonMistakes} />
        </Section>
      ) : null}

      {content.usageNotes.length > 0 ? (
        <Section id="lesson-notes" heading={label("usageNotes")}>
          <Notes items={content.usageNotes} />
        </Section>
      ) : null}
    </div>
  );
}
