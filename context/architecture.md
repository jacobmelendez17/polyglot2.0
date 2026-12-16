# Architecture Context

## Architecture Style

Polyglot uses a **modular monolith** architecture.

The application is deployed as one Next.js application with one primary PostgreSQL database, but the codebase is divided into strict domain boundaries. UI components, route handlers, and server actions must delegate learning behavior to reusable application/domain services rather than implementing curriculum, SRS, unlock, or progress rules directly.

This provides a simple v1 deployment while keeping core business logic reusable by future clients such as mobile applications or a public API.

### Runtime Topology

```text
Browser
  |
  v
Next.js App Router application on Vercel
  |
  +--> Application / domain services
  |       |
  |       +--> Drizzle ORM --> Neon PostgreSQL
  |       +--> Media provider --> Cloudflare R2
  |       +--> Speech provider --> Web Speech API
  |
  +--> Clerk authentication
  +--> Sentry error monitoring
  +--> PostHog product analytics
```

There is no independently deployed backend service in v1.

A separate backend may be introduced later if multiple clients or scaling requirements justify it. Core business logic must therefore remain independent from React components and transport-specific code.

---

## Stack

| Layer              | Technology                               | Role                                                |
| ------------------ | ---------------------------------------- | --------------------------------------------------- |
| Framework          | Next.js App Router                       | Full-stack web application                          |
| Language           | TypeScript                               | Application language                                |
| Package Manager    | npm                                      | Dependency and script management                    |
| UI                 | React                                    | User interface                                      |
| Styling            | Tailwind CSS                             | Styling system                                      |
| Components         | shadcn/ui                                | Base component library                              |
| Authentication     | Clerk                                    | Identity, sign-in, sign-out, account authentication |
| Database           | Neon PostgreSQL                          | Authoritative persistent application data           |
| ORM                | Drizzle ORM                              | Schema, migrations, and database access             |
| Validation         | Zod                                      | Runtime validation at system boundaries             |
| Hosting            | Vercel                                   | Application deployment                              |
| Media Storage      | Cloudflare R2                            | Persistent audio, images, and learning media        |
| Speech Recognition | Web Speech API behind provider interface | v1 speaking transcription                           |
| Error Monitoring   | Sentry                                   | Application and server error monitoring             |
| Product Analytics  | PostHog                                  | Product usage analytics                             |

---

## Core Dependency Rule

The preferred dependency direction is:

```text
UI / Routes / Server Actions
        |
        v
Application Services
        |
        v
Domain Logic
        |
        v
Repositories / Providers
        |
        v
Database / External Services
```

Higher layers may depend on lower layers.

Lower layers must not depend on UI components, route handlers, or page-specific code.

### Business Logic Location

The following rules must live in centralized domain/application modules:

- SRS stage transitions
- Review scheduling
- Review eligibility
- SRS penalties
- Lesson eligibility
- Lesson priority
- Level unlock calculations
- Practice unlock calculations
- Test unlock calculations
- XP calculation
- Streak calculation
- Access-tier evaluation
- Duplicate detection
- Curriculum validation

These rules must not be reimplemented independently in pages, components, route handlers, or server actions.

---

## Application Entry Points

Polyglot uses a mixture of Server Actions and route handlers.

### Server Actions

Use Server Actions for first-party application mutations closely tied to the web UI when they provide a simpler implementation.

Examples:

- Profile updates
- Settings changes
- Dashboard configuration
- Administrative form submissions

### Route Handlers

Use route handlers when an operation:

- Represents an API-like boundary
- Needs explicit HTTP semantics
- May be called by future mobile/external clients
- Handles uploads or provider callbacks
- Benefits from a stable versioned contract

External-facing APIs should use a versioned namespace such as:

```text
/api/v1/*
```

Server Actions and route handlers must call the same application/domain services. Neither may contain duplicated business rules.

---

# System Boundaries

## `auth`

Owns:

- Clerk integration
- Authentication helpers
- Session-to-user resolution
- Role/permission resolution
- Authorization guards

Does not own:

- Polyglot profile data
- Curriculum progress
- SRS state

## `users`

Owns:

- Polyglot user profile
- User settings, including the per-language curriculum-mode preference (spec 16)
- User timezone
- Active language
- Profile picture metadata
- Bio and country
- Account reset workflows

## `languages`

Owns:

- Supported language records
- Language configuration
- Language capabilities
- Language-specific feature configuration
- Active-language context

Language identifiers must be data-driven. Application logic must not assume `"spanish"` is the only possible language.

## `access`

Owns:

- Access-tier definitions (`free`, `premium`)
- Level-to-tier mapping configuration
- Access-tier evaluation for a given user/level
- Future Stripe subscription/entitlement state

Does not own:

- Curriculum content
- SRS state
- Payment-provider integration details (kept behind a provider boundary when Stripe is introduced)

During the v1 beta, `access` evaluates every authenticated user as fully entitled. At production launch, it begins enforcing the premium gate at Level 4+, except for the `beta-tester` role, which remains fully entitled.

## `curriculum`

Owns:

- Levels
- Vocabulary groups/themes
- Vocabulary
- Grammar
- Intermissions
- Sentences used as official learning/supporting content
- Kanji and radicals for future languages
- Curriculum ordering
- Curriculum validation
- Curriculum publish/archive state
- Curriculum duplicate detection

## `lexicon`

Owns (spec 12):

- External lexical sources and their imports
- Source/version metadata, checksums, and import history
- Dictionary entries, senses, forms, pronunciations, and lexical relations
- Retained raw upstream source records
- Vocabulary-to-dictionary matching and mapping state
- Language-specific lookup derivation (article handling, lookup forms)
- Regional evidence and regional word lists
- Source projections and the composed vocabulary read model

Does **not** own, and may never write:

- Curriculum Level, group, ordering, or publication state
- Official translation (the graded answer), or official examples
- SRS state or learner progress

Dictionary data is supporting evidence. Polyglot remains authoritative for
every teaching decision: nothing imported reaches a learner automatically,
and no dictionary sense is selected without an explicit administrative act.

**Promotion on approval** (user decision, 2026-09-09). When an admin confirms
a mapping, that match's part of speech, definition, and IPA are written into
the vocabulary item itself. The confirmation _is_ the explicit administrative
act the paragraph above requires, and a bulk import routinely leaves exactly
those three fields empty, so leaving them unwritten meant the review queue
produced no curriculum improvement at all.

The boundary still holds, because the write is not `lexicon`'s:

- `lexicon` supplies values and never writes a curriculum table.
- `admin` performs the write (`applyDictionaryFieldsToItem`), audited, and
  follows the ordinary status rule — a published item's promotion lands in
  that item's **draft**, never in its live rows, so it reaches learners only
  through a deliberate publish.
- The Admin dictionary actions compose the two.

Three fields, and no more. The **term** is the item's permanent identity, and
the **primary meaning** is the answer a learner is graded against — promoting
a dictionary gloss into either would change what the item is or silently
break answer checking against already-authored answers. A field the
dictionary has no value for is left alone rather than erased, and the audit
event carries the replaced values, which is the only way back: un-approving
does not restore them.

Promotion re-runs whenever _what is confirmed_ changes — the entry, the
selected sense, the preferred pronunciation — not only on first approval, so
an item never keeps values from a sense the admin has since changed.

`lexicon` applies to vocabulary only. Grammar has no dictionary integration.

## `lessons`

Owns:

- Lesson availability
- Lesson priority queue
- Lesson batch selection, including curriculum-mode selection (spec 16)
- Lesson completion rules
- Lesson comprehension-check rules
- SRS enrollment after successful lesson completion

## `srs`

Owns:

- SRS stages
- Review schedule configuration
- Review availability
- Stage changes
- Incorrect-answer penalties
- Next-review calculation
- Leech classification inputs
- Atomic review-item completion

No other domain may directly mutate core SRS state.

## `progress`

Owns:

- User-to-item progress
- User level progress
- Permanent unlock state
- Skill-specific progression
- SRS statistics presented on item pages
- Unlock dates
- Fluent/completion dates

## `practice`

Owns:

- Speaking
- Listening
- Reading
- Sentence practice
- Verb conjugation
- Free study
- Skill-specific progression rules

Verb conjugation practice references the base verb's existing vocabulary item rather than storing conjugated forms as separate curriculum items. Conjugation-practice progress is tracked separately from the base verb's core SRS state.

Practice may read core curriculum and SRS data but may not mutate core SRS state unless explicitly routed through the `srs` domain.

The Practice hub (`/practice`, 2026-09-23) is a read model over `practice_sessions`, an activity log with one row per completed session. It holds no skill-progression or SRS value, and each practice's own completion flow is what writes to it. Its "today" tally (2026-10-12) counts sessions since midnight in the learner's own timezone (`users.timezone`), on the sandbox-aware `resolveUserNow` clock. A practice whose route is not built is configured with a null `href` in `domains/practice/practice-catalog.ts` and rendered as "Coming soon", never linked.

**Grammar conjugations (spec 28 Units 1 and 3, 2026-12-13).** Content and learner state sit in two domains, because they have different owners and different rules.

- **Content — `domains/curriculum/conjugation/`.** Owns what a conjugation _is_: the per-language configuration (`es-MX`: six subjects — yo, nosotros, tú, ustedes, él, ellos — and one tense, present indicative; a language with none is "unsupported"), the regular-verb generator (it refuses endings with spelling changes it cannot be sure of rather than guess), and the read that says which verbs have _published, complete_ content. Tables: `verb_conjugations` (one row per verb and tense, with a publication status and a regular/irregular classification) and `verb_conjugation_forms` (one row per subject, deleted with its conjugation). The verb is the existing `vocabulary_items` row; a conjugated form is never a curriculum item. Tenses and subjects are `text` codes defined in configuration, not Postgres enums, so adding one is a configuration change.
- **Learner state — `domains/practice/conjugation/`.** Owns the unlock, the verb list, each verb's state and the setup read model. `user_conjugation_progress` (user + conjugation → stage and next review time) is separate from `user_item_progress`, and nothing in this domain writes core SRS state. The setup page writes nothing at all: progress rows will appear only when a later unit's session records an answer.
- **The unlock is computed, never stored.** A learner has Grammar Practice once seven distinct _visible verbs_ have `highest_srs_stage_reached` at Familiar 1 or better. One query (`visible_verbs` in `conjugation-repository.ts`) defines "visible" — a published verb (part of speech exactly `verb`) in a published level this learner has unlocked, NSFW only if their preference allows it, the same rule lessons use — and both the unlock count and the setup list read it, so they cannot disagree. A verb counts whether or not it has conjugation content yet (owner decision, 2026-12-13). Because the rule follows `highest_srs_stage_reached`, a demotion can never re-lock the feature, while a Danger Zone reset can; the owner accepted that for now, and the reset unit decides whether it stays (spec 28 §23, "Reset behavior").
- **A locked learner's request reads nothing else.** The service answers "locked", with the count and the requirement, before it reads verbs, content or conjugation progress.
- **Item states** are locked (below Familiar 1), unavailable (no published, complete content), new, reviewable, scheduled (started, not due yet) and mastered. A conjugation counts as content only when it is published _and_ has every subject form the language requires, so a half-authored one reads as unavailable.
- **Selection is enforced on the server.** In Specific mode the ticked verbs travel in the URL, and the pure view builder (`conjugation-setup-view.ts`) keeps only ids the learner could actually practice, so a hand-edited address cannot select a locked or content-less verb. The disabled checkboxes are a courtesy, not the rule.
- **Hub.** `getPracticeHub` takes the learner's NSFW preference (resolved in `domains/practice/server.ts`, where `databaseCurriculumReader` resolves it) and reads `getConjugationFeatureState`. The Grammar conjugations card shows "Locked" with an "n / 7 verbs" meter until the rule is met, then links to `/practice/conjugation`; its tags are the language's own tense labels, no longer a hard-coded list. A language with no conjugation configuration shows the card as unavailable rather than locked. The route itself shows the locked state to anyone who opens it early.

**Conjugation content administration (spec 28 Unit 2, forms only, 2026-12-13).** Administrators author the content Unit 1 reads. It follows the layering the vocabulary editor already uses (thin route → injectable service → pure rules → repository); only what is particular to conjugations is listed.

- **Where things live.** Pure rules in `domains/curriculum/conjugation/`: `conjugation-content-rules.ts` (what a well-formed form is, completeness, the known-irregular guard, the coverage statuses, and how a form's _origin_ is derived), `known-irregular-verbs.ts` (a by-name safety net of about a hundred es-MX verbs — a refusal list, not a classification), `conjugation-editor-model.ts` (the whole editor payload, built once) and `conjugation-admin-repository.ts` (reads and writes). The service is `domains/admin/conjugation-content-service.ts` (injectable `DbClient`; save, publish, archive, restore, discard-draft, the editor read and the coverage list); request schemas and wire types are `admin-conjugation-contract.ts`, response shapes `admin-conjugation-views.ts`. The routes under `app/api/v1/admin/conjugations/` are thin — `GET` the list; `GET` and `PATCH` one verb; `POST` `publish`, `archive`, `restore` and `discard-draft` — and use the same `handleAdminGet` / `handleAdminMutation` guards as every other admin resource; `/api/v1/admin/me` reports `resources.conjugations`.
- **Two layers, one open draft.** The live content is `verb_conjugations` and `verb_conjugation_forms` (Unit 1's tables; migration `0051` adds `explanation`, `accepted_variations` and a `version`). An unpublished edit to a _published_ conjugation lives in `verb_conjugation_drafts` — one row per conjugation, `data` a whole snapshot of the content, so applying it is a replacement and never a merge — and learners keep reading the live rows until it is published. A _pending_ conjugation (never published, or restored) is edited in place. Learners' read path is unchanged: published, with every subject.
- **One version token.** `verb_conjugations.version` is bumped by every content, draft or status change. Every command carries `expectedVersion` (`null` when it creates the conjugation); a stale value is `ADMIN_EDIT_CONFLICT` (409) and nothing is written. A save that changes nothing writes nothing — no version bump, no audit row.
- **Derived on the server, never taken from the client.** Each form's `origin` (`generated` or `authored`) is `generated` only when the verb is classified regular _and_ the form equals the regular rules' own output, so a client cannot claim a form is generated and an override cannot pass as one. The regular generator is only ever a suggestion the editor offers ("Fill empty forms", which fills rows that have no form and touches nothing typed); the server never fills a form in. A verb on the known-irregular list cannot be classified regular, and the generator refuses it (`known_irregular`).
- **Completeness is a publishing rule, not a saving rule.** A save needs only well-formed text — letters, with single spaces, hyphens or apostrophes between words; a form of at most 60 characters, at most 6 accepted variations per subject, an explanation of at most 1,000. Publishing needs a form for every subject the language requires. One pure function answers both "Ready to publish" in the editor and whether the server refuses (`CURRICULUM_VALIDATION_FAILED`, 422), so a screen cannot say ready about content the server would refuse.
- **Permissions and audit.** Writers and admins save and discard drafts (`canManageCurriculum`); only admins publish, archive and restore (`canPublishCurriculum`). Each command runs in one transaction with its audit row (`CONJUGATION_SAVED`, `CONJUGATION_PUBLISHED`, `CONJUGATION_ARCHIVED`, `CONJUGATION_RESTORED`, `CONJUGATION_DRAFT_DISCARDED`), through `withIdempotency`, after the `FOR UPDATE` lock on the vocabulary item that every other edit of that verb takes. Archiving discards any open draft; restoring returns the conjugation to _pending_, never straight to live; an archived vocabulary item cannot have its conjugation edited at all.
- **Deleting.** Nothing new deletes content. The conjugation tables reference the verb with `RESTRICT`, so permanently deleting a verb that has conjugation content is refused as "referenced" and the Admin is told to archive it. The two scripts that wipe curriculum (`scripts/curriculum-reset.ts`, `scripts/curriculum-delete-archived.ts`) now remove conjugation progress and content before items, or they would fail on those same references.
- **Not here.** Sentence authoring (§16.4: it waits on the §23 decisions for the sentence formats and missing content), bulk import (owner decision: none in this spec), and any tense beyond present indicative. Lesson authoring came with the lessons and quizzes, in the next block.

**Conjugation lessons and quizzes (spec 28 Unit 4, with the lesson authoring Unit 2 had postponed, 2026-12-14/15).** A learner reads a short lesson and then types a quiz before practicing a verb for the first time; an Admin writes the lessons. Two tables (migration `0052`), one learner route group and one Admin resource; everything else follows the layering above.

- **One table, two shapes.** `conjugation_lessons` holds a `shared` lesson — one per language, tense and regular ending group (`ar`, `er`, `ir`), unique on that triple — or an `irregular` one — one per conjugation (`conjugation_id` unique), so irregularity is per tense. A check constraint ties the kind to its target. `content` is what learners read; `draft` is an unpublished edit to a live lesson on the same row (a lesson is one document, so it has no second table); `status` reuses the curriculum publication enum and starts `pending`; `version` moves on every change and is the editor's concurrency token. A lesson is plain text only — when the tense is used, how the endings work (or what makes the verb irregular), up to 8 examples with English translations, up to 8 common mistakes and 8 usage notes, and for an irregular lesson its stem changes, spelling changes, irregular endings and similar patterns. **The chart, the forms and the stem-and-ending breakdown are never authored:** `lesson-presentation.ts` derives them from the teaching verb's own published forms, so a lesson cannot disagree with the forms its quiz asks for.
- **Admin side, the forms editor's twin.** Pure rules in `domains/curriculum/conjugation/` — `lesson-content-rules.ts` (the content shape, limits, `validateLessonContent` for "save" and for "publish", and the lesson key: a path segment is a group code or a verb's id), `lesson-editor-model.ts`, `lesson-admin-repository.ts` (reads and writes), `lesson-content-repository.ts` (what a learner may read: published lessons and published, complete forms) and `lesson-presentation.ts`. The service is `domains/admin/conjugation-lesson-service.ts` with `admin-conjugation-lesson-contract.ts` and `admin-conjugation-lesson-views.ts`; the routes under `app/api/v1/admin/conjugation-lessons/` are `GET` the list, `GET` and `PATCH` one lesson, and `POST` `publish`, `archive`, `restore` and `discard-draft`; `/api/v1/admin/me` reports `resources.conjugationLessons`. A lesson is saved a section at a time (saving needs well-formed text only); publishing needs the tense usage (shared lessons), the explanation and one example, by the one function the editor also uses. Permissions, the `expectedVersion` token (a stale one is a 409), idempotency and the audit row (`CONJUGATION_LESSON_SAVED`, `_PUBLISHED`, `_ARCHIVED`, `_RESTORED`, `_DRAFT_DISCARDED`, written in the command's transaction) are the forms' rules unchanged. An irregular lesson's commands first take the lock on its verb's row, the one every other edit of that verb takes; a shared lesson locks its own row, and creating one is made race-free by the unique key. The Admin verb view now carries `verb.languageId`, which the editor's lesson link needs.
- **Learner side, `domains/practice/conjugation/`.** `conjugation-lesson-plan.ts` (pure: which lesson an item needs — an irregular verb's own, a regular verb's group lesson, none for a regular verb whose infinitive fits no group — and the teaching verb), `conjugation-lesson-service.ts` (open the lesson, start the quiz, answer, complete, replay), `-grading.ts`, `-state.ts`, `-token.ts`, `-view.ts` and `-types.ts`, over `conjugation-repository.ts`. The signing mechanism is `lib/signed-state.ts` (HMAC-SHA256, keyed with `LESSON_STATE_SECRET`); the vocabulary lesson's own token code is untouched. **The teaching verb of a shared lesson is the earliest verb in curriculum order that the learner is eligible for, whose published conjugation is regular, and whose infinitive is in the group** — a fixed rule, so the same learner sees the same example every time, and filters or ticked verbs never change it.
- **The same trust model as spec 07 (ADR-017).** One signed token is one lesson, held in React state and nowhere else. It names the lesson, the verb that illustrates it, the quiz queue and counters and the setup the session began with — never an answer. Every call verifies the token, re-reads what is published and whether the learner is still eligible, and returns a new token. Identity comes from the session (`requireUser`), never from the payload. The quiz asks the verb's six forms one at a time, typed, and the server grades them: right only if the answer **is** the published form or one of its accepted variations (Unicode normalized; case and spacing ignored; accents matter; no typo forgiveness — deliberately not `checkAnswer`, which would call `hablo` and `hablé` the same). A wrong answer goes back into the queue at the same minimum spacing the vocabulary quiz uses, until it is right.
- **Completion is the only write, and it is idempotent.** Finishing the quiz runs one transaction under `withIdempotency` (a UUID the browser makes once per lesson): it re-checks that the lesson is still published and still needed, and inserts a `user_conjugation_lesson_completions` row (primary key learner and lesson; the lesson reference carries the language and is `RESTRICT`, so a lesson someone completed is archived, never deleted). Accuracy is correct attempts over all attempts, rounded. A completion enrolls no verb and touches no progression or SRS value — lesson completion is tracked apart from verb progress (§8.1) — and a lesson never gates an item that is already in progression.
- **"Next lesson" is the session address visited again.** `app/(focus)/practice/conjugation/session/` reads the setup from the address, plans the lessons that setup reaches with the same function the setup page's preview counts from (so "2 lessons" and the session cannot disagree), and teaches the first one not yet completed; a learner who is locked or whose setup reaches no lesson is sent back to the setup page, or shown "No lessons waiting". The page's `key` is the lesson's session id, so the next visit remounts with fresh state. Server actions (`session/actions.ts`) check each payload with Zod (token 1–32,768 characters, answer at most 200, completion key a UUID) and map `LessonError` and `AppError` codes; any other failure reads as a generic one.
- **Replay is the lesson alone.** `/practice/conjugation/lessons/[lessonKey]?tense=` (inside the ordinary app shell) shows a lesson the learner has completed and that is still published, with no quiz, and records nothing. One they have not completed, or that is not published, is "not found". Streaming keeps that response's HTTP status 200 (the page has a `loading.tsx`), so a test asserts the not-found page, not a 404.
- **On the setup page,** each new item now has a lesson standing — needed, done, or none (read "No content yet" while no lesson that could teach it is published, or the verb has no published conjugation) — "Start session" is a link once a lesson can be taken, the preview counts the lessons, and a "Your lessons" region lists completed ones with their replay links. Practice sessions themselves are not built, so a learner who has finished their lessons is told so.
- **Deleting.** `scripts/curriculum-reset.ts` and `scripts/curriculum-delete-archived.ts` now delete lesson completions and a conjugation's own lessons before the conjugation rows. **A shared lesson belongs to the language, not to any item, so both scripts keep it.**
- **Not here.** Chart and sentence exercises, conjugation SRS, any XP, statistics, streak, reset or activity-history integration, a saved setup, a session size, any tense beyond present indicative, authored audio references, analytics events for lessons, and a lesson preview in the editor.

**Grammar Practice exercises, the schedule and practice sentences (spec 28 Units 5–8, 2026-12-15).** What a learner does after a lesson: type a verb's chart, or a verb's six sentences, and have the item move on a fixed schedule until it is mastered. Three tables (migration `0053`), one pure schedule, one exercise service, one Admin resource for the sentences, and four integrations (item page, Settings reset, Vacation Mode, the curriculum scripts).

- **Tables.** `conjugation_sentences` — one practice sentence per verb, tense, subject and kind (`simple` for Stage 2, `complex` for Stage 3): `text` with exactly one `___`, `translation`, `answer`, `accepted_variations`, `available_from_level`, the curriculum publication `status` and a `version`. `user_conjugation_attempts` — one exercise: learner, verb, tense, `kind` (`chart`, `simple`, `complex`), `is_supplemental`, `stage_before`, `status` (`in_progress` or `finished`), the sentences chosen (`prompts`), and once finished `is_clean`, `stage_after`, `next_review_at`; a partial unique index allows **one open exercise per learner, verb and tense**. `user_conjugation_answers` — every typed answer (`attempt_id`, `sequence`, `subject_code`, `try_number`, `answer`, `is_correct`), unique per attempt, subject and try. `practice_sessions.source_session_id` (unique per learner) is what logs a session exactly once. Both new references to a verb are `RESTRICT`, like the progress rows before them.
- **The schedule is one table** (`conjugation-schedule.ts`, pure): Stage 1 is the chart, Stage 2 simple sentences, Stage 3 complex sentences, then Mastered. A **clean** exercise (every subject right on the first try) goes up one stage — Stage 2 in 1 day, Stage 3 in 3 days, Mastered with no further review; **any first-try miss** goes down one (a miss at Stage 1 or 2 is Stage 1 in 4 hours, a miss at Stage 3 is Stage 2 in 8 hours). A new item's first chart comes straight after its lesson and quiz. Mastered is permanent: no maintenance reviews.
- **Exercise state is never stored; it is derived from the answer rows** (`conjugation-attempt.ts`, `deriveAttemptProgress`). The browser sends `{ subjectCode, tryNumber, answer }` and nothing else. A wrong subject comes back until it is typed right; only the **first** try per subject counts towards the result, so a correction never erases a miss. Answers are graded exactly on the server (Unicode normalized, trimmed, spaces collapsed, case ignored, accents matter, no typo forgiveness; an authored accepted variation counts) — the lesson quiz's grading, not the vocabulary `checkAnswer`.
- **One transaction finishes an exercise** (`conjugation-exercise-service.ts`). Submitting answers locks the attempt row (`for update`), records the answers idempotently by try number (a double-submitted answer records once), and — in the same transaction as the answer that completes the last subject — finishes the attempt and upserts the progress row **once** (`resolveExerciseOutcome`). Leaving halfway therefore saves answers and changes nothing; an exercise left more than 24 hours restarts. **Supplemental practice** (a Mastered item practiced again, with the chart, simple sentences, complex sentences or all three) writes an attempt but never a progress row, and Mastered is never moved.
- **What can be practiced is decided once, on the server, from the learner's own data.** `loadVerbSetupInput` (in `conjugation-service.ts`) is the single read the setup page, the item page and the exercise start share, so what the screen offered and what the server begins cannot disagree. Item states are now locked, unavailable, new, reviewable, scheduled, **waiting** and mastered. An item **waits** — shown "Content not available yet", never "Locked" — when its next stage has no complete set of published sentences the learner may be given (one per subject, `available_from_level` at or below the highest level they have unlocked); it keeps its stage and is never skipped or mastered by default. There are no early reviews: an item whose date has not come cannot be started in any mode.
- **A session** is stateless per visit: the session page begins with the lesson still ahead, else with the exercises, else says nothing is ready. `selectSessionItems` (`conjugation-exercise-plan.ts`) takes due items first (oldest first), then new items in curriculum order, up to the chosen size (5, 10 or 20 items, default 10; the size and the Mastered-practice choice travel in the address like the other filters). The chosen sentences are random among those that fit, never the one shown last time (`conjugation-sentence-selection.ts`). When a session reaches its summary the browser logs it once (`recordConjugationSession`); the server counts only exercises that are really finished and the learner's own.
- **Practice sentences are authored in the Admin app, without a draft layer.** Pure rules and reads in `domains/curriculum/conjugation/sentence-*` (content rules, the editor model, the repositories); the service is `domains/admin/conjugation-sentence-service.ts` with `admin-conjugation-sentence-contract.ts`, and the page at `/admin/conjugations/[learningItemId]/sentences` is its own client through Server Actions (no REST resource). A sentence is edited in place, so the "a writer's work waits for review" rule is kept by authority instead of by a second copy: a Writer can write a sentence (it starts `pending`) and edit or delete pending ones; **changing a published sentence, publishing, archiving, restoring and deleting an archived one need `canPublishCurriculum`**. Publishing needs exactly one blank, a translation and an answer, by the one function the editor also uses. Commands carry `expectedVersion`, run under `withIdempotency`, take the verb's edit lock, and write `CONJUGATION_SENTENCE_SAVED`, `_PUBLISHED`, `_ARCHIVED`, `_RESTORED` and `_DELETED` in the command's transaction.
- **Item page.** A verb's item page shows a Grammar Practice block once Grammar Practice is unlocked: stage, next review and the statistics counted from finished exercises (`conjugation-item-progress.ts`), apart from vocabulary progress.
- **Settings.** **Reset Grammar Practice** (current language) clears completed lessons, stages, schedules, unfinished and finished exercises with their answers, and therefore the statistics and mastery; it keeps the Practice session history and does not touch vocabulary SRS (`domains/danger-zone/grammar-practice-reset-*`, rate limit `danger-zone-reset`). **Reset Entire Account** clears all of it in every language, and the Practice session history too. Reset to level, Reset Vocabulary and Reset Grammar leave Grammar Practice alone.
- **Vacation Mode.** Ending a vacation shifts every conjugation review date by the vacation's length, in the same transaction as the vocabulary and ghost shifts (`applyConjugationVacationSchedulingAdjustment`; `updated_at` is the wait anchor and is preserved, so repeated vacations stay correct). Due items remain practicable during a vacation: only the date shift was decided.
- **Deleting.** `scripts/curriculum-reset.ts` and `scripts/curriculum-delete-archived.ts` now also delete a verb's exercises (their answers cascade) and sentences before the verb. The domain's permanent delete still relies on the `RESTRICT` references and answers "referenced".
- **Not here.** XP for Grammar Practice (the two §24 boxes for XP and the irregular bonus stay open), anything on the Dashboard, streak or achievement credit, demo mode, tense prerequisites, any tense beyond present indicative, multi-blank sentences and full-translation prompts, bulk sentence import, and analytics events.

## `tests`

Owns:

- Test definitions
- Module tests
- Theme tests
- CEFR-oriented tests
- Test availability
- Test unlocks
- Test scores
- Retakes
- Test history

Tests do not directly modify core SRS stages.

## `journal`

Owns:

- Journal entries
- Journal history
- Future AI correction integration

Journal content must not be emitted into analytics or error logs.

## `decks`

Owns:

- Admin-authored Polyglot decks (level-gated and theme decks)
- User-created personal decks (spec 14 — implemented 2026-09-08)
- Deck membership, ordering, and the non-empty invariant
- Deck availability rules (which decks and which items a learner sees)
- Deck practice sessions
- Imported decks (deferred beyond v1)
- Deck-only learning items (deferred beyond v1 — no deck references anything but canonical curriculum today)
- Future deck sharing

Every deck, official or personal, references canonical official curriculum items rather than duplicating them. Deck study is entirely separate from official curriculum progress: no deck operation may read a client-supplied SRS value or write SRS stage, next-review time, review statistics, level unlocks, or curriculum progress.

## `dashboard`

Owns:

- Dashboard widget definitions
- User widget configuration
- Dashboard aggregation/read models
- Review forecast presentation data
- Progress summary data

The dashboard does not calculate authoritative SRS or unlock state itself.

## `gamification`

Owns:

- XP
- Rank
- Streaks
- Achievements
- Badges

Future leaderboards and tournaments may depend on this domain but are not part of v1.

## `admin`

Owns:

- Curriculum management workflows
- Curriculum preview/validation
- Administrative audit events
- Sandbox tools
- Admin-only support interfaces
- The Admin HTTP adapter's wire contract and response builders
  (`domains/admin/admin-api-contract.ts`, `admin-api-views.ts`) — spec 26

### React Admin Console (spec 26)

The Admin interface is being migrated, one unit at a time, onto **React Admin**
(Material UI). It is a **presentation layer over the existing services**, never
a second backend or a generic CRUD API; every business, security, and
data-integrity rule stays in `domains/*`.

- **Transport:** a small, explicit adapter under `/api/v1/admin/*`. Handlers are
  thin and run one pipeline (`app/api/v1/admin/_lib/admin-route.ts`):
  authenticate (`requireUser`) -> authorize (an `authorization.ts` predicate on
  the **database** role) -> execute -> `{ data }` / `{ error: { code, message } }`.
  `proxy.ts` only protects `/admin(.*)` _pages_, so each handler proves identity
  and role itself, on every request. Responses are `private, no-store`.
  Unexpected errors re-throw to `withRouteTrace` (logged at ERROR, generic 500).
- **DTOs are defined once** (Zod, `domains/admin/admin-api-contract.ts`), built
  by pure functions the handlers call, and re-validated by the browser's
  `dataProvider` — a response that does not match the contract is an error.
- **Whitelisted operations only.** The typed `dataProvider`
  (`components/admin/react-admin/`) maps each resource/action to one named
  endpoint and rejects everything else with a typed `UNSUPPORTED_OPERATION`.
  React Admin's generic `update`/`delete`/`updateMany`/`deleteMany` are never
  mapped onto a table.
- **Permissions are mirrored, not decided, in the browser.**
  `GET /api/v1/admin/me` returns the server's effective permissions
  (`canAccessAdminArea`, `canManageCurriculum`, `canPublishCurriculum`,
  `canUseDeveloperTools`, plus a per-resource action list). The `authProvider`
  only coordinates presentation; Clerk still owns credentials and sessions.
- **`authProvider.checkError` must never reject.** React Admin's
  `useDataProvider` treats a rejected `checkError` as "the user is being logged
  out" and replaces the failed call with an **empty successful response**
  (`{ data: {} }` / `[]`) — an authorization failure rendered as "no data".
  The provider performs its side effect (redirect to Clerk on 401) and
  resolves, so the real 401/403 reaches the query and the screen renders an
  access-denied state.
- **Integration shape.** Next's App Router keeps every URL and the server-side
  `app/(admin)/admin/layout.tsx` role guard. Each migrated screen mounts React
  Admin's _context_ (`AdminContext`, not `<Admin>`) behind a `next/dynamic`
  `ssr: false` client boundary, so the library is a lazy chunk only that route
  downloads and Emotion needs no server style registry. React Admin's required
  router is a contained `MemoryRouter` that is never wired to the address bar —
  a default `HashRouter` (`/admin#/...`) must not mount.
- React Query and React Admin caches are convenience state, never authorization
  state: permissions are re-fetched on mount and on focus
  (`useAdminPermissions`), and a 401/403 replaces whatever privileged data is
  still cached.
- **React Admin's router must be the `react-router-dom` one.** The contained
  `MemoryRouter` is imported from `react-router-dom`, the package React Admin's
  router provider itself uses. Imported from `react-router`, it can be a
  _different module instance_ (it is under Vitest), React Admin then fails to
  see it, mounts its own `HashRouter` inside, and its navigation silently writes
  `#/?...` to the real address bar. A test that navigates through React Admin's
  _own_ hooks (not a router API the test imports) guards this.
- **Cursor-paginated lists** (spec 26 Unit 2; the pattern Units 3, 8 and 9
  reuse). The list's state lives only in the page's real URL, and React Admin's
  list primitives (`useGetList`, `DataTable`, `FilterForm`, selection, `ListContext`)
  are driven by a thin custom controller (`useCurriculumList`) rather than by
  `ListBase`: `ListBase` keeps `page`/`filter`/`sort` in React Admin's router,
  never the Next URL, and a page _number_ cannot stand in for a deep-linkable
  keyset cursor (`list-base-spike.test.tsx` pins this). The `dataProvider`
  maps the endpoint's page onto React Admin's _partial pagination_
  (`pageInfo`, no `total`) and passes the server's own `nextCursor` /
  `previousCursor` through `meta`; it **refuses** any sort, page jump, or filter
  the endpoint does not implement. The service derives `previousCursor` from the
  cursor alone (a reverse keyset query), so "Previous" works after a refresh or
  from a pasted link, with no client-held history.
- **The controller is generic.** Unit 3 (the review queue) is its second
  consumer, so `useCurriculumList` became a thin wrapper over `useCursorList`
  (`components/admin/react-admin/use-cursor-list.ts`): a screen supplies only its
  resource, page size, and a URL codec (`parse` / `serialize` / `applyChange`) and
  whether a change _refines_ the current view (replace) or opens a new one (push);
  the cursor-request builder is shared the same way (`cursor-list-query.ts`).
  The review queue's cursor names the _value_ a page starts after
  (`levelNumber`, `itemLabel`, `id`; `domains/curriculum/review-queue-pagination.ts`),
  never a position, so a queue that shrinks as it is worked does not move a
  bookmarked page. Known limit: each page request still reads the whole queue
  before slicing it (unpublished work stays small); move the ordering into SQL
  as `getAdminCurriculumItems` does if an import ever makes it large.
- **Commands (state-changing requests; spec 26 Unit 3, the pattern every later
  mutation unit reuses).** A mutation is a _named, typed command_ (for example
  `POST /api/v1/admin/review/publish`, `publishReviewItem` on the
  `dataProvider`) that calls the existing domain service — never React Admin's
  generic `update`. `handleAdminMutation` (`admin-route.ts`) runs one fixed
  order, cheapest and least informative first, so a hostile request learns
  nothing: **same origin** (`Sec-Fetch-Site` / `Origin`; a request with neither
  is refused — _fail closed_, which is how a cross-site `<form>` post is stopped
  and how the rule in "Supply Chain and Platform Security" about CSRF on
  cookie-authenticated Route Handlers is met) -> **JSON content type only** (415)
  -> **no query string** (credentials and commands never ride in URLs) ->
  **authenticate** -> **authorize from the database role** (so a writer who can
  read the queue is still refused the command, even with the button forced into
  the page) -> **size-capped streaming body read** (4 KiB, 413; the stream is
  cancelled on overflow, not buffered) -> **strict Zod body** (unknown fields,
  including any attempt to name an actor, are a 422; the actor is always the
  signed-in user) -> the domain service. Errors map to 401/403/404/409/413/415/
  422/429 (with a real `Retry-After`) and everything unexpected re-throws to
  `withRouteTrace`.
- **A command's idempotency key lives exactly as long as the intent.** The
  confirmation dialog generates one UUID when it opens and reuses it for every
  attempt while it stays open, so "Try again" after a lost response replays the
  stored result instead of publishing twice; closing and reopening is a new
  intent with a new key. The same key with a different payload is a 409, not a
  silent second action. A stale `expectedVersion` (409) offers **Reload** and no
  retry: resending would apply an out-of-date view over whatever changed. A
  command's success marks every query prefix it made stale (`review`,
  `curriculum`, `overview`); the screens are not told what changed, only that it did.
- **A form's request can change between attempts, so its key follows the
  _request_** (spec 26 Unit 4; `useIntentKey`). The server forgets a key whose
  transaction rolled back and remembers one whose transaction committed, so:
  retrying an _identical_ failed request reuses its key (if it did get through,
  the stored result answers it); a _changed_ request gets a new key (the old one
  would be refused as "same key, different data"); and a request that
  _succeeded_ spends its key (reusing it would be answered from the stored
  result without doing anything).
- **Commands on one named resource are `PATCH /api/v1/admin/<resource>/[id]`**
  (Unit 4's `levels/[levelId]`). The `[id]` is read and validated _after_
  authentication and authorization, like the body, so someone who may not change
  the resource learns nothing about what a valid id looks like, and nothing in
  the body can name another resource (strict schema). A partial update's
  contract says what the two ways of not giving a value mean: a field
  **omitted** is left alone, a nullable field sent as **`null`** is cleared. A
  form therefore sends **only the fields a person changed**: where a resource has
  no version to check (a level has none, and Unit 4 changes no schema), saving
  is last-write-wins, and sending just the changed fields is what keeps an edit
  to one field from overwriting another that someone else changed meanwhile.
- **A level's `published` status gates what learners can reach** — the level
  page, lessons, official decks, and an item's own page all require it — so
  setting it, or taking it away, is confirmed first (a plain Save never
  publishes implicitly), and `updateLevel` rate-limits it as a publication.
  Level counts are information only: a level holds any number of any kind of
  item and an empty one can be published. The list reads every level's counts in
  one grouped query (`getLevelContentCountsByLanguage`), which counts exactly
  what the per-level function counts.
- **Bounded reference lists.** A list whose size the domain bounds by nature (a
  language's levels) is one bounded response — no cursor — capped at a named
  maximum, with a `truncated` flag if it ever exceeds it, rather than a quiet
  cut-off. It still uses the shared list controller for the URL-owned language,
  the standard `ListContext`, and error handling; language-only lists share
  `language-list-params.ts` and `LanguageFilter`.
- **A group's `position` is its lesson number, and only the reorder tool writes
  it** (spec 26 Unit 5). `GET /api/v1/admin/groups` takes a language **and a
  level** (the level must belong to the language — a 422 otherwise), returns that
  level's groups by position, and offers no sort, page or cross-level list: a
  list across levels would show several "lesson 1"s. No part of the HTTP contract
  takes a position — `POST` appends (the service computes `max + 1`) and
  `PATCH` can change only a name or a status — so a form cannot collide with, or
  silently renumber, its siblings. Ordering stays the specialist
  `GroupReorderList` and its Admin-only Server Action, which renumbers one
  level's groups and no other (its two-phase placeholders are scoped by level, and
  an id from another level is ignored). The list's own `?mode=reorder` is honoured
  only for someone who may reorder; the action re-checks from the database role.
  Known limit, unchanged: two Admins appending to the same level at the same
  instant can both compute the same position, and the second hits the
  `(level_id, position)` unique constraint and gets a generic failure.
- **The mechanics of an Admin form live in three shared pieces** (Units 4-5, in
  `components/admin/react-admin/`): `useEditCommand` (send only what changed,
  confirm an impactful change first, key retries by intent, move the baseline
  forward, mark the lists stale and ask the page to re-render), `useCreateCommand`
  (the same for adding), and `AdminFormDialog` (the dialog around an add form:
  failure shown in it with what was typed kept, Close only on a denial, no
  dismissal mid-request). A new form states its fields, how it reads and diffs
  them, and what needs confirming — not its own state machine. Levels and groups
  are the two consumers.
- **Roles are assigned in one place, to one person at a time, in one
  transaction** (spec 26 Unit 6). `PATCH /api/v1/admin/users/[userId]/role`
  (`{ role, expectedUpdatedAt, reason?, idempotencyKey }`) calls `changeUserRole`
  in `domains/admin/user-role-service.ts`; `GET /api/v1/admin/users?search=&cursor=`
  reads the accounts. Both are **Admin only** (`canManageUsers`) from the
  database role on every request, and nothing else in the console can change a
  role. Nothing here touches Clerk — the database role is the authority, and it
  takes effect on the person's very next server request because every check
  reads it fresh (there is no session claim or cache to wait out).
  - **One lock serializes every role change.** The service's first act, inside
    the transaction, is `pg_advisory_xact_lock` on a fixed key. Under it, in this
    order: the person asking is **still** an Admin (a demoted Admin must not
    finish a change they began as one); the target exists and is a **real
    account**; it is not the person asking; its version still matches; the role
    actually changes; and an Admin is not demoted if they are the last real one.
    The last-Admin rule is a statement about the _set_ of Admins, so a row lock
    on the target cannot enforce it — two Admins demoting each other would both
    see "another Admin exists". The lock makes the count true when the update
    runs; it is proven with two real connections, not mocks.
  - **A real account** is a row with a Clerk identity that is not a sandbox
    persona. The list, the target check and the last-Admin count all use that one
    definition, so a persona can neither be given a role nor keep the last real
    Admin company.
  - **The role change and its `USER_ROLE_CHANGED` audit event commit together**
    (the idempotency key row too): a role never changes without a trace, and a
    trace never describes a change that did not happen. Action names are code,
    not a database enum, so a new one needs no migration.
  - **The list is a sanitized read model**: id, display name, username, role and
    two timestamps — never a Clerk id, an email, a timezone or anything about
    learning progress. It is built field by field and then stripped again by the
    response schema. Newest account first, keyset-paginated; a search matches
    part of a name or username, or an **exact** account id (what an audit entry
    names), never part of an id. There is no parameter to ask for personas.
  - **A version token must be an exact instant.** The token for a role change is
    the account's `updated_at`, and the list's keyset cursor runs over
    `(created_at, id)`. Postgres keeps microseconds and a JavaScript `Date` keeps
    milliseconds, so both travel as microsecond ISO text and are compared in SQL
    as instants — a value rounded through a `Date` can never equal the row it came
    from, and a rounded cursor can skip rows.
  - **Two limits of their own, both failing closed**: reading the list
    (`admin-user-search`, 30 / 60s) and changing a role (`admin-role-change`,
    10 / 60s).
- **Bulk curriculum commands are three named commands, bounded, in one
  language, all-or-nothing** (spec 26 Unit 7).
  `POST /api/v1/admin/curriculum/bulk-publish`, `bulk-archive` and `bulk-move`
  (`bulkPublishCurriculum` / `bulkArchiveCurriculum` / `bulkMoveCurriculum` on the
  `dataProvider`) call the existing `bulkPublishPendingItems` / `bulkArchiveItems`
  / `bulkMoveItems` services and nothing else; the legacy Server Actions and the
  shadcn selection bar they served are gone. The body is
  `{ languageId, itemIds, idempotencyKey }` (a move adds `levelId` and/or
  `groupId`), strict — no actor, no role, no status. All three are **Admin only**
  (`canPublishCurriculum`) from the database role: a writer, who may read and
  edit the list, may not publish, archive or move in bulk, and is shown no
  selection at all. There is **no bulk delete**.
  - **Bounded and distinct.** One to `CURRICULUM_BULK_ITEM_LIMIT` (100 — the list's
    largest page, so a selection made from one page cannot exceed it) ids, each
    named once (compared case-insensitively, as the database does). The limit is
    one constant shared by the contract, the service schemas and the UI. These
    are the only commands with their own body cap (8 KiB,
    `MAX_BULK_COMMAND_BODY_BYTES`, through `maxBodyBytes`): a hundred ids are
    about 4 KiB compact, and a move naming both a level and a group is past the
    ordinary cap.
  - **One language.** The command names the language it acts in; the service
    refuses the whole batch if any item, or the level or group it is moved to,
    belongs to another (a 422 in the Admin's own words). Items are checked
    against the language _after_ they are locked, so the answer stays true.
  - **Locked in one order, checked before written.** All the named rows are
    locked in a single `SELECT … ORDER BY id FOR UPDATE`, so two overlapping
    batches take turns instead of deadlocking (proven with real transactions on
    separate connections), and every precondition is checked before the first
    write, inside the transaction `withIdempotency` already opens: a refusal
    anywhere leaves nothing changed.
  - **Publish needs every item Pending** and refuses the whole batch with a 409
    if any is not (somebody published, archived or edited it meanwhile) — it never
    publishes "the ones that still can". **Archive and move treat a no-op as not a
    change**: an item already archived, or already in the level or group it is
    sent to, is left exactly as it was (no write, no audit event) and is reported
    back (`alreadyArchivedItemIds`, `unchangedItemIds`). An item already in the
    target level is _not_ re-appended to the end of it.
  - **A move keeps one order.** A moved item joins the end of its new level and
    type, in the order the caller named the items, and `position` and
    `lesson_priority` are set together (lessons are taught by the second; the
    board shows the first). A grammar item moved to another level without a group
    becomes ungrouped — a group belongs to one level; vocabulary keeps its group
    until moved to another.
  - **Ordering is the specialist tools'.** `reorderItems` is a _complete-set_
    operation: under a lock on the level and type's items, it refuses a list that
    leaves out, adds, or repeats any of them (409), and a level and type with more
    than `CURRICULUM_REORDER_LIMIT` (100) items (422, in its own words) — so a
    stale or partial view can never leave positions colliding or out of step. The
    Curriculum page's reorder mode therefore shows **every** item of the level and
    type (the browse filters do not apply) or, past the limit, says so instead of
    offering a list that could never be saved; the Level page loads each type
    separately for the same reason.
  - **Known limits, unchanged.** The single-item `moveItem` and `reorderItems`
    Server Actions stay open to a writer (they were never publication). The model
    does not require a vocabulary item's level to equal its group's level (a bulk
    move to a group says when they differ and does not forbid it).
- **The curriculum-import history is a read model plus three explicit commands;
  the import pipeline is untouched** (spec 26 Unit 8).
  `GET /api/v1/admin/imports?language=&archived=&cursor=&limit=` reads one
  language's history — the normal one, or with `archived=true` the archived one —
  through the existing `listActiveCurriculumImports` /
  `listArchivedCurriculumImportsForHistory`, newest import first. It is **Admin
  only** (`canPublishCurriculum`), like every import page and command: it was
  open to a writer until the owner's decision of 2026-10-14 made imports an
  Admin's end to end — a writer has no menu link, no page and no endpoint for
  them.
  A row is a sanitized view — file name, status, counts, attempt count, two
  dates — with no storage bucket or key, checksum, uploader or error text; those
  belong to the import's own page. `POST /api/v1/admin/imports/[importId]/archive`,
  `/restore` and `/delete` are **Admin only** (`canPublishCurriculum`) and call
  the existing services unchanged: the import is the path, the actor is the
  session, the body is `{}` (delete: `{ confirmation: "DELETE" }`, exactly, and
  re-checked at the endpoint). A repeat is a no-op, not an error. Only an
  archived import can be deleted; that removes the record and its stored rows
  (never the curriculum the import made), leaves an audit tombstone, and then,
  best effort, deletes the source file.
  - **Everything that works on one import stays a Server Action**
    (`async-import-actions.ts`: watch it, review and correct its rows, confirm,
    retry, publish what it drafted). Each re-checks `canPublishCurriculum` on every
    call — there is no HTTP route for them, so that check is the only control —
    and **confirming and publishing are separate commands**: an import commits what
    it creates as Pending and what it changes in a published item as a draft, and
    nothing goes live until an Admin presses "Publish All Eligible Imported
    Changes".
  - **The history is paged by exact cursors, in both directions.** The order is
    `(created_at, id)` descending — creation never changes, so archiving or
    retrying cannot move a row between pages. The cursor carries the instant as
    microsecond text (a `Date` would round it and skip the rows that share its
    millisecond — several imports made by one statement share one instant) and is
    compared as a row value in SQL; `previousCursor` is worked out from the cursor
    alone, so Previous works after a refresh or from a pasted link. A malformed
    cursor is a 422 in plain words.
  - **Commands are serialized per import, in a transaction.** Each begins by
    locking the import's row so two requests take turns, but a row lock lasts only
    as long as the caller's transaction: `admin-mutation-service.ts` therefore runs
    archive, restore and delete inside `db.transaction` (run on the pool, the lock
    was released at once and two simultaneous requests wrote the audit event
    twice). The source file's deletion happens after the commit and cannot fail the
    command. **Known limit, found-not-fixed:** confirm, retry, resolve, revise and
    publish still run on the pool, and confirm and retry enqueue after the state
    change, so two simultaneous confirms (two tabs, two Admins) could both enqueue.
  - **A history that is still moving reads itself again.** While any listed
    import is in a status the pipeline is working on (uploading, queued,
    previewing, importing) the list is read every 5 s, and it stops as soon as none
    is; the import's own page polls every 3 s on the same rule (it stops at needs
    review, ready, completed or failed).
- **The dictionary mapping queue is a read model with one batch command; the
  lexicon, the matcher and the mapping panel are untouched** (spec 26 Unit 9).
  `GET /api/v1/admin/dictionary?language=&level=&group=&status=&pos=&region=&regional=&offset=&limit=`
  reads the existing `getMappingQueue` and `getMappingStatusCounts` through a
  strict query. It is open to **Admin and writer** (`canManageCurriculum`), as
  the queue always was. A `level` or `group` of another language, or a `region`
  the language's dictionary does not cover, is a 422 and never silently ignored;
  an unknown language is a 404. A row says where one word's mapping stands
  (status, confidence, review reason, lock, the candidate's lemma and part of
  speech, regional evidence) and whether it is `confirmable` — it has a
  candidate and is not confirmed already — decided on the server; it carries no
  entry id, source text or raw import data.
  - **This list pages by offset because the repository counts.** Unlike the
    keyset lists it reports a real `total` and shows "1–25 of 130" with Previous
    and Next (whole pages of 25, at most 100); `useOffsetList` keeps every filter
    and the offset in the page's real URL, rounds an offset to the page that
    holds it, starts again at the first page whenever a filter changes, and
    clears the selection whenever the URL does.
  - **The one command is the existing batch confirmation**
    (`bulkConfirmVocabularyMappingsAction`, unchanged, re-checking
    `canManageCurriculum` itself). It is all-or-nothing in one transaction: a
    word that lost its candidate behind the page refuses the whole batch and
    nothing is confirmed. It writes one audit event per word, locks each match
    against automatic replacement, and applies its approved fields to the item as
    a **draft** — it never publishes. Which entry, sense or pronunciation is
    right is decided on the word's own page; there is no bulk "choose for me".
- **The official-decks list is a read model for whoever may author; managing
  decks stays an Admin's** (spec 26 Unit 10, widened by the owner's decision of
  2026-10-14). `GET /api/v1/admin/decks?language=` reads the existing
  `listPolyglotDecks`, which lists decks of kind `polyglot` and nothing else.
  The page and the endpoint are `canManageCurriculum`, from the database role on
  every request: a writer may _see_ the decks — the list, and each deck's page
  as a read-only view with the same details and items and none of the controls.
  Creating, editing and deleting a deck are `canPublishCurriculum`, re-checked by
  every Server Action; a writer's `decks` resource is `["list"]`, an Admin's
  adds `create`, `edit` and `delete`, and anyone else's is _absent_ from the
  effective permissions, not an empty list. There is no `kind` or `owner`
  parameter (the query is strict, so asking is a 422) and the response carries
  no owner: a learner's personal deck has no administrative surface at all. One
  bounded response (`DECK_LIST_MAX`) that says so when it cut anything off. Adding
  a deck, and a deck's membership, order and deletion, stay the specialist dialog
  and editor and their Server Actions.
- **The shell's navigation is the effective permissions, rendered** (spec 26 Unit
  11). `app/(admin)/admin/layout.tsx` hands `buildAdminPermissions(user)` — the
  same object `GET /api/v1/admin/me` serves every React Admin screen — to the
  sidebar and the phone menu, and a link is offered when its resource is in
  `resources` (or, for the Sandbox — the one link that is a tool and not a
  resource — when `canUseDeveloperTools`). A writer is therefore offered Decks to
  read, and never Imports, Logs, the Sandbox or Users, and a resource added to
  the permissions without a link (or the reverse) has to be decided on purpose —
  a unit test pins both lists against each other. Hiding a link is still not authorization: every page
  and endpoint re-checks. **Every `/admin` route is either a React Admin screen
  over a typed `/api/v1/admin` endpoint or a retained specialist page**; the
  cutover matrix in `progress-tracker.md` lists each one and why.
- **The audit log is a read model on React Admin** (the owner's decision of
  2026-10-14; spec 26 had kept the Logs page as it was; on 2026-10-15 spec 27
  decided it stays — see below). `GET /api/v1/admin/logs?actor=&action=&resourceType=&resourceId=&from=&to=&cursor=&limit=`
  reads the existing `getAuditEvents` through a strict query, newest event first.
  It is open to **Admin and developer** (`canUseDeveloperTools`) and never to a
  writer, and it is read-only — nothing about an audit event can change, so
  there is no write endpoint at all. A row names its actor (display name, else
  username, else a short id) and carries the recorded before and after JSON as
  the mutation wrote it; it never carries a sign-in id or an email (the page it
  replaces fell back to the sign-in id). `from` and `to` are whole UTC days, both
  inclusive. The System tab was the honest placeholder until Spec 27 Unit 27.10
  (2026-10-18), which replaced it with how this server sends telemetry and links
  to the owner's own dashboards ("Admin System tab and links out", under
  Telemetry Configuration).
  **Spec 27 (2026-10-15, §2.3) does not make PostHog a replacement for this
  screen.** It keeps the **Audit tab, this endpoint, its exact paging, its
  authorization and the audit data**, and replaced only the System tab's
  placeholder with operational links and status explanations (Unit 27.10).
  PostHog holds consented learner events; the admin audit trail stays in Neon
  (§1.3 excludes migrating audits). The owner's standing position (2026-10-17) is
  that the Logs page **may be deleted once PostHog replaces it** — and since
  nothing in Spec 27 does, it stays until the owner says something has. Do not
  remove the endpoint or the screen as part of any Spec 27 unit.
  - **The log's paging is exact, in both directions.** The cursor carries the
    event's instant as microsecond text and is compared as a row value in SQL.
    The cursor it replaced went through a JavaScript `Date`, which keeps
    milliseconds, so a page that ended among events recorded in one transaction —
    a bulk publish, an import's commit, all stamped with that transaction's one
    `now()` — silently dropped the rest of the group from the log.
    `previousCursor` is worked out from the cursor alone, so Previous works from a
    refresh or a pasted link. A cursor that is not one of ours is a 422 in plain
    words.

## `media`

Owns:

- R2 object metadata
- Permanent pronunciation audio
- Images
- Future generated media
- Media-provider abstraction

## `analytics`

Owns:

- PostHog integration
- Event naming
- Allowed analytics properties
- Product usage events
- Analytics privacy rules

Product analytics is reached only through `providers/analytics`
(`getAnalyticsProvider()`); no domain imports a vendor SDK. Spec 27 Unit 27.1
built the boundary — the provider contract, the no-op adapter and the
configuration gates described under "Telemetry Configuration" below. Unit 27.2
added the server-authoritative consent gate, and Unit 27.3 the typed event
catalog (seven of the twelve approved events can be produced today), the
emitter and the PostHog adapter; each has its own subsection below.

---

# Suggested Code Organization

```text
src/
  app/                    # Next.js routes, layouts, route handlers
  components/
    ui/                   # shadcn/ui generated/base components
    shared/               # reusable application UI
  domains/
    auth/
    users/
    languages/
    access/
    curriculum/
    lessons/
    lexicon/
    srs/
    progress/
    practice/
    tests/
    journal/
    decks/
    dashboard/
    gamification/
    admin/
    media/
    analytics/
  db/
    schema/
    migrations/
    client.ts
  lib/
    validation/
    errors/
    time/
    logging/
  providers/
    speech/
    storage/
    analytics/
    monitoring/
```

Each domain should expose a small public surface rather than allowing arbitrary cross-domain imports from internal files.

---

# Authentication and User Model

## Authentication

Clerk is responsible for:

- Sign-up
- Sign-in
- Sign-out
- Account identity
- Authentication sessions
- Account credentials

Credentials must not be duplicated in the Polyglot database.

## Internal User Record

Every authenticated Clerk user receives a corresponding Polyglot user record.

The Clerk user ID is stored as the external identity reference.

Application-specific data lives in Neon.

Examples:

- Profile
- Bio
- Country
- Timezone
- Active language
- XP
- Rank
- Preferences
- Dashboard configuration

## Roles

Initial roles:

- `user` — normal learner; access governed by the standard access-tier rules
- `admin` — manages official curriculum and administrative workflows
- `beta-tester` — retains unrestricted full curriculum access regardless of access-tier gating, including after production billing launches; used to grant early-access users permanent free access
- `developer` — free access to the isolated admin/developer sandbox to test any curriculum level, SRS state, or unlock behavior without affecting real learner data

The Polyglot database is authoritative for roles and permissions.

Clerk metadata may mirror role information for convenient UI or route gating, but sensitive server operations must verify the authoritative database role.

An admin may also use Polyglot as a normal learner.

**Roles are assigned in the Admin console** (spec 26 Unit 6): an Admin changes
another real account's single role from the Users screen, and that is the only
in-app way to do it. The change writes the database role and nothing else —
never Clerk metadata — so it applies on the person's next server request. See
"React Admin Console" for the rules (one person at a time, never your own role,
never the last Admin, every change audited).

Developer-only tools may be restricted separately from normal administrative content-management features.

## Ownership

Users may mutate only authorized resources that belong to them.

Examples:

- Their profile
- Their settings
- Their notes
- Their synonyms
- Their decks
- Explicit reset operations exposed by the product

Users may **not arbitrarily edit their own SRS stage, review times, XP, unlocks, or learning progress**.

Progress changes occur only through approved domain workflows such as lessons, reviews, practices, tests, or explicit reset operations.

User-added notes and synonyms are private by default.

## Onboarding

Onboarding completion is stored on the internal Polyglot user as
`users.onboarding_completed_at` (spec 15) — a nullable timestamp, where
`NULL` means "has not completed onboarding".

Whether onboarding is required is decided **server-side**, from that column,
by the `(app)` and `(focus)` route-group layouts. `localStorage`, a cookie,
and a client-only redirect are all explicitly insufficient. `/admin` is not
gated, so an administrator can always reach the Sandbox — including to replay
onboarding — regardless of their own onboarding state.

Two accounts never require onboarding:

- **Sandbox personas.** A persona is a testing fixture, not a learner;
  routing one into onboarding would trap "Open Sandbox" on a welcome tour.
- **Anyone with a completion timestamp.** Completion is a presence check, never
  a comparison against a date window or an onboarding version. It is shown once.

The completion write is guarded on the column still being `NULL`, which makes
it exactly-once by construction rather than by convention: a repeated
submission writes nothing and cannot move the recorded time. That is why it
carries no idempotency key.

Sandbox onboarding replay renders the same production components in a preview
mode that persists nothing, and the server refuses the completion write for a
sandbox persona regardless of what the client requests.

---

# Multi-Language Model

Polyglot is Spanish-first but not Spanish-hardcoded.

## Language Ownership

Every official curriculum object must be scoped to a language.

Examples:

```text
language
  -> levels
  -> groups/themes
  -> learning items
  -> grammar
  -> sentences
  -> tests
  -> practice content
```

User progress must also be scoped to a language.

Progress in Language A must never alter progress in Language B.

## Active Language

The user's active language is stored in their Polyglot settings and may also be mirrored locally for responsive UI behavior.

The persistent database value is authoritative.

Switching active languages changes application context only. It does not reset, transform, or merge progress.

## Timezone

Each user stores an IANA timezone identifier, for example:

```text
America/Phoenix
America/Mexico_City
Asia/Tokyo
```

The application may detect an initial timezone from the browser.

Users may override it in Settings.

Absolute review timestamps are stored in UTC.

Review intervals are based on absolute elapsed time, not local wall-clock time.

The user's timezone is used for:

- Displaying review times
- Calendar-based UI
- Streak day boundaries
- Daily statistics
- Future reminder scheduling

Changing timezone does not make a review become due early.

---

# Curriculum Model

## Shared Learning Identity

Polyglot uses a shared base learning-item identity plus separate type-specific tables.

Conceptually:

```text
learning_items
  id
  language_id
  type
  status
  ordering metadata
  ...

vocabulary_items
  learning_item_id
  vocabulary-specific fields
  ...

grammar_items
  learning_item_id
  grammar-specific fields
  ...

kanji_items
  learning_item_id
  ...

radical_items
  learning_item_id
  ...
```

Vocabulary and grammar remain separate domain/table structures while sharing stable identity and common relationships where appropriate.

## Permanent Identity

Every official learning item receives a stable permanent ID.

Moving an item between:

- Levels
- Themes
- Groups

must not create a new learning item.

Editing display content must not create a new learning item.

Existing user progress remains associated with the stable item ID.

An admin may explicitly request a progress reset after a substantial curriculum change. It must never occur silently.

### Curriculum Keys

Spec 25 Unit 1 (2026-09-27) adds a second, external identity alongside the
internal UUID: `curriculum_key` on `levels`, `vocabulary_groups`, and
`learning_items` (shared by vocabulary and grammar). Format
`{languageCode}:{segment}:{suffix}` — e.g. `es-MX:vocab:k7p4m2`, segment one
of `level`/`group`/`vocab`/`grammar` (`domains/curriculum/curriculum-key-service.ts`).

This exists so an admin or a CSV import can reference "this exact curriculum
object" across re-imports and re-exports, independent of spelling or
placement — it is never a substitute for `learning_items.id`, which remains
the authoritative internal identity every foreign key, join, and progress
record uses. A curriculum key is:

- **Generated by Polyglot, never authored** — a 6-character random
  lowercase-alphanumeric suffix, retried on the rare unique-constraint
  collision (`withGeneratedCurriculumKey`), never a "check then insert" race.
- **Assigned at creation time**, by every real creation path
  (`createLevel`/`createVocabularyGroup`/`createLearningItem` in
  `domains/curriculum/curriculum-mutation-repository.ts`) — going forward,
  nothing creates curriculum without one.
- **Immutable** — moving an item between Levels/groups
  (`moveLearningItem`) or editing its content (`updateLearningItemDirect`,
  draft/publish) never changes its curriculum key, only its
  internal-UUID-based placement.
- **Backfilled once** for every pre-existing row
  (`scripts/backfill-curriculum-keys.ts`, `npm run curriculum-keys:backfill`)
  across `DATABASE_URL`, `TEST_DATABASE_URL`, and `E2E_DATABASE_URL` —
  batched/resumable, touches only the `curriculum_key` column, and was run
  once between the column's own migration and the `NOT NULL` migration that
  followed it (see that script's docstring for the exact three-migration
  order, required because `CREATE INDEX CONCURRENTLY` cannot share a
  transaction with the plain migrations around it).
- **Enforced `NOT NULL` + unique per table**, with a
  `'unassigned:<uuid>'`-shaped database default that only ever fires for a
  row inserted outside the normal creation path (a raw test fixture, for
  instance) — never the real `{language}:{segment}:{suffix}` format, and
  never read or parsed as one by application code. This is a deliberate,
  narrow safety net so the `NOT NULL` constraint doesn't require touching
  every direct-insert test fixture in the codebase, not a second key format.

Not yet built (later spec 25 units, not part of this one): the canonical CSV
schema surfacing curriculum keys, using them as the import resolver's primary
match key instead of normalized term text, structural-move approval, and
exporting/re-importing a canonical Level 1 CSV. See `progress-tracker.md`.

## Item Lifecycle

Official curriculum items support lifecycle states such as:

- `draft`
- `published`
- `archived`

Published items referenced by user progress should normally be archived rather than physically deleted.

Permanent deletion is allowed only when referential integrity proves nothing depends on the record.

## Ordering

Curriculum order is explicit and data-driven.

Do not rely on database insertion order.

Ordering may include:

- Level number
- Group/theme position
- Item position
- Lesson priority

## Level Shape

**Levels are flexible.** A level may hold any number of vocabulary items,
vocabulary groups, and grammar items, in any proportion (user decision,
2026-09-09, spec 17).

There is no count a level must reach. Publication is an **Admin decision**:
an Admin publishes a level, and that act is the approval. Nothing counts
items and refuses.

This replaces the original rule (48 vocabulary / 4 groups / 12 per group / 12
grammar, enforced as a publish gate with optional per-level overrides). That
made every level the same fixed shape and made a deliberately short or
grammar-free level unpublishable without configuration.

Anything that needs to know a level's proportions derives them from the
level's actual contents rather than a configured shape — lesson batches size
their grammar share that way, so a level of 200 words and 3 grammar points is
paced as what it is.

---

# Duplicate Detection

Duplicate detection is language-scoped.

## Normalization

Duplicate comparison should normalize:

- Leading/trailing whitespace
- Case
- Unicode representation

Normalization must **not remove meaningful diacritics or accents**.

Therefore:

```text
Gato
gato
 GATO
```

are duplicate candidates.

But:

```text
si
sí
```

are distinct terms.

Accent-only or otherwise suspicious near-matches may be flagged for administrative review.

## Homonyms

Exact normalized written forms may legitimately represent different senses.

When an exact normalized match already exists:

1. Flag the new item as a duplicate candidate.
2. Show the existing matching item(s) to the admin.
3. Block silent creation.
4. Allow an admin to explicitly approve the new record as a legitimate separate sense/homonym.

The approval must be deliberate and auditable.

> **CSV/TSV bulk import exists** (`domains/admin/bulk-import-service.ts`,
> spec 13 unit 1, 2026-09-07; re-import-in-place added by spec 17 unit 2,
> 2026-09-09). It was briefly descoped on 2026-09-05 as "unnecessary", but
> that call was reversed two days later once bulk vocabulary intake proved
> genuinely needed — this note previously went stale and said otherwise.
> Every row resolves to `create`/`update`/`move`/`unchanged`/`blocked`
> through one shared resolver (`resolveImportRow`), reused rather than
> reimplemented by spec 19's asynchronous Lambda pipeline (see
> `feature-specs/19-lambda-import.md`). Spec 25 Unit 2 (2026-09-27) extended
> the column contract toward that spec's canonical schema — see
> `domains/curriculum/vocabulary-import-parsing.ts`'s own docstring for the
> full column list (`item_type`, `curriculum_key`, `language`, `level_name`,
> `batch_name`, `synonyms`, `variations`) and exactly what each one does and
> doesn't do yet. Spec 25 Unit 3 (2026-09-28) then made `level_name`/`batch_name`
> load-bearing: `resolveImportRow` now proposes creating a Level/vocabulary
> group when the target doesn't exist and a name was supplied
> (`ResolvedLevel`/`ResolvedGroup`'s `toCreate` case), and `bulkImportVocabulary`
> materializes it — reusing `domains/curriculum`'s own `createLevel`/
> `createVocabularyGroup` (so a CSV-created Level/group gets a curriculum key
> and starts `draft`, exactly like one created by hand), and reusing anything
> already created earlier in the _same_ commit rather than creating it twice.
> An existing Level/group named differently than the file says is never
> silently renamed (spec §9.1) — it blocks the row as a reviewable conflict
> instead. `createVocabularyGroup` itself gained an optional explicit
> `position` for this (a CSV row's `batch_number` names an authored position,
> not "append at the end").
>
> Spec 25 Unit 4 (2026-09-28) made `curriculum_key` the resolver's _primary_
> match — `resolveImportRow` looks a row's key up in a per-import
> `targetsByKey` map before ever falling back to normalized-term matching,
> and a key that matches nothing blocks the row ("Unknown curriculum key")
> rather than silently treating it as new. Matching by key, not spelling,
> means a row can now rename the very word it matches on, so `term`/
> `structure` joined `IMPORTABLE_FIELDS` as ordinary diffable fields. This
> also implements spec §7.4's explicit clearing: a clearable optional cell
> holding exactly `__CLEAR__` parses to `null` (distinct from an absent/blank
> cell, `undefined`, which still means "don't touch") — `resolveImportRow`'s
> diff reads that distinction directly, and the write functions
> (`updateVocabularyFieldsFromImport`/`updateGrammarFieldsFromImport`) apply
> a real database `NULL` for it rather than skipping it. Patching an
> **existing** item's `synonyms`/`variations` (as opposed to setting them at
> create time, which already worked from Unit 2) remains unimplemented —
> recorded as a specific, scoped follow-up in `progress-tracker.md` rather
> than attempted piecemeal alongside this unit's other changes.
>
> Spec 25 Unit 5 (2026-09-28), first slice — **structural move approval**
> (spec §10.3): a row resolving to `move` is never applied on a plain
> "import" decision alone. `ImportRowDecision` gained `approvedMove?: boolean`,
> checked in `bulkImportVocabulary` immediately after the existing
> blocked/unchanged checks — an unapproved move is reported in
> `result.blocked` exactly like a genuinely blocked row, with nothing
> written. The async pipeline records the admin's approval the same way it
> already recorded `skip` — `curriculum_import_row_disposition` gained
> `approve_move` as a second enum value (additive migration, the column
> existed ahead of time for exactly this) — and `countUnresolvedRows`
> (`confirmCurriculumImport`'s gate) now also refuses to confirm while any
> `move`-classified row still has no disposition, not just a `blocked` one.
> The existing async-import review UI (`components/admin/curriculum/async-import-status.tsx`)
> gained an "Approve Move" button alongside "Skip" for exactly these rows.
> Spec 25 Unit 5's remaining pieces shipped in the same session: §10.2's
> staged row editing with immediate re-validation persists a durable,
> per-row field correction in a new `curriculum_import_row_corrections`
> table (deliberately separate from `curriculum_import_rows`, which
> `recordPreviewResult` deletes and reinserts on every preview) — every
> parse (`import-resolution.ts`'s `resolveFreshImport`) overlays it onto the
> raw row before validation, so a correction survives both a re-preview and
> §10.4's commit-time revalidation the same way the source file's own cells
> do. Correcting a row re-triggers the same async preview pipeline a fresh
> upload uses (`providers/queue`'s `sendPreviewJob`, a `RETRIGGER_PREVIEW`
> envelope that parses to the same shape a native S3 event already
> produces). §10.1's explicit CSV-driven homonym approval rides the same
> mechanism: a `curriculum_key` correction holding the literal sentinel
> `NEW_HOMONYM_SENTINEL` forces a row to `create` even over a live exact-term
> match, auditable as `DUPLICATE_APPROVED` — spec 17's ordinary re-import
> behavior (an exact match is otherwise always an update, never a duplicate
> to approve) is unchanged. See `progress-tracker.md` for the full
> Unit 5/Unit 6 entries, including what's still deliberately deferred (§7.6's
> column-exclusion UI, still Unit 8).
>
> Spec 25 Unit 6 (2026-09-28) integrates spellcheck (§12) and metadata
> enrichment (§13) through the existing lexicon/dictionary domain boundary.
> Metadata enrichment: `resolveImportRow`'s diff gained a second pass that
> proposes filling a genuinely missing `definition`/`ipa` from a _confirmed_
> dictionary mapping (`matchStatus === "manual"`, the same bar the existing
> single-item `applyDictionaryFieldsToItem` flow already requires) when the
> CSV row said nothing about the field and it isn't already
> `dictionaryFieldOverrides`-protected — tagged `source: "dictionary"` on the
> `ImportFieldChange` for provenance. Spellcheck is a new, deliberately narrow
> heuristic (`domains/curriculum/spellcheck.ts` — Levenshtein distance
> against every already-imported dictionary lemma for the language, no new
> dependency, no linguistic/morphological awareness), advisory only and never
> persisted as anything but a fresh-per-preview suggestion admins can accept,
> edit, or dismiss. Both slices are deliberately narrower than §12/§13's full
> scope (no new curriculum schema for synonyms/variants/article/
> canonical-lemma enrichment, no English-translation spellchecking, no
> general per-field provenance model) — see `progress-tracker.md` for exactly
> what's trimmed and why.
>
> Spec 25 Unit 7 (2026-09-28) closes the "bulk publish only covers pending
> items, never drafts" gap flagged since Unit 1: a new `bulkPublishDraftedItems`
> (`publication-service.ts`) publishes a batch of published items' drafted
> changes, reusing `publishItem`'s own draft-promotion logic per item —
> separate from, and not a replacement for, `bulkPublishPendingItems` (spec
> 11), which stays strict/pending-only and untouched. Deliberately lenient
> rather than transactional-all-or-nothing: an id that no longer has a draft
> (published or archived by hand since) is skipped, not a batch failure — this
> runs from an import's completed-summary screen an unbounded time after
> commit, where that's the expected case. Which items to offer is read from a
> new `curriculum_imports.drafted_item_ids` column, written once by the
> commit job from `bulkImportVocabulary`'s own real result — this is the only
> place that information can come from, since a newly _created_ item's id
> never appears anywhere in the persisted per-row preview data (`resolvedLearningItemId`
> is always `null` for a `create` row, which is written before the item
> exists).
>
> Spec 25 Unit 8 (2026-09-28) adds an editorial work queue independent of
> publication status (`AdminCurriculumListItem`'s `needsDefinition`/
> `needsExamples`/`needsIpa`/`needsPronunciation`/`needsSynonyms`/
> `needsVariations`, filterable via `AdminCurriculumFilters.needs` and
> summarized per level by `getLevelContentSummary`) and item-editor
> navigation (`getAdjacentAdminCurriculumItem` for Previous/Next/Next
> Incomplete Item, reusing the admin list's own filter/ordering logic so
> "next" always means what the admin's own current view would show next; a
> "Save & Next" button on the existing item form). Two of spec §15's listed
> filters — "Has Validation Warning" and "Recently Imported" — have no
> backing data anywhere in this codebase and were deliberately not added;
> see `progress-tracker.md` for what would be needed. The editor's own field
> layout (definition/examples prioritized over administrative metadata,
> per spec §16) was not reorganized in this unit — a visual-hierarchy
> decision left for its own pass, not bundled with the navigation work.
>
> Spec 25 Unit 9 (2026-09-28) adds the item editor's breadcrumb trail
> (`Curriculum > {language} > Level {N} > {group} > {item}`, each segment
> linking to the same `/admin/curriculum` filters a click-through from that
> level/group would use) and an unsaved-changes navigation guard
> (`components/admin/curriculum/item-editor-guard.tsx`) — a `beforeunload`
> warning plus a `GuardedLink` wrapper used for the editor's own Return to
> Results/Previous/Next/Next Incomplete Item/breadcrumb links. Scoped to the
> item editor specifically, not a site-wide "block navigation" framework —
> Next.js's App Router has no general hook for intercepting an arbitrary
> client-side transition, and the admin sidebar and other in-app links are
> not guarded. Most of spec §17's URL-state list (search/language/level/
> type/status/group/cursor, Unit 8's `needs`) was already true before this
> unit; a "sort" URL parameter has nothing to persist, since no dynamic sort
> control exists anywhere in Admin (level/position/id order is fixed, an
> explicit spec 11 Unit 3 decision).
>
> Spec 25 Unit 10 (2026-09-28) verifies, read-only, that the real Level 1
> curriculum in the dev database round-trips cleanly through the whole spec
> 25 pipeline: every item keeps its curriculum key and permanent id, real
> learner progress/review history stay attached, and re-exporting the
> current state and previewing it back through `previewVocabularyImport`
> classifies every row "unchanged" (`scripts/verify-level1-migration.ts`,
> re-runnable on demand). One real safety property was exercised for the
> first time against real content rather than just read: a grammar item's
> `explanation` has no CSV representation at all, so `importedValues()`
> deliberately treats a parsed row's always-empty `explanation` as "say
> nothing" rather than a value to diff — confirmed to actually protect a
> real, hand-authored explanation already in Level 1, not merely assumed
> safe from reading the code. `scripts/export-level-canonical-csv.ts` is a
> minimal, one-off canonical-CSV exporter for this verification — not spec
> §19's general, reusable Admin "Export" feature, which remains unbuilt.

---

# Official Content vs User Progress

Official curriculum data and individual user learning state are always separate.

Example:

```text
vocabulary item
  gato
  meaning
  article
  examples
  audio
```

is official curriculum data.

```text
user item progress
  user_id
  item_id
  srs_stage
  unlocked_at
  next_review_at
  fluent_at
  statistics
```

is learner-specific data.

Core SRS state must never be stored directly on the shared curriculum item.

## Item Page Projection

An item page may display both:

1. Official item content
2. The current user's progress projection

The progress section may show:

- SRS stage
- Statistics
- Unlock date
- Next review
- Fluent/completion date
- Speaking progress
- Listening progress
- Other skill progress

These values remain owned by progress records, even though they are displayed on the curriculum item page.

---

# Skill Progression

Core SRS progress and skill-practice progress are separate.

Common visible skill stages:

```text
Beginner
Familiar
Intermediate
Master
Fluent
```

Speaking, listening, reading, sentence practice, and other skills may use these common labels.

Skill-stage labels are displayed to the learner using the active language's translated terms (for example, Spanish equivalents) rather than the English SRS stage names, to avoid confusing skill-practice stages with core SRS stages that use the same English words. Translated stage labels are language-configuration data, not hardcoded strings.

Each practice type may define different configurable advancement requirements.

Example:

```text
Speaking:
5 qualifying successes -> next stage

Listening:
different configured threshold -> next stage
```

Skill thresholds must not be assumed to be identical across practice types.

---

# SRS Architecture

## Authoritative Time

The server is authoritative for review eligibility.

A review is due only when:

```text
current_server_time >= next_review_at
```

The browser clock is never trusted for authoritative scheduling.

All persisted timestamps use UTC.

## SRS Configuration

SRS schedules are configuration-driven.

Configuration includes:

- Stage definitions
- Stage ordering
- Standard intervals, one full table per SRS Interval mode (spec 20 — Shortest/Shorter/Default/Longer/Longest, grammar and vocabulary independently)
- Early-level accelerated intervals (mode-invariant)
- SRS Strictness demotion levels (spec 20 — flat 1/2/3-Stage, Half, Full; replaces the old tiered penalty-factor model)
- Review Queue Timing rounding mode (spec 20 — Start of Hour/Start of Day, one value per language, applied after the SRS Interval schedule produces a raw due time)
- Fluent Mode (spec 20 — grammar/vocabulary independently, ON by default: a 6-calendar-month maintenance loop instead of terminating at Fluent)
- Minimum-stage behavior
- Level-unlock threshold stage

Do not scatter interval literals throughout the application.

SRS Strictness, SRS Interval mode, Review Queue Timing, and Fluent Mode are all resolved once per review session and embedded in the signed session state (`domains/srs/review-schemas.ts`'s `reviewPreferencesSchema`, plus a top-level `timeZone` snapshot for Start of Day) — a setting change never affects a review session already in progress, and none of SRS Interval, Review Queue Timing, or Fluent Mode ever recalculate a review's existing due time (future-only). The scheduling pipeline is: stage transition → (if the new stage is Fluent) Fluent Mode's own 6-month maintenance schedule or terminal `null`, bypassing the rest of the pipeline entirely; otherwise → SRS Interval's raw due time → Review Queue Timing's rounding → persisted `nextReviewAt` (`domains/srs/review-completion.ts`).

**Fluent Mode's maintenance schedule is anchored differently depending on which code path sets it** — this is a real, intentional distinction, not an inconsistency to "fix" into one formula: the live per-review scheduling loop (`review-completion.ts`) anchors to that review's own `now`, the same way every other stage's interval is computed from `now`; only the _toggle_-driven reconciliation for items that have been sitting terminal (`domains/progress/repository.ts`'s `reconcileFluentSchedules`, called from `domains/srs/review-service.ts`'s `updateGrammarFluentMode`/`updateVocabularyFluentMode` inside one transaction with the preference write) anchors to the item's own `fluent_at` — spec 20's own explicit rule for that specific case ("Use fluentAt + 6 calendar months. Do not use settingChangedAt + 6 months").

## Ghost Reviews

A second, entirely independent SRS system (spec 20) — never the same stage field as the normal item SRS ("Never use one stage field to represent both"). Persisted in its own table, `user_sentence_ghost_progress` (`db/schema/reviews.ts`), keyed by `(user, learning_item, sentence)`, not by item alone — a Ghost is about one specific missed _sentence_, and only a Cloze-presented question (the only presentation with a sentence attached at all) can ever create one.

Two independent write paths, both server-authoritative:

- **Miss-tracking** (`domains/srs/ghost-repository.ts`'s `recordSentenceMiss`): fires from inside `submitReviewAnswer`'s normal incorrect-answer branch, whenever that question was Cloze-presented. Gated by the Grammar/Vocabulary Ghost Reviews setting (On/Minimal/Off), itself resolved once per review session and signed into `ReviewState.reviewPreferences` alongside every other per-content-type Reviews setting.
- **Ghost grading** (`domains/srs/ghost-orchestration.ts`'s `submitGhostAnswer`): a plain authenticated request, deliberately _not_ part of the signed review-session token — grading a Ghost needs no replay-protected session snapshot, since nothing about it is client-supplied state to protect (the sentence is re-derived fresh from `ghostProgressId` server-side on every submit, ownership-checked directly against the row).

`domains/srs/ghost-progress.ts` holds the pure Ghost-SRS rules (4h/12h/24h/48h fixed schedule, independent of SRS Interval mode); `startReviewSession` fetches due Ghosts and surfaces them as `ghostReviews` in the session result — present even when no normal review is due, and required to render as visually distinct/supplemental.

Vacation Mode freezes Ghost scheduling the same "remaining interval preserved" way it freezes normal reviews (`domains/srs/ghost-repository.ts`'s `applyGhostVacationSchedulingAdjustment`, called from `domains/users/vacation-service.ts`'s `disableVacationMode` in the same transaction as the normal-item adjustment).

## Leeches

Leech status is always derived (`domains/srs/leech-status.ts`'s `calculateLeechStatus`), never a stored boolean — the one place the formula is implemented; nothing else, including any future UI, may reimplement it. Two counters on `user_item_progress` back it, both maintained inside the same atomic `applyItemProgressUpdate` statement as every other normal-SRS counter (`domains/progress/repository.ts`) — never computed asynchronously after the review transaction commits:

- `current_correct_streak` — resets to 0 on a penalized result, increments on an advanced one.
- `highest_srs_stage_reached` — only ever moves forward. Computed via Postgres `GREATEST` directly on the `srs_stage` enum, which compares correctly by declared order because that enum's declaration order is kept identical to `domains/srs`'s canonical `SRS_STAGE_ORDER` (confirmed directly against the database, not assumed) — not a per-stage `CASE` expression.

`grammar_minimum_leech_stage`/`vocabulary_minimum_leech_stage` (on `user_review_preferences`, default `familiar_1`) are plain narrow-mutation settings with no cascading effect on toggle — Leech status is recomputed at read time, so changing the threshold never needs to touch existing `user_item_progress` rows.

A one-time backfill (`npm run leech:backfill`, `scripts/backfill-leech-counters.ts`) initializes both counters for progress rows that predate this unit, from durable `review_events` history — never fabricated. Safe to re-run: every row is recomputed fully from history each time, not incremented relative to its prior value.

## Review Direction Rules

For bidirectional vocabulary/grammar reviews:

- The item advances only if all required directions are correct.
- An incorrect required direction causes the applicable SRS penalty.
- Half-completed review items do not change SRS state.

## Review Transaction Boundary

The atomic transaction boundary is **one completed review item**.

When all required directions for an item are complete, one transaction performs the authoritative mutation.

The transaction includes all applicable changes such as:

- Validate the review is still due
- Validate current progress/version
- Calculate new SRS stage
- Calculate next review time
- Update aggregate statistics
- Save stage/unlock/completion timestamps
- Persist resulting progress

Either all of those changes for that completed item commit, or none do.

## Review Session Exit

Completed review items remain saved immediately.

If a session contains:

```text
gato   -> complete
perro  -> complete
casa   -> only one required direction complete
```

and the user exits:

- `gato` remains saved
- `perro` remains saved
- `casa` remains due with no SRS stage change

The entire review session is not one large transaction.

## Concurrent Review Protection

If the same due item is opened on two devices:

- The first valid completion may update progress.
- A stale second completion must not apply the same due review twice.
- The second request should return a structured stale/not-due result.

Use database-level concurrency protection or optimistic version checks so duplicate advancement cannot occur.

## Review History

Polyglot stores aggregate/statistical review information required by the product.

A complete immutable answer-by-answer review history is not required by the current product specification.

Analytics and progress statistics should be designed so they do not require storing sensitive typed answer content.

---

# Lesson Architecture

Lessons are intentionally **ephemeral**.

## Lesson Session Persistence

Lesson sessions are not persisted for recovery.

If the user:

- Refreshes the page
- Navigates away
- Closes the tab/browser
- Exits the lesson

the unfinished lesson session is discarded.

The lesson must be restarted.

## Lesson Completion

Viewing lesson material never creates SRS progress.

Items enter SRS only after the **entire lesson session's comprehension quiz is successfully completed**.

Because incorrect lesson answers reappear until answered correctly, the session does not have a fail state.

If a lesson is exited before the entire quiz is complete:

- No lesson items enter SRS.
- No partial lesson completion is saved.
- The selected items remain eligible for a future lesson.

## Lesson Completion Transaction

At final lesson completion, the server must revalidate:

- User identity
- Language
- Item eligibility
- Item availability
- Items are not already learned/enrolled
- Curriculum state

The full lesson batch should enter initial SRS state as one completion operation.

If the final enrollment transaction fails, no subset of the batch should silently enter SRS.

## Lesson Priority

Lesson availability and priority are calculated server-side.

Lower unlocked curriculum levels receive priority over higher unlocked levels.

Custom lesson sessions may select specific currently eligible items but cannot bypass normal availability or curriculum gates.

## Curriculum Modes ("Learning Queue")

Every learner chooses, per language, how new curriculum is introduced.
Originally spec 16's `theme`/`random`/`balanced`; spec 20 ("Learning Queue")
renamed and consolidated these to three different modes, stored on
`user_language_settings` as `default_order`, `choose_group`, and `variety`.
`domains/users` owns the preference (plus the language-scoped
`grammar_placement` field below) and `domains/lessons` owns what each mode
does. The database enum still contains the three old labels — removing a
Postgres enum value safely requires recreating the whole type, judged a
bigger, riskier operation than leaving them permanently unused — but every
existing row was backfilled to a new value and application code never
produces or expects an old one again; see
`db/schema/user-settings.ts`'s `curriculumModeEnum` docstring for the full
migration story, including why it shipped as three separate migrations
(Postgres forbids using a freshly added enum value, including inside a
`CHECK` constraint's validation of existing rows, within the same
transaction that added it).

The choice is made once, immediately after onboarding, and can be changed
afterwards — in Settings (`/settings/lessons`) as of spec 20, in addition to
`/onboarding/curriculum`. **The absence of a settings row is the "has not
chosen" state** — there is no default mode, and the `(app)`/`(focus)`
layouts route a learner with no row onto the curriculum screen exactly as
they do for onboarding. Sandbox personas are exempt from that routing, like
onboarding.

A mode changes only which of the remaining unlearned items is selected next.
It must never change learned items, SRS stages, review schedules, level
unlocks, existing progress, or what a level eventually teaches.

Selection rules, all scoped to the learner's current level (the lowest level
with anything left to teach):

- **Default Order** — new in spec 20, not a rename of anything. The authored
  curriculum sequence: grammar (in its own priority order) always first,
  then each vocabulary group in position order, group by group. A plain
  slice of one already-correctly-ordered list — no grammar-share reservation
  applies, and Grammar Placement (below) is ignored entirely.
- **Choose Group as You Go** — the renamed `theme`, behavior unchanged:
  vocabulary comes from one chosen vocabulary group. A group with fewer
  items left than the batch size produces a _shorter_ batch; it is never
  padded from another group. When the chosen group is finished, or none is
  chosen yet, the learner is asked to choose rather than being given one.
  Grammar Placement does not affect this mode either — grammar always
  follows the grammar curriculum's own authored order. As of 2026-09-27, the
  choice is not limited to vocabulary groups: a "Grammar" pseudo-theme
  (`GRAMMAR_THEME_ID` in `domains/users/curriculum-preference.ts`) is offered
  alongside them whenever the current level still has grammar left, and
  selecting it fills the batch entirely from remaining grammar with no
  vocabulary at all — the pacing reservation described below is specific to
  _not_ picking grammar explicitly, so it doesn't apply here. Stored as a
  second boolean column (`selected_theme_is_grammar`) rather than inside
  `selected_vocabulary_group_id` itself, since that column is a real foreign
  key into `vocabulary_groups` and has no "Grammar" row to reference; the two
  columns are combined into one opaque selection value only at
  `domains/users/user-repository.ts`'s read/write boundary; see
  progress-tracker.md's 2026-09-27 entry for the full design.
- **Variety** — both old `balanced` _and_ old `random` migrate here (a real,
  spec-mandated behavior change for anyone previously in `random`: there is
  no longer a true-arbitrary-interleave option). The vocabulary portion is
  distributed round-robin across the groups that still have items, in
  curriculum order, redistributing naturally when a group runs short.
  Grammar Placement (see below) decides where grammar sits in the batch.

Grammar sequencing stays authoritative to the grammar curriculum's own order
in Choose Group as You Go and (within its reserved share) Variety. Both
modes reserve a proportional share of each batch for grammar, derived from
**what the level itself still has left to teach** — levels are flexible, so
a configured shape would pace a 200-word level and a 10-word one
identically. That share is a pace, not a filler: a short vocabulary side
yields a shorter batch rather than a grammar-heavy one, and grammar never
takes the whole batch while vocabulary remains. The single exception is a
level whose vocabulary is fully learned, where grammar fills the batch.

All three modes are fully deterministic and testable — spec 20 removed the
one mode (old `random`) that needed an injected random source at all.

### Grammar Placement

A second, language-scoped preference (`user_language_settings.grammar_placement`:
`first` / `last` / `no_preference`, default `no_preference`), meaningful only
in Variety mode:

- **First** — eligible grammar is placed before vocabulary in the batch.
- **Last** — eligible grammar is placed after vocabulary.
- **No Preference** — grammar is spread evenly through the vocabulary
  sequence (a deterministic running-ratio interleave, not randomness) rather
  than forced to either end.

Default Order and Choose Group as You Go both ignore this setting outright —
their grammar position is a property of the mode itself, not configurable.

### Lesson Batch Size & Auto Pronunciation

Two more per-language preferences on the same `user_language_settings` row
(`lesson_batch_size`, integer 3-15, default 6; `auto_pronounce_lessons`,
boolean, default `true`), unrelated to mode selection:

- **Lesson Batch Size** is the maximum size of the _next_ generated lesson
  (`domains/lessons/lesson-service.ts`'s `startLesson` reads
  `settings.lessonBatchSize` instead of a hardcoded constant). A lesson may
  still be smaller when fewer eligible items exist, and an already-open
  lesson session keeps whatever size it started with — changing this setting
  never resizes one in progress.
- **Auto Pronunciation** plays a vocabulary item's pronunciation the moment
  it is introduced during a lesson's study phase (`components/lessons/
lesson-session-view.tsx`, at the same point an item is first marked
  viewed), preferring a real recording and falling back to browser speech
  synthesis — the same preference order `PronunciationButton` uses for
  manual playback, which stays available regardless of this setting. Grammar
  items are never auto-pronounced.

---

# Level Unlock Architecture

The default progression rule is configuration-driven.

A level unlocks when approximately five-sixths of its gating SRS items have reached at least **Familiar 1**.

Default threshold:

```text
unlock_ratio = 5 / 6
minimum_stage = Familiar 1
```

For a standard 60-item level, this results in 50 qualifying items.

The system must calculate the requirement from the configured ratio and actual gating-item count rather than hardcoding `50`.

Only **published** items count toward the gating-item denominator. A
`pending` or `archived` item cannot be taught, so counting one would set a
target no amount of study could reach — staging a level's next curriculum
batch would silently make that level un-unlockable (found and fixed
2026-09-09, while importing the real Level 1).

Intermissions are not SRS gating items.

Once a level is legitimately unlocked, it remains unlocked even if earlier items later fall below Familiar 1.

Unlocks must therefore have persistent earned state rather than being derived only from the learner's current momentary SRS distribution.

Practice and test unlocks use the same configuration-driven philosophy.

Examples such as:

- Theme tests after Level 5
- CEFR tests after Level 10

must be stored as explicit rules/configuration rather than scattered `if level >= X` conditionals.

---

# Deck Architecture

Decks are separate from official curriculum progression.

## Deck Kinds

Two kinds of deck exist, distinguished by `decks.kind`:

- **Polyglot decks** — admin-authored, ownerless, immutable to learners.
- **Personal decks** — owned by exactly one user, managed only by that user.

A single database check constraint (`decks_shape_check`) makes an ownerless
personal deck, an owned official deck, a level deck with no gating level, and
a level-gated personal deck all unrepresentable, rather than merely rejected
by application code.

## Membership

Deck membership is a reference to a canonical `learning_items` row
(`deck_items`), never a copy of its content, so editing or moving official
curriculum is reflected in every deck containing it. Position is explicit and
unique per deck; reordering uses the same two-phase (negative placeholder)
rewrite as curriculum ordering.

A deck may never exist with zero items. That rule is enforced at every
mutation that could break it — creation and item removal — inside a
transaction holding the deck row lock, so two concurrent removals cannot both
pass the check.

## Availability

Which decks a learner sees, and which items within them:

- A **level** deck is hidden entirely until its gating Level is unlocked
  (`user_level_progress`), and then exposes every configured item.
- A **theme** deck is always visible and exposes only the configured items the
  learner has already learned, growing on its own as more are learned.
- A **personal** deck uses the same per-item filter as a theme deck, so an
  account or level reset cannot leave it listing items whose progress no
  longer exists.

"Already learned" means the learner holds a `user_item_progress` row for the
item (decided 2026-09-08 — see `progress-tracker.md`). This is deliberately
narrower than curriculum _unlock_, which is level-based: only material the
learner has actually studied may enter a personal deck.

## Existing Official Item

A deck always references the canonical official item. Deck-only items — content
with no official curriculum counterpart — remain a future capability; nothing
in the current implementation creates one, and no deck row can reference
anything but a published `learning_items` row.

## Progress Isolation

Deck practice must not modify official curriculum SRS progress.

Deck practice has no persistence at all: it reuses `domains/srs`'s pure
question-building and answer-checking rules but never its completion
transaction. There is no signed session token, because no authoritative
mutation follows an answer; the queue, the running counts, and the optional
Know / Don't Know verdicts live in client state for the length of the session
and are never stored. Answer _grading_ still happens server-side, because
accepted answers and learner synonyms must not be shipped to the browser.

Future deck sharing is allowed by the architecture but is not required in v1.

---

# Media Architecture

## Permanent Media

Cloudflare R2 stores permanent media such as:

- Pronunciation audio
- Item images
- Future generated learning media

Neon stores metadata and object references, not the media binary itself.

Example metadata:

```text
object_key
mime_type
size
duration
created_at
```

## Speech Recordings

Speaking-practice microphone recordings are temporary.

They must never be persisted to permanent R2 storage.

Temporary audio should be released as soon as the recognition workflow no longer needs it.

---

# Speech Recognition Provider

Speaking practice uses a provider abstraction.

Conceptually:

```ts
interface SpeechRecognitionProvider {
  recognize(...): Promise<{
    transcription: string
    passed: boolean
  }>
}
```

Expected-answer similarity is calculated internally by Polyglot rather than being coupled to a provider-specific similarity score.

The initial provider uses the browser Web Speech API.

v1 may support speaking recognition only where the browser provides the required capability.

Unsupported browsers must receive a graceful fallback or clear unsupported-feature message rather than crashing the practice flow.

The provider abstraction must allow a future cloud speech-recognition service to replace or supplement Web Speech without rewriting the speaking domain.

---

# Pronunciation Playback

Pronunciation playback is the opposite direction from speech recognition, and
is a separate provider (`providers/speech/speech-synthesis-provider.ts`).

Order of preference, decided once in `components/shared/pronunciation-button.tsx`
and never at a call site:

1. A real recording, when the item has one.
2. The browser's Web Speech `speechSynthesis` voice for the item's language.
3. A disabled control with a stated reason, when the browser offers neither.

The fallback exists because the `media` domain and its R2 bucket are not built
yet, so no item has a recording today (user decision, 2026-09-09, taken while
implementing spec 18). When permanent pronunciation audio does land, items gain
an `audioUrl` and the same control starts playing it with no change at any call
site — synthesis quietly stops being reached.

Synthesized speech is never treated as content: it is generated at play time
from text Polyglot already stores, is never persisted, and no learning decision
depends on it.

---

# Demo Architecture

Demo mode uses temporary server-side demo sessions.

Demo state is isolated from authenticated learner progress.

Demo mode:

- Reads the real Level 1 curriculum
- Does not duplicate curriculum records
- Does not write to authenticated user progress tables
- Does not modify real accounts
- Expires/disappears when the temporary demo session ends

Demo-only progress may exist temporarily for the experience but must remain isolated.

---

# Admin Sandbox

The admin/developer sandbox is completely isolated from production learner progress.

Sandbox capabilities may include:

- Simulate any curriculum level
- Set arbitrary sandbox SRS stages
- Make sandbox reviews immediately due
- Unlock practices
- Unlock tests
- View unlock behavior
- Replay onboarding (spec 15 — implemented 2026-09-09; runs the real
  onboarding components in a preview mode that writes nothing)
- Preview animations
- Simulate future time
- Reset sandbox state

Sandbox operations must never mutate real learner progress.

Sandbox time simulation must use a sandbox-specific clock abstraction and must never change application-wide/server time.

Admins may eventually receive support tools that inspect real-user progress, but direct real-user inspection/support tooling is not part of the current v1 scope.

---

# Access Tiers and Future Billing

The architecture models access tiers before Stripe is introduced.

Initial curriculum access tiers:

```text
free
premium
```

Levels/content should reference access policy rather than hardcoding checks such as:

```ts
level <= 3;
```

Levels 1-3 are configured as free-tier curriculum. Later curriculum (Level 4+) is marked premium.

During the v1 beta, access enforcement is configured so all authenticated users may access all currently available curriculum regardless of tier. This is a deliberate beta-testing configuration, not a bug — there is no paying customer yet, so the premium gate stays open.

At production launch, Stripe billing is introduced and the same entitlement service begins enforcing the premium gate at Level 4+ without requiring curriculum restructuring.

Users with the `beta-tester` role keep full access permanently, even after the premium gate activates at launch.

Payment-provider logic must remain outside curriculum and SRS domains.

---

# Caching

Curriculum and other shared read-heavy data may be cached.

Examples:

- Vocabulary definitions
- Grammar explanations
- Published curriculum structure
- Static practice definitions

Admin edits must explicitly invalidate affected caches.

Authoritative user learning decisions must not rely on stale cache values.

Do not use stale cached state to determine:

- Whether a review is due
- Current SRS stage
- Lesson eligibility
- Level unlocking
- Progress mutation
- Access authorization

The authoritative persisted learning state comes from Neon.

---

# Background Work

There is no dedicated background-job/queue system in v1.

Normal SRS scheduling does not require a job.

Reviews become due through timestamp comparison:

```text
next_review_at <= current_server_time
```

Potential future background workloads include:

- Bulk media processing
- Email/push reminders
- AI processing
- Analytics aggregation

If these workloads become necessary, introduce a queue/background-processing boundary rather than placing long-running work inside normal request handlers.

---

# Validation and Error Model

All untrusted input must be validated at runtime.

Use Zod or equivalent boundary schemas for:

- Forms
- Server Actions
- API requests
- CSV imports
- URL parameters
- External provider responses
- Administrative mutations

TypeScript compile-time types are not sufficient validation for external/untrusted data.

## Structured Errors

Expected application/domain failures should use predictable codes.

Examples:

```text
UNAUTHENTICATED
FORBIDDEN
ITEM_NOT_FOUND
DUPLICATE_ITEM
REVIEW_NOT_DUE
STALE_REVIEW
LESSON_ITEM_NOT_ELIGIBLE
CURRICULUM_VALIDATION_FAILED
```

Expected business errors must be distinguishable from unexpected system errors.

Do not expose internal stack traces or secrets to clients.

---

# Observability

## Sentry

Sentry is used for application/server error monitoring.

Use the free tier initially.

**Status (2026-10-18): not installed.** There is no Sentry package or configuration;
`lib/logging/client-error.ts` is the prepared extension point. Spec 27 neither
installs nor depends on it, and the Admin System tab shows no Sentry link because
nothing is configured to link to.

Sentry may receive:

- Unexpected exceptions
- Failed requests
- Error codes
- Sanitized request context
- Performance diagnostics where appropriate

Sentry must not intentionally receive:

- Journal text
- Microphone recordings
- Authentication secrets
- Full sensitive user answers
- Private notes
- Unnecessary personal data

## PostHog

PostHog is used for product analytics.

Use the free tier initially.

**Status (2026-10-18): implemented, and off until the owner enables it.** Spec 27
sends seven of the events below from the server only, only for a learner who has
accepted in Settings → Privacy, and only through `providers/analytics`; see
"Telemetry Configuration (spec 27)" and `infra/telemetry/release-gate.md`.

Examples of allowed events:

```text
lesson_started
lesson_completed
review_item_completed
practice_started
practice_completed
level_unlocked
dashboard_widget_added
dashboard_widget_removed
```

Analytics should describe product behavior without sending sensitive learning content.

Do not send raw journal text, microphone recordings, private notes, or unnecessary typed answer contents.

## Structured Application Logs

Critical learning actions should produce structured logs where operationally useful.

Examples:

- Lesson completion
- Review completion
- Stage change
- Level unlock
- Curriculum publication
- Curriculum movement
- Import commit

Logs must follow the same sensitive-data restrictions.

## Telemetry Configuration (spec 27)

Spec 27 adds PostHog product analytics and Grafana Cloud observability
(OpenTelemetry metrics, sampled traces and sanitized logs) on **Free plans
only** — $0 incremental spend is its highest-priority constraint, and a design
that needs payment is a failed test, not a reason to raise the budget. Unit 27.1
built the configuration contract below, and the senders built on it since — the
PostHog adapter (27.3) and the Grafana exporters (27.5–27.6) — are held to the
same rules. Setup and the owner's steps are in `infra/telemetry/README.md`; the
record of what is verified, and what only a live account can show, is
`infra/telemetry/release-gate.md` (Unit 27.11).

- **One parser, and it never throws.** `lib/telemetry-config.ts`
  (`parseTelemetryConfig`) turns the optional telemetry variables into
  `telemetryConfig`, exported by `lib/env.ts`. This is the one deliberate
  exception to "fail fast on malformed configuration": telemetry is optional, so
  a bad value disables that provider and is reported instead of stopping the
  application from booting. A missing _required_ variable still does.
- **Default deny, fail closed.** Each provider — PostHog, and each Grafana
  signal (metrics, traces, logs) — is `disabled`, `blocked` or `enabled`. Only
  an exact `true` switch turns anything on, and a disabled provider's other
  settings are not even read. A `blocked` provider (switch on, cannot run
  safely) behaves exactly like a disabled one. Four things block it: a missing
  or malformed setting; the owner's `*_FREE_PLAN_CONFIRMED` attestation absent,
  which makes spec 27's "an unverified $0 gate prohibits enabling" executable;
  a non-production `APP_ENV` without `TELEMETRY_ALLOW_NON_PRODUCTION`; and a
  credential of the wrong kind (a PostHog personal key, a Grafana
  service-account token) or a host outside the provider's own (PostHog's two
  ingestion hosts, `*.grafana.net/otlp`).
- **Diagnostics name settings, never values.** A blocked provider produces
  `{ code, setting }` issues and one `telemetry.config.blocked` warning;
  credentials are held as `SecretValue`, which serializes, stringifies and
  inspects as `[REDACTED]`. A secret pasted into the wrong variable is the
  realistic leak, so no issue ever quotes what was in a variable.
- **Server-only.** No telemetry credential is `NEXT_PUBLIC_`. Product events
  from the browser go through a first-party, consent-checked endpoint (Unit
  27.2–27.3), not a browser SDK.
- **No-op everywhere but a deliberately enabled production.** Development,
  preview, unit, integration and E2E runs resolve to no-op adapters; Vitest's
  two configs and the E2E server force every switch in `TELEMETRY_SWITCHES` to
  `false` whatever `.env.local` says, and tests hold those lists to the parser.
  Production's PostHog project therefore never receives preview or test events.
- **Zero requests when off is a tested property**, not an assumption:
  `providers/test-support/outbound-network-guard` refuses `fetch`, `http`,
  `https` and raw sockets for the duration of a test and reports every attempt.
  Each real sender's tests use it. Unit 27.11 also proved it on a real server: the
  whole Playwright suite ran against a production build with every switch off and
  a recorder on every outbound connection the server opened, and none went to
  PostHog or Grafana.
- **Telemetry never decides anything the learner can see.** SRS, lessons,
  progress, authorization and the audit trail stay in Neon; a PostHog or Grafana
  outage, cap or misconfiguration can drop telemetry and nothing else.

### Analytics consent (Unit 27.2)

Whether product analytics may be captured about a learner is decided by the
learner, on the server, and defaults to no. `domains/analytics` owns it.

- **One row, and no row means no.** A learner's choice is a row in
  `user_analytics_consent` (`accepted` or `declined`, the notice version it was
  given under, a revision, and the analytics id). There is no stored "unknown":
  **no row is unknown, and unknown captures nothing.** The choice is account-wide
  and never lives in browser storage, so it holds on every device.
- **A change of notice asks again.** An acceptance carries
  `ANALYTICS_POLICY_VERSION`. Bump the constant when the notice or the wording
  beside the switch changes materially and every earlier acceptance stops
  counting until the learner chooses again; a decline never expires.
- **Saving** is Settings → Privacy (`app/(app)/settings/privacy`): authenticated
  to the session's own account (the action has no way to name another), strictly
  validated, rate limited (`account-settings`), and refused for a sandbox
  persona. An **acceptance must name the revision the page last showed** and is
  answered `STALE_SETTING` if the choice has changed since, so a stale or delayed
  request from another device cannot silently overwrite a newer decision. A
  **withdrawal needs no revision and always applies**, and repeating one changes
  nothing, not even the revision.
- **The analytics id** is random — never derived from the user id or the Clerk
  id — and is created the first time a learner accepts. It is stable across a
  withdrawal and a re-acceptance, never leaves the server through the Settings
  page, and is destroyed with the account by the foreign-key cascade, which is
  what ends the link between an account and anything already sent under it.
  Deleting an account never involves PostHog and cannot be blocked by it.
  **Reset Entire Account** (Danger Zone) clears the choice and the id too — it
  returns the account to a fresh state and removes "every preference", and a
  fresh account has never chosen — so a reset can only withdraw consent, never
  grant it, and a later acceptance starts a new id unlinked from the old one.
- **The capture gate** is `resolveAnalyticsCaptureIdentity(userId)` (Unit 27.3
  calls it at emission time, after commit). It reads the database on every call,
  returns the id only for a current acceptance, and returns nothing for anyone
  else: no choice, a decline, an acceptance under an older notice, a sandbox
  persona, or no such account. Nothing a client sends can say "capture is
  allowed". A withdrawal that has committed is seen by the very next call, on any
  device; an event already accepted for delivery before it committed may still
  arrive, and withdrawing does not erase events already sent.

### Analytics events (Unit 27.3)

How a learner's action becomes a PostHog event, and what stops it becoming a
leak. Nothing in this path runs unless `telemetryConfig.analytics.state` is
`enabled`; otherwise it costs nothing, apart from reporting a `blocked`
configuration once (invariant 71).

- **The catalog is the only list of events** (`analytics-events.ts`): the twelve
  spec 27 §6.1 approved, each with a **strict** property schema. Every property is
  a bounded integer, a fixed enum or a UUID — there is no free-text field, so
  even a secret placed in a listed property fails validation. An off-list
  property invalidates the whole event. The SRS stage is sent as a category
  (`beginner` … `fluent`), never the exact stage. Every event also carries
  `language`, `app_environment`, `event_schema_version` and `source`
  (`server` | `browser_intent`), and nothing else. Seven events are emitted
  (`onboarding_started`/`_completed`, `lesson_started`/`_completed`,
  `review_session_started`, `review_item_completed`, `level_unlocked`); five are
  catalogued with `emitted: false` because the product cannot produce them yet —
  `practice_started`/`_completed` (there are no practice routes),
  `dashboard_widget_added`/`_removed` (nothing persists widget configuration, so
  they carry no widget property) and `review_session_completed` (the server does
  not know when a session ends). No emitter is invented for them.
- **Domain code records; it never sends.** `lesson-completion.ts` and
  `review-completion.ts` call `recordLessonCompleted` / `recordReviewItemCompleted`
  / `recordLevelUnlocked` (`record-event.ts`) **inside the first-execution
  callback of `withIdempotency`**. A record only queues the event in a
  per-request `AsyncLocalStorage` scope (`analytics-event-collector.ts`). Because
  a replay returns the stored result without running that callback, a replay
  queues nothing; because a refused or rolled-back call throws, the queue is
  discarded with it. A level unlock is queued only when the row was newly
  inserted (`unlockLevelReporting`, `ON CONFLICT DO NOTHING … RETURNING`), and
  after the review that earned it.
- **The Server Action opens the scope and emits after the response.**
  `completeLessonAction` and `submitReviewAnswerAction` wrap their domain call in
  `runWithAnalytics({ userId }, …)` (`capture-binding.ts`). When the call has
  returned, the queued events go to Next's `after()` → `emitAnalyticsEvents`
  (`analytics-emitter.ts`): the capture gate is asked **again, now**; each event
  is validated against the catalog; accepted events are captured and delivery is
  awaited (a serverless function can be frozen once the response ends). The
  emitter never throws and never touches the learner's result — a failure ends in
  a warning that names the event and the offending property _paths_, never a
  value or an error's text. Onboarding completion is scheduled by its action only
  when the returned `onboardingCompletedAt` equals that request's own `now`, i.e.
  this request is what completed it.
- **The browser reports only that a session began.** `lesson_started`,
  `review_session_started` and `onboarding_started` are knowable only from the
  page. A server page renders the tiny `AnalyticsIntent` client component — with
  the Server Action passed as a prop — only when analytics is enabled **and** the
  learner currently consents (`shouldReportAnalyticsIntents`); everyone else never
  makes the call. `captureAnalyticsIntentAction` is authenticated, accepts a
  closed union of three shapes (`z.strictObject`; the only datum is the session's
  own UUID), is rate limited (`analytics-intent`, 30 a minute, fails closed),
  takes the account and language from the session, and schedules the event, where
  consent is checked once more. There is no browser SDK, and nothing the client
  sends can name a person, a count, a level or content.
- **The PostHog adapter** (`providers/analytics/posthog.ts`) is a small
  `fetch`-based client, not the vendor SDK: one POST to `{host}/batch/` per
  flush, a 3-second timeout, no retries, at most 50 queued events, no timers. Each
  event is anonymous (`$process_person_profile: false`, `$geoip_disable: true`)
  and carries a UUID derived from the analytics id and the event's dedupe key, so
  a repeated delivery of one logical event can be recognised by PostHog (a
  best-effort aid, not verified against PostHog's behaviour). The token and host
  live in private fields and never appear in a log, a serialization or an error.
- **Delivery is at-most-once and best effort.** An event is captured after the
  work has committed, so a learner's result never depends on analytics, and an
  event that cannot be delivered is lost rather than retried into a storm.

### Observability pipeline (Units 27.5–27.6)

How a request becomes Grafana metrics, sampled traces and sanitized warnings,
and what stops any of it carrying learner data. Everything here is off unless a
Grafana signal is `enabled` (invariant 71); with all three off, `register()`
returns before loading the SDK, no global is registered, Next.js creates no
span, and nothing is sent — checked against a real production server.

- **Two halves, joined by OpenTelemetry's own registry.** Application code
  (`lib/logging`, `lib/observability`, `lib/health`) uses only the
  OpenTelemetry **API**, which is a no-op until something registers an SDK. The
  **SDK and every exporter** live only in `providers/observability`, started once
  by `instrumentation.ts` (`register()`, Node runtime only) through
  `startObservability`. `instrumentation.ts` is bundled apart from the routes it
  observes, so nothing is shared between the halves through module variables:
  the providers are registered globally, and the few shared flags live on
  `globalThis` under registered symbols (`lib/observability/active.ts`). A
  context manager is registered too — without one nothing nests and a log line
  cannot find its span. `startObservability` never throws, is idempotent, and
  builds a provider only for a signal that is `enabled`.
- **Three gates keep Next.js's own spans, and everything on them, out.** Once a
  tracer provider exists Next.js emits spans of its own (a render, every
  `fetch`), and the request root carries the raw URL with its query string. The
  sampler (`sampler.ts`) records **only** the request root (`BaseServer.handleRequest`)
  and the application's own operation spans, and ignores a remote parent's
  sampled flag so a client cannot force a trace with a header; sampling is head
  sampling at `TELEMETRY_TRACE_SAMPLE_RATIO` (5%), and unsampled spans are still
  _recorded_ so request metrics count every request. `span-sanitizer.ts` then
  rebuilds every exported span from an allowlist (method, route _template_,
  status; operation, outcome, error category, request id) — no events, links,
  status message or other attribute. The exporter guards (`exporters.ts`) apply
  the span, metric and log allowlists again at the last step.
- **Metrics are a closed catalog** (`lib/observability/instruments.ts`):
  `http_server_requests_total`, `http_server_request_duration_ms`,
  `review_submission_total`/`_duration_ms`, `lesson_completion_total`,
  `database_operation_duration_ms`, `database_connection_failure_total` and
  `telemetry_export_failure_total`, each with a fixed label set that the SDK also
  enforces as views. Labels come only from `request-labels.ts` (a method from a
  fixed list, a route template cut to three segments with dynamic segments as
  `:param`, a status class) — never a URL, a user, an id or error text.
  `practice_completion_total` is in the spec's catalog but not built: there is no
  practice completion to count. HTTP metrics come from the request root span
  (`request-lifecycle-processor.ts`): a root with no route template is **not
  counted** — Next.js opens one for the proxy's own pass over a request (reporting
  200 whatever the proxy then does) and a request the proxy answers itself (a
  sign-in redirect) never reaches a route, so counting them would double every
  request and invent an `unmatched` 2xx. The health probes are not counted either.
- **`withTrace` is the bridge, not a second tracer.** `lib/logging/operation-telemetry.ts`
  turns a few `withTrace` operations (the table in `lib/observability/operations.ts`:
  `reviews.submitAnswer`, `review.transaction`, `lesson.transaction`,
  `account.delete.finalize`) into one span and, for two of them, one metric
  family; an unlisted operation is invisible to telemetry. While no signal runs
  it returns `fn()` untouched. Its outcomes are `accepted`, `succeeded`,
  `replayed`, `expected_rejected` (a domain error, labelled by its code) and
  `unexpected_failed`; a replay is told from a success by `markOperationCommitted()`,
  called at the same first-execution point as the analytics `record…` calls, so
  retries are never counted as a second success.
- **Logs are a projection, not a stream** (`lib/observability/log-projection.ts`).
  Only warnings and worse are exported. A record starts empty and gains an
  attribute only through a validator that accepts a value of the right _shape_
  (a dotted event constant, a bounded integer, a UUID, a constant-style code) —
  there is no field for a message, a stack, a user id, an email, SQL or a
  learner's text, and a value that fails its validator is dropped, not masked.
  A record carries the trace and span ids of the active span, plus Spec 24's own
  request id, so a failure's log line and its trace are found together.
- **When data is sent** (`export-coordinator.ts`): at the end of every request
  traces and logs are flushed (empty buffers cost nothing), metrics at most every
  30 seconds plus once shortly after the last request, one flush at a time, each
  bounded by timeouts. The request's root span captures the platform's
  `waitUntil` when it starts (Vercel exposes it on a registered global) and uses
  it when the request ends, so the function is held open until delivery; outside
  Vercel the export simply runs. A failed export increments
  `telemetry_export_failure_total` and says nothing — no log, no retry.
- **Cumulative counters, one series set per instance.** Each server instance
  carries its own `service.instance.id`, because serverless instances would
  otherwise overwrite each other's cumulative counts. Active series therefore
  scale with the number of live instances (runbook §12 has the arithmetic).

### Health endpoints (Unit 27.7)

`GET /api/health` and `GET /api/health/ready` are public, never cached
(`Cache-Control: no-store`), and answer with a single status word. **Liveness**
imports neither `lib/env` nor the database layer — a test makes both throw on
import — and rate limits in process memory with a bounded store, so it stays 200
while everything behind the application fails. **Readiness** is 200 only if the
critical settings are present and `select 1` answers within 2.5 seconds; PostHog
and Grafana are not part of it. Both are kept out of Clerk's middleware by
`proxy.ts`'s matcher (a probe that passes through the authentication layer
measures that layer). Their rate-limit policies fail **open**: a limiter outage
must not look like an application outage. A failed readiness check logs
`health.ready.failed` with a fixed reason (`database_unreachable` or
`configuration_missing`); the response body says nothing of which.

### Admin System tab and links out (Unit 27.10)

What an administrator sees of all this, and where it sends them. It is display
only: nothing here changes what telemetry does, and the Audit tab beside it —
the endpoint, the exact timestamp cursors, the filters, the authorization — is
untouched. Audits stay in Neon.

- **The System tab explains the server; it cannot see the vendors.**
  `/admin/logs?tab=system` is rendered on the server from two inputs only:
  `summarizeTelemetryConfig(telemetryConfig)` (each signal's state and the
  _names_ of the settings blocking it, never a value) and the validated links
  below. `components/admin/system/system-status.ts` turns that into one row per
  signal — product analytics, metrics, traces, logs — that reads On, Off or
  Blocked, names the switch, and says in plain words what a block needs;
  `system-status-panel.tsx` draws it. Nothing else is passed in, so a credential
  cannot be shown, and tests render it with credentials in the configuration and
  search the output. The page says outright that it cannot tell whether PostHog
  or Grafana is receiving anything, or how much of a Free allowance is used, and
  points to the vendor's own page for each (spec §11.2: text guidance, no in-app
  meters).
- **Two optional, display-only settings, validated as links**
  (`lib/operational-links.ts`, exported as `operationalLinks` by `lib/env.ts`):
  `GRAFANA_STACK_URL` and `POSTHOG_DASHBOARDS_URL`. A value becomes a link only if
  it is `https`, carries no credentials, port, query or fragment, contains no
  whitespace or control character, and names the vendor's own host —
  `<stack>.grafana.net` (exactly one label) or PostHog Cloud's `us.`, `eu.` or
  `app.posthog.com`. Grafana's pages (`/dashboards`, `/alerting/list`,
  `/alerting/notifications`, `/explore`, the Synthetic Monitoring app) are fixed
  paths appended to the stack's origin, never typed; a PostHog address may not
  name a `shared`, `embedded` or `exporter` route, because those links carry their
  own access token. A rejected setting produces no link and is reported by name
  only. Neither is `NEXT_PUBLIC_`, neither is secret, and neither is fetched: the
  System tab and the Admin menu make no request to either vendor.
- **Every external link opens a new tab, cut off from this one**
  (`components/admin/external-link.tsx`: `target="_blank"`,
  `rel="noopener noreferrer"`, an icon, and an accessible name that ends "(opens
  in a new tab)"). There is no iframe, no embedded dashboard, and no provider key
  in any bundle.
- **Analytics is a link out of the menu, not a page.**
  `getAdminExternalLinks(permissions, operationalLinks)` offers one "Analytics"
  entry — PostHog's dashboards — to someone who `canUseDeveloperTools` (Admin and
  developer, never a writer or a learner), and only when `POSTHOG_DASHBOARDS_URL`
  is valid. It is kept apart from `getAdminNavItems` because it depends on a
  deployment setting and leaves the application; `AdminSidebarNav` and
  `AdminMobileNav` draw it after the page links. Hiding a link is still not
  authorization: the Logs page re-checks `canUseDeveloperTools` and calls
  `forbidden()` for either tab, and the vendors do their own sign-in.
- **No Sentry link.** Sentry is not installed, and the spec offers one only if
  it is configured. Adding it later means a third validated setting, not an
  unchecked one.

---

# Admin Audit Log

Administrative mutations require an audit trail.

Audit events should record:

- Admin/developer actor
- Action type
- Target resource
- Resource ID
- Timestamp
- Relevant before/after metadata
- Reason when required

Examples:

```text
Moved learning item from Level 2 to Level 3
Approved duplicate candidate as homonym
Archived curriculum item
Requested progress reset after curriculum change
```

Audit logs should not store secrets or unnecessary sensitive user content.

---

# Data Safety

## Destructive Operations

Destructive operations require explicit confirmation.

Examples:

- Reset item
- Reset level
- Reset language
- Reset account progress
- Delete account
- Archive/delete curriculum

Large reset operations must be transactional so partial resets do not leave inconsistent state.

## Reset Account vs Delete Account

`Reset account`:

- Preserves authentication/account
- Preserves profile
- Clears applicable learning/progress state as defined by the reset flow

`Delete account`:

- Removes the user's Polyglot application data
- Removes journal entries
- Removes user-owned content as required by deletion policy
- Triggers the appropriate Clerk account deletion workflow

These are distinct operations.

## Backups

Database backups are an architectural requirement for production.

Backup/restore procedures must be tested before relying on production user learning data.

---

# Database Authority

Neon PostgreSQL is the authoritative source for persisted Polyglot learning state.

Client state, browser storage, caches, dashboard projections, analytics, and external providers must never override authoritative database state.

Database constraints should enforce important integrity rules where appropriate in addition to application-level validation.

**Appearance (spec 20) is the one deliberate, spec-sanctioned exception** — theme, color palette, font family, font size, and color-blind assistance are not learning data at all (never affect SRS, review eligibility, curriculum, progress, streak, or authorization), so they live entirely in browser storage (`polyglot:appearance:v1`, `lib/appearance/`) with no database row and no server round-trip. This is a narrow, named carve-out, not a precedent for moving other Settings client-side.

## Appearance Architecture

`lib/appearance/` is the whole system, in three layers:

- `appearance-settings.ts` — pure types, defaults, and a lenient field-by-field parser (an unrecognized/missing field falls back to its own default, not the whole object).
- `appearance-storage.ts` — the localStorage read/write (never throws — private browsing or a corrupt value both fall back to defaults) and `applyAppearanceToDocument`, the _one_ place that ever mutates `document.documentElement`'s `class`/`data-*` attributes.
- `appearance-context.tsx` — a React provider (`AppearanceProvider`, mounted once in `app/layout.tsx`) exposing `useAppearance()` to any client component; every Settings control calls `updateSettings(...)` directly, with no Server Action and no `onSave`/promise round-trip, unlike every database-backed Settings control elsewhere in this app.

`appearance-bootstrap.ts` generates a small inline `<script>` (rendered directly in `<head>`, `app/layout.tsx`) that reads the same storage key and paints the right `class`/`data-*` attributes _before_ the body renders — spec 20's own "Avoid Theme Flash." It necessarily duplicates a sliver of `appearance-settings.ts`'s logic in plain, import-free JS (a bootstrap script can't import modules) and is deliberately lenient — `AppearanceProvider` re-validates properly on mount and corrects anything the bootstrap missed.

Every visual effect is a CSS rule keyed off `document.documentElement`'s state — `.dark`, `[data-palette]`, `[data-font-family]`, `[data-font-scale]` (a root `font-size` percentage, so every existing `rem`-based Tailwind class scales together), `[data-color-blind]` (`app/globals.css`) — never a per-component conditional reading `useAppearance()` to decide its own styling.

---

# Environments

Polyglot runs in three environments. Each is fully isolated: no environment may read or write another environment's data, and production credentials are never present outside production.

| Environment   | Purpose                 | App               | Database                                     | Auth                                | Media                 |
| ------------- | ----------------------- | ----------------- | -------------------------------------------- | ----------------------------------- | --------------------- |
| `development` | Local machine           | `next dev`        | Neon development branch, or local PostgreSQL | Clerk development instance          | R2 development bucket |
| `preview`     | Per-pull-request deploy | Vercel preview    | Ephemeral Neon branch per pull request       | Clerk development instance          | R2 preview bucket     |
| `production`  | Live users              | Vercel production | Neon production branch                       | Clerk development instance (Beta)\* | R2 production bucket  |

\* **Temporary Public Beta exception (spec 23):** Clerk Production requires an owned custom domain, which does not exist yet — the first public Beta runs on the generated `*.vercel.app` production URL. Until a custom domain is acquired, production authentication deliberately uses the Clerk _development_ instance, not Clerk Production. This is a real, tracked gap, not an oversight — do not describe production authentication as fully production-grade while it stands. Resolving it is a fixed, ordered sequence (spec 23's Clerk section): acquire a custom domain → attach it to Vercel → activate Clerk Production → set production Clerk keys → smoke-test signup/signin/signout/account settings → update this table and `progress-tracker.md`. Development test users are never copied into Clerk Production when this happens.

Rules:

- Preview environments are seeded from curriculum fixtures. Production user data is never copied into preview or development.
- Ephemeral Neon branches are created when a pull request opens and deleted when it closes.
- Each environment has its own Sentry environment tag and PostHog project or environment property, so preview noise never contaminates production metrics.
- Environment configuration is resolved through the typed configuration module described in `code-standards.md`. No environment branching on hostname or on `NODE_ENV` inside domain code.
- A single `APP_ENV` value identifies the environment to application code. `NODE_ENV` is not sufficient, because preview and production are both production builds.

## Test and E2E Database Isolation

Local automated testing uses two further Neon branches, both distinct from `development`'s and from each other (spec 22):

| Target          | Env var             | Purpose                                                                                                                   |
| --------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `polyglot-test` | `TEST_DATABASE_URL` | `npm run test:integration` — migrated to schema head, nothing seeded; every test builds the fixture state it needs        |
| `polyglot-e2e`  | `E2E_DATABASE_URL`  | `npm run test:e2e` — reset and seeded with a deterministic `es-MX` fixture curriculum by `npm run e2e:setup` before a run |

`db/test/db-safety-guard.ts` fails closed before any migration, seed, or test run against either: the target env var must exist, must not equal `DATABASE_URL` (or, for the E2E branch, `TEST_DATABASE_URL`), and `APP_ENV` must not be `production`. Neither is ever the real launch curriculum — the E2E fixture is authored through the same `domains/admin` services the real Admin UI uses, but lives entirely on its own branch. CI's ephemeral per-run Neon branch (below) remains the integration story for pull requests; these two are the permanent local-development counterparts.

---

# CI/CD Pipeline

Continuous integration runs on GitHub Actions. Preview deployment runs through Vercel's Git integration. Production deployment also runs through GitHub Actions, not Vercel's Git integration — see ADR-021 for why.

## Pipeline Stages

Every pull request runs the following stages. Later stages do not run if an earlier stage fails.

```text
1. setup        install dependencies from the lockfile (npm ci), restore caches
2. verify       typecheck, lint, format check          (parallel)
3. test         unit and integration tests             (parallel with verify)
4. migrate      apply migrations to an ephemeral database, check for schema drift
5. build        next build                              (after verify/test succeed)
6. preview      Vercel builds the pull request's own preview deployment (Git integration)
7. e2e          Playwright against that preview deployment
8. security     dependency audit, secret scanning, static analysis
9. review       owner approval (CODEOWNERS)
10. merge       squash merge, only once every required check above is green
```

Merging to `main` then runs a separate, one-directional sequence — see Deployment below.

## Workflows

| Workflow                 | Trigger                                                                 | Responsibility                                                                                       |
| ------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `ci.yml`                 | pull request, push to `main`                                            | one job per required check: TypeScript, Lint, Formatting, Unit Tests, Integration Tests, Build       |
| `migrate.yml`            | pull request touching `db/migrations/**`, and manual pre-promotion runs | migration application, drift detection, destructive-change detection                                 |
| `e2e.yml`                | pull request                                                            | waits for the pull request's Vercel Preview, then runs the Playwright critical-path suite against it |
| `security.yml`           | pull request, weekly schedule                                           | dependency audit, secret scanning, static analysis, behind one aggregator required check             |
| `deploy-production.yml`  | push to `main`                                                          | production migration → build → Vercel production deploy → smoke test, in that order                  |
| `.github/dependabot.yml` | weekly schedule                                                         | opens dependency-update pull requests (reviewed, never auto-merged) — not a CI workflow itself       |

No `preview-cleanup.yml`: Neon's native Vercel preview-branching integration and Vercel's own preview-deployment lifecycle already delete a pull request's branch/deployment when it closes (spec 23) — custom cleanup automation would duplicate a provider-native guarantee.

## Required Checks

`main` is protected. Merging requires, each as its own stable, independently-required status check:

- TypeScript, Lint, Formatting (`ci.yml`)
- Unit Tests, Integration Tests (`ci.yml`)
- Build (`ci.yml`)
- Migration Verification (`migrate.yml`, when it runs)
- Critical E2E (`e2e.yml`)
- Dependency / Security Gate (`security.yml`'s aggregator job)
- at least one code-owner approving review once the project has more than one contributor

A required check is only turned on in branch protection after that workflow has run successfully at least once and GitHub recognizes its status name (spec 23) — a newly-added workflow is not required from the moment its YAML is written.

### A bare checkout must pass (2026-10-14)

`ci.yml` was written before it ever ran, and a clean checkout exposed three things a developer's machine hides. Each is fixed where it lives, and each is a rule for what follows:

- **Generated types.** `next-env.d.ts` and `.next/types` (the global `LayoutProps` helper, the image-import types) are git-ignored build output, so a fresh checkout fails `tsc` on them. The TypeScript job — and the `typecheck` script — run `next typegen` first; it needs no build and no environment variables.
- **A hermetic unit suite.** `lib/env.ts` fails fast when a required variable is missing, and Vitest used to find them only in a developer's `.env.local`, so fifteen test files failed to import in CI. `vitest.config.mts` now supplies inert placeholders (a no-op Clerk key, test-only secrets, a database URL that points nowhere) and lets any real value from the shell or a `.env` file win. A unit test never needs a real secret, and one that tried to reach the database would fail rather than reach one.
- **Every required variable in every job that imports `lib/env.ts`.** `REVIEW_STATE_SECRET` was added to the schema (spec 09) and never to the integration and build jobs; both now pass `secrets.CI_REVIEW_STATE_SECRET`, a new repository secret the owner creates beside `CI_LESSON_STATE_SECRET`. Adding a required variable to `lib/env.ts` means adding it to `ci.yml` in the same commit.

Deployment to production is impossible while any required check is failing. This is enforced by branch protection, not by convention.

## Pipeline Requirements

- Use `npm ci`, never `npm install`, in CI. The lockfile is authoritative.
- Cache the npm cache directory, the Next.js build cache, and Playwright browser binaries. Cache keys include the lockfile hash.
- Use concurrency groups keyed by branch, cancelling superseded in-progress runs. `deploy-production.yml` is the deliberate exception — a second push queues behind an in-flight production deploy rather than cancelling it.
- Upload Playwright traces, screenshots, and videos as artifacts on failure only.
- Pull request feedback should complete in under ten minutes. If the suite grows past that, shard it rather than removing coverage.
- CI must never require production credentials. Any job needing a database uses an ephemeral one, except `deploy-production.yml`, which runs only from `main` inside the `production` GitHub Environment.
- Workflows use minimum-scope permissions and pin third-party actions to a commit SHA.

## Deployment

- Trunk-based development. `main` is always deployable.
- Vercel's Git integration builds every pull request as a preview deployment (unchanged) — but is configured to never auto-deploy `main` to production (spec 23's Vercel Deployment Ownership).
- Merging to `main` triggers `deploy-production.yml`, the single authoritative production promotion path: apply production migrations → build the exact merged commit → deploy it to Vercel production → run a non-destructive smoke test. A failed migration stops before any new code deploys; a failed build leaves the previous deployment serving. Neither step ever runs through Vercel's own git-triggered build, which is what guarantees migration-before-deploy ordering can't race.
- Rollback is a Vercel instant rollback to the previous deployment. Database changes are never rolled back this way; see the migration strategy below.

## Preview Database

Each pull request's Neon branch (the ADR-012 table entry above) is created and deleted by Neon's native Vercel preview-branching integration, not custom GitHub Actions automation — the integration names the branch `preview/<git-branch>` and injects its connection string as that specific deployment's own `DATABASE_URL`. `vercel.json`'s `buildCommand` (`scripts/vercel-build.mjs`) checks `VERCEL_ENV`: on `preview` it applies migrations and seeds safe curriculum/test fixtures (`db/seed/preview.ts`, reusing spec 22's E2E fixture set) before `next build`; on `production` it builds only, since `deploy-production.yml` already migrated production before calling into this build. The integration's own parent-branch setting should point at a schema-bearing, non-production branch — the same role `NEON_TEST_PARENT_BRANCH` plays for CI's ephemeral integration-test branches.

## GitHub Environments and Secrets

Two GitHub Environments exist: `preview` and `production`. Production secrets (migration credentials, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `CRON_SECRET`) belong only to the `production` Environment, which only `deploy-production.yml` — triggered solely by a push to `main` — can request. A pull-request-triggered workflow can never resolve a `production`-scoped secret, regardless of who authored the branch, because GitHub Environment protection rules (not the workflow YAML) enforce that boundary.

## Production Terraform State

`infra/terraform/environments/production` (the curriculum-import AWS pipeline promoted to production, spec 19 → spec 23) uses a remote S3 backend with DynamoDB state locking, both created once by `infra/terraform/bootstrap` — a small, deliberately separate, locally-stated configuration whose only job is to create that backend before anything can point at it. Production `.tfstate` is never committed; `infra/terraform/environments/dev` remains local/committed state, a single-operator sandbox exception unrelated to production. A GitHub Actions OIDC role (`infra/terraform/bootstrap`) exists for future CI-driven applies, scoped to exactly the production resources this module creates — nothing in the current workflow set assumes it yet.

---

# Database Migration Strategy

Migrations are the highest-risk routine operation in the system, because they are the one change that cannot be undone by redeploying the previous build.

## Authoring Rules

- All schema changes are generated Drizzle migrations, committed to the repository.
- A migration that has been merged to `main` is immutable. Corrections are made by adding a new migration.
- Migrations run as a discrete, gated pipeline step. They never run on application boot, and never inside a request handler.
- Migrations are applied by the project's own runner (`npm run db:migrate` → `scripts/migrate.ts` → `db/migrate/run-migrations.ts`), not by `drizzle-kit migrate`: one transaction per migration, and a migration containing `CONCURRENTLY` runs outside a transaction. It reads and writes drizzle's own `drizzle.__drizzle_migrations` bookkeeping, so `drizzle-kit generate` and `drizzle-kit check` are unaffected. See ADR-022.
- Every migration must be safe to run while the previous application version is still serving traffic. Deployments are not atomic with migrations, so both versions overlap.

## Forward-Only in Production

Production migrations are forward-only. A mistake is corrected by writing a new compensating migration, not by reversing history.

Local and preview environments may reset freely.

## Expand and Contract

Renames, type changes, and column removals use a three-phase sequence across separate deployments:

```text
1. expand    add the new column or table; write to both; read from the old
2. migrate   backfill existing rows in batches; switch reads to the new
3. contract  stop writing the old; drop it in a later, separate deployment
```

Never combine expand and contract in one deployment. The contract phase requires explicit approval, per the destructive-change rules in `ai-workflow-rules.md`.

## Operational Safety

- Index creation on populated tables uses `CREATE INDEX CONCURRENTLY`, outside a transaction.
- Migrations set a lock timeout so a blocked migration fails fast rather than queueing behind long-running queries and stalling the application.
- Data backfills are batched, resumable, and separate from the schema migration that enables them.
- Adding a `NOT NULL` column to a populated table requires a default or a backfill-then-constrain sequence.

## CI Verification

The migration workflow must:

1. Apply every migration from empty to head against an ephemeral database.
2. Detect schema drift between the Drizzle schema definition and the migration history.
3. Flag destructive statements (`DROP`, `ALTER ... TYPE`, `NOT NULL` on existing columns) for explicit human approval.
4. Apply migrations to a database seeded with fixture data, so backfills are exercised rather than only running against an empty schema.

---

# Idempotency and Exactly-Once Effects

Network retries, double-clicks, and offline resubmissions must never award progress twice. Invariants 9, 16, 20, and 25 depend on this section being implemented.

## Requirement

Every mutation that changes SRS state, awards XP, or consumes a limited resource must accept an idempotency key supplied by the client.

Applies to:

- Review item completion
- Lesson enrollment commit
- XP and points awards
- Test submission
- Journal entry creation
- Media upload finalization

## Mechanism

- The key is a client-generated UUID, unique per logical operation, reused across retries of that same operation.
- The server records the key alongside the user ID, endpoint, and a hash of the request payload, under a unique constraint.
- A replay with a matching key and matching payload returns the original stored result without re-executing the effect.
- A replay with a matching key but a different payload is rejected as a conflict. This catches key reuse bugs rather than silently accepting them.
- The key record is written in the same transaction as the effect. A key stored outside the transaction provides no guarantee.
- Keys expire after a configurable retention window.

Idempotency is a server-side guarantee. Client-side deduplication is a convenience and is never sufficient.

---

# Rate Limiting and Abuse Prevention

The product specification identifies progress farming as a real risk. Rate limiting is the enforcement mechanism and is required in v1.

## Provider Boundary

Rate limiting is accessed through a provider interface in `providers/rate-limit`, consistent with ADR-009. Domain code expresses intent — "this action, for this subject, at this cost" — and never talks to the underlying store directly.

The v1 backing store is **Upstash Redis**, implemented behind that same `providers/rate-limit` boundary (spec 08). Local development and every automated test use a credential-free in-memory implementation of the same interface instead — no test run requires Upstash credentials to exist. Rate-limit state never lives in the application's own PostgreSQL database.

## Required Limits

| Surface                        | Rationale                                         |
| ------------------------------ | ------------------------------------------------- |
| Authentication-adjacent routes | Credential stuffing and enumeration               |
| Review submission              | Progress and XP farming                           |
| Lesson completion              | Progress farming                                  |
| Journal writes                 | Storage abuse                                     |
| Test submission                | Score farming                                     |
| Admin mutations                | Blast-radius containment on a compromised session |
| Media upload                   | Storage and bandwidth cost                        |
| Support and feedback forms     | Spam                                              |
| Demo session creation          | Unauthenticated resource exhaustion               |

## Rules

- Limits are keyed by authenticated user ID where available, falling back to IP address for unauthenticated surfaces.
- Progress-affecting mutations fail closed. If the rate limiter is unavailable, the mutation is rejected rather than allowed through unchecked.
- Read-only surfaces may fail open.
- Exceeding a limit returns the structured `RATE_LIMITED` error with a `Retry-After` value.
- Limit values are configuration, not literals in handlers.
- Edge-level protection through the hosting platform's firewall complements application limits. It does not replace them, because it cannot reason about user identity or business meaning.

---

# Scalability and Performance

## Workload Shape

Polyglot's load is read-heavy and bursty. Dashboards and curriculum pages dominate reads. Writes arrive in concentrated bursts during review sessions, where one user may submit dozens of mutations in a few minutes.

This shape means the review-due query and the review-submit transaction are the two paths that matter. Optimize those; treat the rest as ordinary.

## Database Access

- Serverless functions must not hold long-lived connection pools. Use the Neon serverless driver for request-scoped access, and a pooled connection string only for long-running work such as migrations and imports.
- Select explicit columns. `SELECT *` is prohibited in application queries.
- N+1 query patterns are prohibited. Batch related lookups.
- Every list endpoint is paginated. Keyset (cursor) pagination is required for tables that grow without bound — review history, journal entries, audit logs, admin content lists. Offset pagination is acceptable only for small bounded sets.
- Any query filtered or sorted on a column without a supporting index requires an index in the same migration that introduces the query.

## Required Indexes

At minimum, indexes must support:

- The due-review query, filtered by user, language, and next-review timestamp.
- The level-unlock aggregate, counting items at or above a stage within a level.
- The leech window, retrieving an item's most recent review outcomes.
- Admin content search and listing.
- Foreign keys used in joins.

The due-review query runs on nearly every authenticated page load. It is the single query most worth keeping fast.

## Read Models

Dashboard forecasts, streaks, and aggregate counters may be maintained as derived read models rather than recomputed from full history on each request.

Rules for any read model:

- It is derived, never authoritative.
- It can be fully recomputed from source data by a documented procedure.
- It is updated in the same transaction as its source change, or explicitly marked as eventually consistent in the UI.
- It is never used to authorize an action or to decide review eligibility.

## Performance Budgets

| Metric                         | Target       |
| ------------------------------ | ------------ |
| Review submission, server p95  | under 300 ms |
| Due-review query, p95          | under 100 ms |
| Dashboard load, server p95     | under 500 ms |
| Largest Contentful Paint, p75  | under 2.5 s  |
| Interaction to Next Paint, p75 | under 200 ms |
| Database queries per request   | under 10     |

Budgets are targets, not gates, until measurement exists. Once measurement exists, a regression past budget is a defect.

## Scaling Triggers

Do not build for scale that has not arrived. Introduce the following only when the corresponding trigger fires:

| Trigger                                        | Response                                             |
| ---------------------------------------------- | ---------------------------------------------------- |
| A workload exceeds request-handler time limits | Introduce a background queue boundary (ADR-010)      |
| Read load saturates the primary database       | Add a read replica for analytics and dashboard reads |
| Cache invalidation becomes cross-instance      | Introduce a shared cache tier                        |
| A second client, such as mobile, ships         | Formalize the versioned public API surface           |
| One domain's scaling profile diverges sharply  | Extract that domain, per ADR-001                     |

---

# Availability and Service Levels

## Health Endpoints

- `/api/health` — liveness. Returns success if the process is serving. No dependency checks. Used by uptime monitoring.
- `/api/health/ready` — readiness. Verifies database connectivity and critical provider configuration. Used by deployment verification.

Health endpoints must not require authentication, must not expose version details, connection strings, or dependency internals, and must be rate limited.

Implemented in spec 27 Unit 27.7 — see "Health endpoints (Unit 27.7)" under Telemetry Configuration. The external five-minute check that calls `/api/health` is created by the owner in Grafana Synthetic Monitoring (`infra/telemetry/README.md`).

## Service Level Objectives

Beta targets:

| Objective                      | Target                           |
| ------------------------------ | -------------------------------- |
| Application availability       | 99.5% monthly                    |
| Review submission success rate | 99.9% of well-formed submissions |
| Unhandled error rate           | under 0.1% of requests           |

These are commitments to the user's learning progress, not vanity metrics. A failed review submission that silently loses progress is the most damaging failure mode in the product.

## Graceful Degradation

Dependency failures must degrade rather than cascade:

| Dependency      | Behavior when unavailable                                                                |
| --------------- | ---------------------------------------------------------------------------------------- |
| PostHog         | Analytics silently dropped; application unaffected                                       |
| Sentry          | Errors logged locally; application unaffected                                            |
| R2              | Audio unavailable with a clear message; text learning continues                          |
| Speech provider | Speaking practice unavailable; other practice continues                                  |
| Neon            | Application is unavailable; fail loudly rather than serving stale or fabricated progress |

Analytics and monitoring outages must never break a learning session.

---

# Disaster Recovery

## Objectives

| Metric                   | Beta     | Production |
| ------------------------ | -------- | ---------- |
| Recovery Point Objective | 24 hours | 1 hour     |
| Recovery Time Objective  | 8 hours  | 4 hours    |

## Coverage

- Database recovery uses Neon's automated backups in beta and point-in-time recovery in production.
- **Database backups do not cover R2.** Object storage requires its own versioning and a scheduled mirror to a separate bucket or account. This is the most commonly missed piece of a backup strategy and must be implemented before production launch.
- A restore is not a backup until it has been tested. Perform a documented restore drill into a scratch environment on a defined cadence, and record the result.

## Runbook Requirements

A written recovery runbook must exist before production launch, covering: how to restore the database to a point in time, how to restore media, how to verify integrity after restore, and who is notified.

---

# Release Management

- Trunk-based development with short-lived branches.
- Conventional commit messages, so history is machine-readable and changelog generation is possible later.
- Risky domain changes ship behind a feature flag, evaluated server-side. Flags are short-lived and removed once a change is proven; a permanent flag is a configuration value and belongs in configuration.
- Rollback for application code is an instant redeploy of the previous build. Rollback for schema is a new forward migration.
- Incidents affecting learning progress or authentication take priority over feature work.

---

# Supply Chain and Platform Security

Extends the existing validation, authorization, and error-model sections.

- The lockfile is committed and authoritative. CI installs with `npm ci`.
- Automated dependency update pull requests run on a weekly schedule, reviewed rather than auto-merged.
- CI fails on high or critical severity advisories.
- Secret scanning and static analysis run on every pull request.
- Response security headers are set, including a Content Security Policy, HSTS, `X-Content-Type-Options`, and a restrictive `Referrer-Policy`.
- Inbound webhooks verify their signature before any processing. An unverified webhook is an unauthenticated request from the public internet.
- Route handlers using cookie-based authentication require CSRF protection. Server Actions carry framework-level protection and do not.
- CI verifies that no server-only secret is exposed through a `NEXT_PUBLIC_` variable.
- Third-party GitHub Actions are pinned to a commit SHA, not a mutable tag.

---

# Cost Posture

The stack is chosen to run on free tiers during beta. Cost is a design constraint, not an afterthought.

- Track usage against free-tier ceilings for the database, hosting, authentication, and object storage.
- Define an upgrade trigger for each, so a limit is reached deliberately rather than discovered through an outage.
- Media is the most likely first cost driver. Audio assets must be compressed appropriately and served with long cache lifetimes.
- Preview environments are ephemeral specifically to avoid accumulating idle paid resources.

---

# Critical Invariants

The codebase must never violate the following rules:

1. A published curriculum item has a stable permanent identity.
2. Moving or editing an item does not silently create a replacement identity.
3. Official curriculum content and user progress are stored separately.
4. User A cannot read or mutate User B's private learning data.
5. Progress for one language cannot modify another language's progress.
6. SRS state changes only through centralized SRS domain logic.
7. Frontend code never calculates authoritative SRS stages or next-review timestamps.
8. Browser time is never authoritative for review eligibility.
9. A due review cannot advance twice because of duplicate/concurrent submissions.
10. A failed completed-item review transaction leaves that item's previous SRS state unchanged.
11. Completed review items may persist even when the overall review session is abandoned.
12. A half-completed bidirectional review item cannot change SRS state.
13. Merely viewing lesson content never creates SRS progress.
14. Exiting or refreshing an unfinished lesson discards that lesson session.
15. Lesson items enter SRS only after the entire lesson comprehension quiz is completed.
16. A failed final lesson-enrollment transaction must not enroll only part of the lesson batch.
17. Supplemental practice cannot accidentally mutate core SRS state.
18. Admin curriculum edits cannot silently destroy existing user progress.
19. Archived curriculum remains referenceable by historical/current user progress.
20. ~~CSV import commits cannot leave a partially committed accepted batch after transactional failure.~~ Removed 2026-09-05 — CSV import was descoped; numbering kept stable rather than renumbering every invariant below it.
21. Deck-only/custom progress cannot advance official curriculum progress.
22. Demo state cannot modify authenticated learner progress.
23. Sandbox state cannot modify production learner progress.
24. Every server-side mutation validates authentication where required, authorization, ownership, and input.
25. Users cannot arbitrarily assign themselves SRS stages, review times, XP, levels, or unlocks.
26. Business rules belong in domain/application modules rather than being duplicated across UI/routes.
27. Neon PostgreSQL is authoritative for persisted learning state.
28. Critical unlock rules are configuration/data-driven wherever practical.
29. Future languages must not require adding Spanish-specific columns throughout unrelated core tables.
30. Meaningful language distinctions such as accents/diacritics must not be erased by duplicate normalization.
31. Permanent speech recordings are never created from speaking practice.
32. Sensitive learning content is not intentionally sent to Sentry or PostHog.
33. Admin authorization is rechecked server-side for every administrative mutation.
34. Earned curriculum unlocks remain unlocked even if earlier SRS items later fall below the unlock threshold.
35. AI features may consume approved learning context in the future but may not directly mutate official curriculum without an explicit administrative workflow.
36. A progress-affecting mutation replayed with the same idempotency key produces its effect exactly once.
37. Migrations never run at application boot or inside a request handler.
38. A migration merged to `main` is immutable; corrections are new migrations.
39. Every deployed migration is safe against the previously deployed application version.
40. Production credentials, data, and secrets never exist in development or preview environments.
41. Production deployment is impossible while a required CI check is failing.
42. Progress-affecting mutations fail closed when the rate limiter is unavailable.
43. Derived read models are never authoritative and never used to authorize an action or decide review eligibility.
44. Analytics or monitoring provider failure never breaks a learning session.
45. Database backups do not cover object storage; media has its own independent backup path.
46. A backup is not considered valid until a restore has been tested and recorded.
47. Health endpoints expose no version, dependency, or configuration detail.
48. Inbound webhooks verify their signature before any processing occurs.
49. Learner-facing curriculum reads return published content only. Seeing unpublished or archived curriculum requires an explicit, administrative opt-in at the call site.
50. Archiving curriculum withdraws it from browsing and from new lesson eligibility. It never deletes or resets existing learner progress, and never stops an already-enrolled item from being reviewed.
51. Curriculum shape is configured per level. The documented 48/4/12 figures are defaults, not schema assumptions; a level may set its own targets, and publishing still fails when they are unmet.
52. Simulated time is scoped to a single sandbox persona. Real server time, real learners, and other sandboxes are never affected, and an offset on a non-sandbox user is unrepresentable at the database level.
53. Viewing the application as another user is possible only for a sandbox persona owned by the authenticated administrator, is re-proved against the database on every request, expires on its own, and is visibly indicated on every authenticated page while active.
54. A dictionary import never writes a curriculum, progress, or SRS table. Its only point of contact with curriculum is a mapping row that points at a vocabulary item.
55. Lexical normalization never removes accents or diacritics. `el`/`él`, `tu`/`tú`, `si`/`sí`, and `como`/`cómo` remain distinct terms at every layer.
56. A vocabulary item is auto-matched to a dictionary entry only when exactly one clear candidate survives. Ambiguity is escalated for administrative review, never resolved by guessing.
57. Once an administrator explicitly maps a vocabulary item to a dictionary entry, no automatic process may repoint it. Only another explicit administrative act can.
58. Dictionary senses, forms, and relations are never deleted on reimport. A record that disappears upstream is marked missing, and any selection that depended on it is escalated for review rather than silently replaced.
59. Absence from a regional word list is recorded as evidence of absence, never as proof that a form is invalid in that region.
60. Importing the same completed source snapshot at the same scope again produces no new lexical records.
61. Raw imported source objects are never exposed to learners and never parsed on a normal page load.
62. Dictionary source locations are configured server-side. No administrative interface may supply an arbitrary file path or remote fetch URL.
63. `TEST_DATABASE_URL` and `E2E_DATABASE_URL` are never equal to `DATABASE_URL`, to each other, or reachable when `APP_ENV` is production — enforced by a fail-closed guard, not by convention.
64. The committed E2E suite never authors, edits, or publishes the real launch curriculum; its curriculum fixture lives entirely on the `polyglot-e2e` branch.
65. A curriculum key, once assigned, never changes for the life of the row it identifies — moving, editing, or publishing a Level/group/learning item never regenerates or reassigns its `curriculum_key`.
66. No product-analytics event is captured about a learner unless a current acceptance is stored on the server at the moment of capture. Never having chosen, declining, an acceptance under an older notice, being a sandbox persona, and a client-supplied claim of consent all mean no. (Spec 27)
67. A stale or replayed request cannot grant analytics consent: an acceptance must name the revision it was based on, while a withdrawal always applies. (Spec 27)
68. A product-analytics event is queued only by the first-execution callback of an idempotent transaction and is sent only after the call has returned: a replay, a refusal and a rollback emit nothing, and nothing is sent from inside a transaction. (Spec 27)
69. Every product-analytics event is validated against the strict event catalog at the moment it is sent. An off-list or out-of-bounds property drops the whole event, and no log line, error or warning names a property value. (Spec 27)
70. What the browser may tell the server about analytics is a closed list of three "a session started" reports; the server takes the account and language from the session and decides consent itself. (Spec 27)
71. While product analytics is not `enabled`, its code paths do no work — no collection scope, no consent read, no scheduled task, no outbound request — beyond reporting a `blocked` configuration once per server instance. (Spec 27)
72. Nothing is exported to Grafana unless it passed an allowlist built from fixed vocabularies: a metric carries only the labels its instrument names, a span only the attributes in `span-sanitizer.ts`, a log record only the attributes in `log-projection.ts`, each through a validator for its shape. No URL, query string, user id, email, message, stack trace, SQL or learner content can be a label, an attribute or a body — and the check runs again in the exporter. (Spec 27)
73. While no Grafana signal is `enabled`, application code does exactly what it did before spec 27: `withTrace` returns its callback untouched, the logger exports nothing, no span is created and no request is sent. (Spec 27)
74. A request is counted once, by its route's own span: a request root with no route template (the proxy's pass over a request, or a request the proxy answered) and the health probes are never counted. (Spec 27)
75. A replay of committed work is never counted as a second success: telemetry learns a call committed new work only from `markOperationCommitted()`, which only the first execution of an idempotent transaction reaches. (Spec 27)
76. A failure of telemetry — an exporter, a collector, a tracer, a flush — never reaches the code it describes: it is counted and, at most, reported by a fixed word; it cannot throw into a request, delay a learner's response, or log about itself. (Spec 27)
77. The liveness probe depends on nothing that can be down: it loads neither the environment nor the database layer and uses no network. The readiness probe fails open on its own rate limiter and closed on the database, and neither reports which dependency failed. (Spec 27)
78. An external link in the Admin console is built only from a validated deployment setting — `https`, the vendor's own host, nothing else in the address, no token-bearing route — opens in a new tab with `rel="noopener noreferrer"`, is offered only to someone who may use developer tools, and is never an iframe. The System tab shows the state of a telemetry setting and its name, never its value. (Spec 27)

---

# Architecture Decisions

## ADR-001 — Modular Monolith

**Decision:** Use one Next.js application and one primary PostgreSQL database with strict domain boundaries.

**Why:** This minimizes deployment complexity while preserving a clean path to future mobile clients, APIs, or extracted services.

## ADR-002 — Drizzle + Neon

**Decision:** Use Drizzle ORM with Neon PostgreSQL.

**Why:** Keep relational learning state explicit and strongly typed while retaining direct control over PostgreSQL data modeling and transactions.

## ADR-003 — Centralized Learning Domain Logic

**Decision:** SRS, curriculum gating, lessons, progress, and unlock rules must live in domain/application services.

**Why:** These rules are high-risk product logic and must have one authoritative implementation.

## ADR-004 — UTC Authoritative Time

**Decision:** Persist absolute timestamps in UTC and use server time for review eligibility.

**Why:** Prevent client-clock manipulation and make review behavior consistent across timezones.

## ADR-005 — R2 for Persistent Media

**Decision:** Store permanent learning media in Cloudflare R2 and metadata in PostgreSQL.

**Why:** Keep binary media separate from relational application data.

## ADR-006 — Ephemeral Lessons

**Decision:** Unfinished lessons are not recoverable and do not persist across refresh, navigation, or browser closure.

**Why:** The product considers lesson completion to occur only after the full comprehension quiz succeeds.

## ADR-007 — Atomic Review Item Completion

**Decision:** Persist each fully completed review item independently and transactionally.

**Why:** Users retain completed progress when abandoning a review session while half-finished items remain unchanged.

## ADR-008 — Data-Driven Unlocks

**Decision:** Level, practice, and test unlock requirements are configuration/data-driven.

**Why:** Curriculum rules must be adjustable by administrators without scattering conditions throughout the codebase.

## ADR-009 — Provider Boundaries

**Decision:** External capabilities such as speech, storage, analytics, and monitoring are accessed through provider boundaries where practical.

**Why:** Providers can change without rewriting learning-domain behavior.

## ADR-010 — No Dedicated Background Queue in v1

**Decision:** Do not introduce a background-job system until a real workload requires one.

**Why:** Reviews are timestamp-driven and current v1 workflows do not justify queue infrastructure.

## ADR-011 — GitHub Actions for CI, Vercel for CD

**Decision:** Continuous integration runs in GitHub Actions. Deployment runs through Vercel's Git integration, gated on required GitHub status checks.

**Why:** Keeps the gate that decides whether code is safe in the same place as the code and its review, while leaving build and deploy to the platform already hosting the application.

**Refined by ADR-021:** this still holds for preview deployments; production deployment moved to a GitHub Actions workflow so migration ordering could be guaranteed, not left to Vercel's build timing.

## ADR-012 — Ephemeral Preview Databases

**Decision:** Each pull request gets its own database branch, created on open and deleted on close, seeded from curriculum fixtures.

**Why:** Migrations and destructive changes must be exercised against a real database before reaching production, without any pathway from production data into a preview environment.

## ADR-013 — Forward-Only Production Migrations

**Decision:** Production schema changes are never reversed. Mistakes are corrected by a new compensating migration, and renames or removals use expand-and-contract across separate deployments.

**Why:** Down-migrations are rarely tested and frequently destructive. Requiring a forward fix keeps the recovery path the same one exercised on every normal deploy.

## ADR-014 — Server-Enforced Idempotency

**Decision:** Every progress-affecting mutation accepts a client-supplied idempotency key, recorded transactionally with its effect.

**Why:** Retries and duplicate submissions are normal on mobile networks. Exactly-once progress is a product guarantee and cannot be delegated to the client.

## ADR-015 — Rate Limiting Behind a Provider Interface

**Decision:** Rate limiting is required in v1 and is accessed through a provider boundary, with the concrete store treated as a replaceable implementation detail.

**Why:** Progress farming is an identified product risk, and the appropriate store changes with scale. Domain code should not need to know which one is in use.

## ADR-016 — Budgets Over Speculative Optimization

**Decision:** Define explicit performance budgets and named scaling triggers rather than building for anticipated scale.

**Why:** The workload is known to be read-heavy with bursty writes. Two paths matter, and the rest should stay simple until measurement says otherwise.

## ADR-017 — Stateless Signed Lesson Sessions

**Decision:** Unfinished lesson state is carried through a server-signed
ephemeral lesson-state token rather than persisted in a lesson-session
database table.

Each authoritative lesson interaction validates the token and returns an
updated signed state. Quiz answers are evaluated server-side. Final SRS
enrollment requires a valid completed lesson state plus fresh server-side
eligibility and curriculum revalidation.

**Why:** This preserves Polyglot's intentional ephemeral-lesson model while
preventing the client from falsely claiming that a comprehension quiz was
completed. It avoids persistent unfinished-session infrastructure while
keeping lesson completion authoritative and verifiable.

**Relationship to existing decisions:** Implements ADR-006's ephemeral-lesson
model. Depends on ADR-014 for exactly-once enrollment and ADR-015 for the
rate-limit boundary. The token is an integrity mechanism only; the database
remains authoritative per the database-authority rule.

---

## ADR-018 — Progress Rows Exist Only After Enrollment

**Decision:** `user_item_progress` has no row for a learning item until the
learner actually enrolls in it. There is no "unlocked but not learned"
progress row with a null SRS stage — `srs_stage` is `NOT NULL`. Whether an
item is merely unlocked (available to appear in a lesson) is tracked
entirely separately, in `user_level_progress`, which is level-scoped, not
item-scoped.

**Why:** Blurring "unlocked" and "learned" into one nullable-stage row on
every curriculum item a user could ever see would require a row per
user-per-item at unlock time, most of which would never be touched, and
would make "has this item been learned" ambiguous between "no row" and "row
with a null stage." Two separate, narrower tables keep each one's rows
meaningful: a `user_item_progress` row always means "this learner has
studied this item at least once," and a `user_level_progress` row always
means "this level is available to this learner," independent of how much of
it they've actually done.

**Relationship to existing decisions:** Implements ADR-008's data-driven
unlocks — the unlock state this establishes is exactly what that decision's
threshold logic reads.

---

## ADR-019 — Denormalized `language_id` on `user_item_progress`

**Decision:** `user_item_progress.language_id` duplicates data already
reachable through `learning_items.language_id`. A composite foreign key on
`(learning_item_id, language_id)` referencing `learning_items(id,
language_id)` makes a progress row whose `language_id` disagrees with its
own learning item's structurally impossible — the denormalization can never
silently drift from the truth.

**Why:** The due-review query — every item due for review, for one user, in
one language — is the single most frequent progress read and needs a
composite index on `(user_id, language_id, next_review_at)`. An index can't
span a join, so without this column the query would need to join through
`learning_items` on every review-queue load. Trading one duplicated column,
made safe by a composite foreign key, for an indexable hot-path query is a
better tradeoff than joining on every read.

**Relationship to existing decisions:** Depends on ADR-002's choice of
Postgres, whose composite foreign keys make this safe; a database without
them would make this denormalization a real correctness risk instead of a
constrained one.

---

## ADR-020 — Developer Sandbox Isolated at the User Boundary

**Decision:** The admin/developer sandbox is not a flag on progress rows. It
is a normal user row (`users.is_sandbox`, `users.sandbox_owner_user_id`,
`clerk_user_id` left null) owned by a real developer account, enforced by a
check constraint requiring the owner column exactly when the flag is set.
Every progress, note, synonym, and unlock row already hangs off `user_id`,
so a sandbox user inherits complete isolation from constraints that already
exist — no progress table needed a schema change.

**Why:** The alternative — a per-row `is_sandbox` flag on every progress
table — means every query everywhere must remember to filter it, and one
forgotten filter corrupts real learner data or leaks it into an aggregate. A
separate PostgreSQL schema for sandbox data would duplicate the entire
migration history. Routing sandbox state through an ordinary, isolated user
row costs two columns and one constraint instead.

**Relationship to existing decisions:** Composes with ADR-002's Postgres
foreign-key/constraint machinery the same way ADR-019 does. Normal learner
queries, aggregates, and dashboard data must still explicitly exclude users
where `is_sandbox` is true — this decision makes that the only place
isolation needs enforcing, not a guarantee that no code will ever forget to.

---

## ADR-021 — GitHub Actions, Not Vercel Git Integration, Owns Production Deployment

**Decision:** Vercel's Git integration continues to build every pull request
as a preview deployment, but is configured to never auto-deploy `main` to
production. Production deployment instead runs through
`deploy-production.yml`, which applies production migrations, builds the
exact merged commit, deploys it to Vercel production via the Vercel CLI, and
runs a smoke test — in that fixed order.

**Why:** ADR-011 originally left continuous deployment to "Vercel's Git
integration, gated on required GitHub status checks." That gate stops a bad
commit from reaching `main`, but does nothing to order what happens _after_
a good commit lands: Vercel's own git-triggered build has no way to know a
production migration needs to run first, so it could race one — exactly the
case ADR-013's forward-only migrations and the Expand/Migrate/Contract
sequence assume never happens. Spec 23 makes this ordering an explicit,
code-owned pipeline step instead of an implicit assumption about deployment
timing.

**Relationship to existing decisions:** Refines ADR-011 rather than
replacing it — CI ownership by GitHub Actions is unchanged, and preview
deployment still uses Vercel's Git integration exactly as before. Composes
with ADR-012 (preview databases) and ADR-013 (forward-only migrations): this
ADR is what makes ADR-013's ordering assumption actually true in production,
not just documented.

## ADR-022 — A Project-Owned Migration Runner Replaces `drizzle-kit migrate`

**Decision:** `npm run db:migrate` runs `db/migrate/run-migrations.ts`
(through `scripts/migrate.ts`) instead of `drizzle-kit migrate`. It applies
each pending migration in its own transaction, runs a migration that
contains `CONCURRENTLY` outside a transaction, and reports the failing
migration, statement, SQLSTATE and server detail in plain text. The same
runner is used by `scripts/e2e-reset.ts` and the integration suite's global
setup. It keeps drizzle's bookkeeping contract exactly — the
`drizzle.__drizzle_migrations` table, the sha256 `hash`, `created_at` = the
journal entry's `when`, and "apply everything newer than the latest
`created_at`" — and reuses drizzle's own `readMigrationFiles`.

**Why:** `drizzle-kit migrate` (and `drizzle-orm`'s `migrate()`) wrap every
pending migration into one shared transaction. That cannot build this
schema from an empty database: migration 0043's
`CREATE UNIQUE INDEX CONCURRENTLY` is illegal inside a transaction block
(SQLSTATE 25001). Every environment migrated incrementally escaped it, so it
stayed latent until the first from-empty run — the first production deploy
(2026-10-07), where it also surfaced as an unreadable spinner in the CI log.
`e2e:setup` and `migrate.yml`'s empty-to-head check had the same defect. A
second latent hazard of one shared transaction — using an enum value added
by `ALTER TYPE ... ADD VALUE` in the same transaction as the addition
(SQLSTATE 55P04) — is also removed.

**Relationship to existing decisions:** Composes with ADR-013 (forward-only
migrations): the runner never rolls a committed migration back, and a failed
migration rolls back only itself, leaving earlier migrations applied so a
re-run resumes. Refines the Expand/Migrate/Contract rule that a concurrent
index sits in its own migration. Supersedes the `db:migrate-concurrent` side
channel (kept, harmless, because it records the same bookkeeping rows).
**Trade-offs, deliberately not changed here:** no advisory lock (concurrent
runs are prevented by the deploy workflow's concurrency group, as before) and
no `lock_timeout` (parity with the previous behaviour); a `CONCURRENTLY`
migration is not atomic, so a failure partway can leave an INVALID index to
drop before re-running.

## ADR-023 — Curriculum Snapshots Seed Production's First Level (Owner Override of the Admin-Import Path)

**Decision:** `npm run curriculum:snapshot-export` writes one published level
of one language from a source database to a JSON file, and
`npm run curriculum:snapshot-load` inserts it into a target database in one
transaction (`db/snapshot/curriculum-snapshot.ts`). It carries the level, its
published themes and items with their detail rows, accepted answers, grammar
lesson blocks, sentences and sentence links — preserving ids and permanent
`curriculum_key`s — and creates the language row by `code` if missing,
rewriting `language_id` to the target's. It never carries anything
user-linked, audit events, import bookkeeping, dictionary data, unpublished
rows, or other levels/languages, and rejects any row with a user-reference
column. The loader only seeds a language that has no curriculum; a re-run of
the same snapshot is a no-op; anything else is refused. `--dry-run` rolls
back after verifying.

**Why:** Spec 23 plans production as "empty database, then curriculum through
the Admin import workflow." That plan cannot start: `provisionUser` requires
the default language and a Level 1 row to exist before it creates any user,
so the first user — the one who would become admin and run the import —
cannot be created (found 2026-10-08 by a live production sign-up test;
`PROVISIONING_FAILED`). The committed Level 1 CSV is stale relative to the
owner's published dev content, and the canonical CSV export does not carry
grammar lesson blocks or sentences, so a CSV round trip could not reproduce
the level. A snapshot is exact (verified by re-exporting the loaded copy and
comparing every table).

**Trade-off, chosen deliberately by the owner:** this bypasses the Admin
review/publish step and its audit trail — spec 23's "curriculum is imported
afterward through the real admin workflow" and "do not publish automatically"
— for this one-time bootstrap. It is not a general sync mechanism, it does not
bring dictionary data (`lexicon:import` is a separate step), and snapshot
files are gitignored (`content/snapshots/`) because the repository is public.

**Relationship to existing decisions:** Composes with ADR-022 (the loader
requires the target to be migrated at least as far as the source) and with
ADR-013 (forward-only data: it never overwrites or deletes). Does not change
`provisionUser`'s invariants.

---

# Parameters That Must Remain Configurable

The following values must not be silently invented or duplicated in code:

- SRS Strictness demotion levels (spec 20)
- Minimum SRS stage after penalties
- Review stage intervals per SRS Interval mode (spec 20)
- Early-level accelerated SRS intervals
- Level-unlock ratio
- Level-unlock target stage
- Lesson batch-size limits
- Practice advancement thresholds
- Practice unlock levels
- Test unlock requirements
- XP awards
- Rank thresholds
- Ghost SRS intervals (spec 20)
- Leech thresholds
- Access-tier rules
- Rate limit thresholds and windows per surface
- Idempotency key retention window
- Cache time-to-live values per cache tag
- Performance budget thresholds
- Free-tier usage alert thresholds

If one of these values has not yet been explicitly defined, implementation should treat it as an unresolved product configuration rather than choosing an arbitrary value.
