# Polyglot Feature Spec — Grammar Practice & Verb Conjugation

## 1. Objective

Implement a complete Grammar Practice experience within Polyglot, initially focused on Spanish verb conjugations.

The feature should teach learners how to conjugate verbs, reinforce their ability to recall conjugated forms, and gradually develop their ability to apply those conjugations in increasingly complex sentences.

Grammar Practice must function as an independent learning and spaced repetition system that complements Polyglot's existing vocabulary and grammar curriculum without modifying core SRS progress.

The experience must feel like a natural extension of Polyglot, not a separate application or a redesign of existing learning interfaces.

---

## 2. Mandatory Implementation Instructions

Before beginning implementation, read and follow all six authoritative Polyglot context files:

- `project-overview.md`
- `architecture.md`
- `code-standards.md`
- `ui-context.md`
- `ai-workflow-rules.md`
- `progress-tracker.md`

Inspect the relevant existing implementation before proposing architectural or technical changes.

### Strict Requirements

- Follow this specification and the existing context files exactly.
- Do not hallucinate existing functionality, components, database fields, services, APIs, curriculum content, or previously established requirements.
- Do not silently invent missing product behavior.
- Do not interpret an unspecified requirement as permission to make a new product decision.
- Do not introduce unnecessary architectural changes, dependencies, abstractions, or duplicate systems.
- Reuse existing components, utilities, domain services, and design patterns wherever appropriate.
- Preserve all previously working functionality.
- Do not hardcode sample curriculum content into production components.
- Do not claim implementation or verification is complete unless it has actually been completed.
- Do not silently omit requirements to simplify implementation.

### Handling Ambiguity

When encountering an ambiguous, incomplete, or conflicting requirement:

1. Check this specification.
2. Check the authoritative context files.
3. Inspect the relevant existing implementation.
4. Determine whether the answer is already established.
5. If not, explain the ambiguity, its consequences, the available options, and the recommended approach.
6. Obtain user approval before implementing behavior that depends on the unresolved decision.

If an ambiguity does not block the current implementation unit, document it in `progress-tracker.md` and continue only with the unambiguous portion.

Ordinary low-risk implementation decisions that are already implied by the existing architecture do not require additional approval.

The unresolved decisions at the end of this specification must not be treated as approved requirements.

---

## 3. Scope

### In Scope

- Grammar Practice unlock system
- Individual verb eligibility
- Conjugation tense eligibility
- Grammar Practice setup page
- Regular conjugation lessons
- Irregular conjugation lessons
- Lesson replay
- Lesson comprehension quizzes
- Conjugation chart exercises
- Simple sentence exercises
- Complex sentence exercises
- Independent conjugation SRS
- Post-mastery unlimited practice
- Session summaries
- Persistent conjugation progress and statistics
- XP integration
- Vocabulary item page integration
- Settings reset integration
- Administrative conjugation content management
- Responsive and accessible UI

### Out of Scope

- AI-generated official curriculum content
- AI-powered sentence grading
- Conversational AI tutoring
- Changes to the existing core vocabulary or grammar SRS systems
- Redesigning the Practice hub
- Implementing unrelated practice modes
- Publishing advanced conjugation tenses before their curriculum requirements and supporting content are established

The initial implementation must support Mexican Spanish (`es-MX`) without teaching `vosotros`.

The underlying architecture must remain extensible to additional languages and conjugation systems.

---

## 4. User Flow

The primary flow is:

```text
Practice Hub
    |
Grammar Practice Setup
    |
Grammar Practice Session
    |
Session Summary
    |
    +-- Return to Practice
    +-- Return to Dashboard
    +-- Return to Setup
```

The existing Grammar / Verb Conjugations card on the Practice hub becomes the entry point.

Once the feature is implemented, replace its existing Coming Soon behavior with the appropriate locked or unlocked state.

Setup and summary pages should follow established Polyglot page conventions.

Active lessons, quizzes, and practice exercises should use the existing full-focus learning layout.

---

## 5. Unlock System

### 5.1 Grammar Practice Unlock

Grammar Practice becomes available when the learner has reached core vocabulary SRS stage Familiar 1 or higher with at least seven distinct verbs.

Before unlocking, the Practice hub should communicate:

- That Grammar Practice is locked.
- The requirement for unlocking it.
- The number of qualifying verbs.
- Progress toward the seven-verb threshold.

For example:

**Grammar Practice — Locked**

Reach Familiar 1 with seven verbs to unlock conjugation practice.

4 / 7 verbs

Once unlocked, Grammar Practice remains unlocked even if subsequent core vocabulary reviews cause verbs to regress below Familiar 1.

Unlock eligibility must be calculated server-side and scoped to the active language.

### 5.2 Individual Verb Unlock

Every eligible vocabulary verb becomes available for conjugation practice after reaching Familiar 1.

Once a verb has reached Familiar 1, ordinary SRS demotion must not remove its conjugation eligibility.

Newly qualifying verbs automatically become available without requiring another feature-wide unlock.

Verbs that have not reached Familiar 1 must be represented as locked within the Grammar Practice setup interface, subject to existing curriculum visibility and access rules.

Locked verbs cannot be selected for practice.

Explicit progress resets are handled separately from ordinary SRS demotions.

### 5.3 Conjugation Tense Unlock

Initially, Grammar Practice focuses on basic present indicative conjugations.

Additional conjugation tenses become available as the learner learns the corresponding grammar concepts in the official curriculum.

For example:

| Curriculum knowledge | Conjugation availability |
|---|---|
| Initial Grammar Practice unlock | Present indicative |
| Learns preterite grammar | Preterite becomes available |
| Learns imperfect grammar | Imperfect becomes available |
| Learns future tense grammar | Future becomes available |
| Learns subjunctive grammar | Corresponding subjunctive becomes available |

When a new tense unlocks, it becomes available across all individually unlocked verbs that have supporting content for that tense.

The learner must not need to reach Familiar 1 again with each verb for each new tense.

Tense eligibility must be driven by explicit curriculum prerequisites and language-specific configuration rather than hardcoded curriculum level numbers or fragile grammar-name matching.

The exact list of advanced tenses, their corresponding prerequisites, and their release order must not be invented.

---

## 6. Conjugation Progress Model

Conjugation progress is tracked independently for each combination of:

- Learner
- Language
- Canonical vocabulary verb
- Conjugation tense or applicable conjugation type

For example, a learner may have the following progress:

| Verb | Present | Preterite | Imperfect |
|---|---|---|---|
| hablar | Mastered | Stage 1 | New |
| comer | Stage 2 | New | New |
| vivir | Stage 1 | New | New |
| tener | Stage 3 | Stage 1 | New |
| hacer | Locked | Locked | Locked |

Progress in one tense must not automatically advance progress in another tense.

Conjugated verb forms must not be created as separate official vocabulary learning items.

All conjugation content and learner progress must reference the existing canonical vocabulary verb.

Grammar Practice must never directly modify:

- Core vocabulary SRS stage
- Core grammar SRS stage
- Core review scheduling
- Core review statistics
- Official curriculum level progression

---

## 7. Grammar Practice Setup Page

The setup page serves as the main entry point for selecting and configuring a Grammar Practice session.

### 7.1 Overview

Display relevant learner statistics, including:

- New conjugation items
- Review items
- Locked items
- Mastered items
- Available conjugation tenses
- Overall conjugation progress

Clearly distinguish core vocabulary eligibility from conjugation-specific progression.

### 7.2 Session Selection

Support the following primary session modes:

**New Items**

Focus on eligible verb-tense combinations that have not yet entered the conjugation progression system.

Include required lessons and comprehension quizzes when applicable.

**Review Items**

Focus on conjugation items currently eligible for scheduled review.

Exercises are selected according to each item's current conjugation stage.

**Specific Items**

Allow learners to manually select eligible verbs and available conjugation tenses.

Locked items may be visible but must not be selectable.

Manual selection must not bypass lesson requirements, SRS scheduling, or curriculum prerequisites.

**Mixed Practice**

Allow a combination of new and review items.

**Mastered Practice**

Allow unlimited supplemental practice of conjugations that have completed all three progression stages.

### 7.3 Session Configuration

The setup interface should support:

- Session mode
- Conjugation tense selection
- Individual verb selection
- Regular verbs only
- Irregular verbs only
- All verb types
- Session size
- Lesson replay options

Provide a clear session preview indicating what the learner is about to practice.

The interface must distinguish unavailable, locked, new, reviewable, and mastered content.

The precise session-size measurement, available presets, saved setup behavior, and selection priorities remain subject to clarification.

### 7.4 Lesson Replay

Previously completed conjugation lessons remain available for replay.

This includes:

- Regular -AR lessons
- Regular -ER lessons
- Regular -IR lessons
- Individual irregular verb lessons
- Lessons belonging to subsequently unlocked tenses

Replaying a lesson must not erase existing conjugation progress, duplicate enrollment, or automatically advance a progression stage.

---

## 8. Conjugation Lessons

Conjugation lessons introduce the learner to the grammatical rules and patterns needed to complete practice exercises successfully.

### 8.1 Regular Verb Lessons

Regular verb conjugation lessons are shared according to the relevant ending and tense.

For Spanish, the primary regular conjugation groups are:

- -AR verbs
- -ER verbs
- -IR verbs

The first eligible regular verb encountered for each ending acts as the teaching example for that conjugation pattern.

Once the corresponding lesson and comprehension quiz have been completed successfully, subsequent regular verbs following the same pattern and tense do not require another lesson.

For example:

| Verb | Lesson behavior |
|---|---|
| hablar | First regular -AR present lesson |
| caminar | No additional regular -AR present lesson |
| trabajar | No additional regular -AR present lesson |
| comer | First regular -ER present lesson |
| beber | No additional regular -ER present lesson |
| vivir | First regular -IR present lesson |
| escribir | No additional regular -IR present lesson |

Completing a regular conjugation lesson does not automatically master subsequent verbs belonging to that conjugation pattern.

Every individual verb must still complete its own three-stage progression.

Regular lesson completion must be tracked separately from individual verb progression.

### 8.2 Irregular Verb Lessons

Every irregular verb requires its own dedicated lesson for the applicable irregular conjugation tense.

This requirement applies even when the learner has already studied another irregular verb following a similar pattern.

Irregularity must be classified per tense, not solely per infinitive.

A verb may be regular in one tense and irregular in another.

Irregular lessons should explain:

- What makes the verb irregular
- Which conjugated forms are irregular
- Which forms follow regular patterns
- Stem changes
- Spelling changes
- Irregular endings
- Relevant exceptions
- Similarities to previously learned conjugation patterns

Do not treat all irregular verbs as belonging to a single interchangeable conjugation pattern.

### 8.3 Lesson Content

Each conjugation lesson should include, where applicable:

- Infinitive
- Primary English meaning
- Conjugation tense
- Regular or irregular classification
- Conjugation chart
- Grammatical subject forms
- Stem and ending breakdowns
- Highlighted conjugation changes
- Explanation of tense usage
- Explanation of conjugation rules
- Individual irregular-form explanations
- Pronunciation audio
- Example sentences
- English translations
- Common mistakes
- Relevant usage notes and exceptions

Provide pronunciation audio for individual conjugated forms using the existing approved media architecture.

Reuse existing pronunciation and audio components where appropriate.

Missing audio must not cause the entire lesson to fail.

Lesson content should follow the same general educational structure, visual hierarchy, and presentation standards as existing Polyglot lessons.

### 8.4 Lesson Comprehension Quiz

After completing the teaching portion, the learner must complete a comprehension quiz.

The quiz should follow the established Polyglot lesson philosophy:

- Test the material introduced during the lesson.
- Return incorrectly answered questions later in the quiz.
- Require the learner to eventually answer all required questions correctly.
- Apply no SRS demotion for lesson quiz mistakes.
- Do not award lesson completion merely for viewing the content.

Successful completion establishes that the learner has learned the applicable conjugation pattern or irregular conjugation.

The learner then becomes eligible for the first conjugation progression stage.

The lesson quiz and Stage 1 chart exercise are distinct components of the learning flow.

---

## 9. Three-Stage Conjugation Progression

Each verb-tense combination has exactly three active progression stages.

```text
New
  |
Required Lesson (if applicable)
  |
Comprehension Quiz (if applicable)
  |
Stage 1: Conjugation Chart
  |
Stage 2: Simple Sentences
  |
Stage 3: Complex Sentences
  |
Mastered
  |
Unlimited Supplemental Practice
```

Mastered represents completion of the three-stage progression, not an additional fourth progression stage.

Do not introduce additional substages without explicit approval.

The system must use an independent SRS schedule and progression model belonging to Grammar Practice.

---

## 10. Stage 1 — Conjugation Chart

### 10.1 Exercise Layout

Display the infinitive prominently at the top of the learning interface.

Provide a six-input conjugation chart arranged in two columns and three rows.

For Mexican Spanish:

| Singular | Plural |
|---|---|
| yo | nosotros / nosotras |
| tú | ustedes |
| él / ella / usted | ellos / ellas |

Although `ustedes` and `ellos / ellas` use the same conjugated form, retain separate inputs for both.

Do not include `vosotros`.

For example:

**hablar — Present Indicative**

| Subject | Answer |
|---|---|
| yo | hablo |
| nosotros / nosotras | hablamos |
| tú | hablas |
| ustedes | hablan |
| él / ella / usted | habla |
| ellos / ellas | hablan |

The actual practice exercise must display empty answer inputs rather than the correct answers before grading.

### 10.2 Keyboard Interaction

The chart must support efficient keyboard-based entry.

- Tab moves between answer inputs.
- Shift + Tab supports backward navigation.
- Enter moves to the next applicable answer input during chart entry.
- Learners can complete the exercise without using a mouse.
- Provide accessible Spanish accent-character helpers.
- Accent helpers insert characters into the active input.
- Preserve clear visual focus states.
- Provide an equivalent touch-friendly mobile experience.

The final-input submission behavior must be explicit and must prevent accidental submission.

### 10.3 Grading

Each chart cell must be evaluated independently.

When a learner answers one or more cells incorrectly:

- Record which subject forms were answered correctly.
- Record which subject forms were answered incorrectly.
- Preserve completed subject forms for the current chart requirement.
- Require the learner to repeat only the incorrectly answered forms on the next applicable attempt.
- Provide clear corrective feedback.
- Do not advance to the next progression stage until every required chart cell has been completed correctly.

For example:

| Subject | Initial result | Next attempt |
|---|---|---|
| yo | Correct | Already completed |
| tú | Incorrect | Repeat |
| él / ella / usted | Correct | Already completed |
| nosotros / nosotras | Incorrect | Repeat |
| ustedes | Correct | Already completed |
| ellos / ellas | Correct | Already completed |

The learner must complete the remaining two forms before satisfying the full chart requirement.

Retries must not erase the original incorrect-answer outcome for SRS scoring purposes.

The exact relationship between chart retries, the next scheduled review, and Stage 1's minimum-stage penalty requires clarification before implementation.

---

## 11. Stage 2 — Simple Sentence Practice

After successfully completing the chart stage, the learner progresses to simple sentence application according to the conjugation SRS schedule.

This stage tests whether the learner can apply conjugated forms in straightforward contexts rather than merely memorizing a chart.

Each verb-tense combination must have simple sentence content covering every supported subject form:

- yo
- tú
- él / ella / usted
- nosotros / nosotras
- ustedes
- ellos / ellas

For example:

**Verb: hablar**

| Subject | Simple sentence |
|---|---|
| yo | Yo ___ español. |
| tú | Tú ___ con tu amigo. |
| él | Él ___ mucho. |
| nosotros | Nosotros ___ con ella. |
| ustedes | Ustedes ___ inglés. |
| ellos | Ellos ___ por teléfono. |

The exercises should focus on the target conjugation while using straightforward vocabulary and grammatical structures.

Provide corrective feedback and supporting explanations consistent with the existing Polyglot review experience.

The learner must demonstrate competence across the required subject forms before advancing.

---

## 12. Stage 3 — Complex Sentence Practice

After completing Stage 2, the learner progresses to more demanding contextual application.

Complex sentence content must also cover every supported subject form for the relevant verb and tense.

Complex sentences should increase the grammatical or contextual difficulty rather than simply increasing sentence length.

Potential characteristics include:

- Implicit subjects
- More detailed sentence context
- Subordinate clauses
- Multiple grammatical concepts
- Less obvious conjugation cues
- Natural conversational structures
- More demanding tense interpretation

For example:

**Simple sentence**

Yo ___ con mi familia.

**Complex sentence**

Aunque tengo mucho trabajo, siempre ___ con mi familia antes de dormir.

Both examples target `hablo`, but the complex sentence requires the learner to interpret a richer grammatical context.

These examples illustrate the educational distinction; they are not automatically approved production curriculum content.

Simple and complex sentence content must be appropriate for the learner's available curriculum knowledge.

Do not inadvertently require unlearned vocabulary or grammar in order to answer a conjugation exercise.

The exact prompt format, available hints, English translation visibility, and treatment of multiple blanks must be resolved before implementation.

---

## 13. Independent Conjugation SRS

### 13.1 Scheduled Progression

Grammar Practice uses its own spaced repetition progression.

Correctly completed scheduled reviews advance the relevant verb-tense combination through the three stages.

Incorrect scheduled reviews apply a one-stage demotion.

For example:

| Current stage | Correct outcome | Incorrect outcome |
|---|---|---|
| Stage 1 | Stage 2 | Minimum-stage behavior |
| Stage 2 | Stage 3 | Stage 1 |
| Stage 3 | Mastered | Stage 2 |

An exercise cannot advance progression merely because it was opened, viewed, or partially completed.

Do not assume the existing core vocabulary SRS intervals apply to conjugation practice.

Conjugation review intervals and progression thresholds must be explicitly configured.

### 13.2 Incorrect Answers

Incorrect answers should:

- Receive clear visual and textual feedback.
- Show the expected conjugated form.
- Explain relevant conjugation rules where supporting content exists.
- Apply the appropriate conjugation SRS outcome.
- Preserve the existing core SRS state.

The system must distinguish between retrying an incorrect answer for educational purposes and earning a correct scheduled review outcome.

Correcting a mistake after receiving feedback must not automatically erase the original mistake.

### 13.3 Mastered Conjugations

Once all three progression stages have been successfully completed, the verb-tense combination becomes Mastered.

Mastered conjugations remain available for unlimited supplemental practice.

The learner must be able to revisit previously mastered material without waiting for ordinary progression review intervals.

Supplemental practice must be distinguished from scheduled progression reviews.

Whether mastered items receive future maintenance reviews or can regress through supplemental practice remains an explicit open product decision.

---

## 14. Session Experience

Grammar Practice sessions must follow the existing Polyglot focused learning interface.

### 14.1 Session Header

Display appropriate session information, including:

- Exit control
- Progress bar
- Remaining items or questions
- Accuracy
- Current exercise type
- Current conjugation tense

### 14.2 Exercise Presentation

Display the exercise corresponding to the item's current progression stage.

A session may contain:

- Required lessons
- Lesson comprehension questions
- Conjugation charts
- Simple sentences
- Complex sentences
- Supplemental mastered-item exercises

Do not display irrelevant exercise types merely to force all sessions into an identical sequence.

### 14.3 Session Persistence

Successfully completed progression units must be saved durably.

Exiting a session must not corrupt or erase already completed progress.

Unfinished exercises must not incorrectly award stage advancement.

The system must handle:

- Page refreshes
- Navigation away
- Browser closure
- Network failures
- Duplicate submissions
- Concurrent sessions
- Stale submissions

Follow the existing Polyglot lesson and review persistence principles unless an explicitly approved conjugation requirement requires different behavior.

The persistence of individual chart-cell results must be sufficient to support targeted retries.

---

## 15. Session Summary

After completing a Grammar Practice session, display a summary consistent with existing Polyglot learning summaries.

### 15.1 Session Statistics

Include applicable statistics such as:

- Overall accuracy
- Verbs practiced
- Conjugation items practiced
- Session duration
- XP earned
- Lessons completed
- New conjugation items introduced
- Conjugation items advanced
- Conjugation items demoted
- Conjugation items mastered

Accuracy must reflect actual graded performance rather than simply reporting the eventual correct completion of every retry.

### 15.2 Individual Results

Provide a breakdown of the verbs and conjugation tenses practiced during the session.

For example:

| Verb | Tense | Result |
|---|---|---|
| hablar | Present | Stage 1 → Stage 2 |
| comer | Present | Stage 2 → Stage 3 |
| tener | Present | Stage 2 → Stage 1 |
| vivir | Present | Mastered |

Clearly distinguish successful progression, incorrect outcomes, and supplemental practice.

### 15.3 Navigation

Provide three explicit navigation options:

- Return to Practice
- Return to Dashboard
- Return to Grammar Practice Setup

Use existing summary page components and design patterns wherever appropriate.

---

## 16. Administrative Content Management

Implement a dedicated Grammar Practice content-management section within the existing Admin interface.

Administrative functionality should support managing conjugation content without duplicating canonical vocabulary items.

### 16.1 Regular Conjugation Generation

Regular conjugated forms should be calculated automatically using deterministic, language-specific conjugation rules.

The system must:

- Support the relevant regular conjugation patterns.
- Generate forms for the applicable subject positions.
- Support tense-specific rules.
- Allow administrators to override generated forms.
- Prevent automatic regular rules from being incorrectly applied to known irregular forms.

Automatically generated forms must be distinguishable from manually overridden forms in the administrative interface.

### 16.2 Irregular Conjugations

Irregular conjugations must use administrator-authored or administrator-approved forms.

Support:

- Individual conjugation form overrides
- Fully irregular conjugation tables
- Stem changes
- Spelling changes
- Irregular endings
- Accepted answer variations
- Tense-specific irregularity classifications
- Supporting explanations

Do not publish guessed irregular conjugations.

### 16.3 Lesson Management

Administrators must be able to create and maintain:

- Shared regular conjugation lessons
- Individual irregular verb lessons
- Tense usage explanations
- Conjugation breakdowns
- Common mistakes
- Supporting examples
- Pronunciation audio references

### 16.4 Sentence Management

Administrators must be able to manage simple and complex sentence content for each applicable verb-tense-subject combination.

Sentence content should contain the necessary information for deterministic grading and presentation, including:

- Associated vocabulary verb
- Conjugation tense
- Subject form
- Difficulty classification
- Spanish sentence
- English translation
- Target answer
- Accepted answer variations
- Supporting explanation, where applicable

Support multiple approved sentence variations so repeated practice does not have to rely indefinitely on a single example.

Do not automatically generate and publish official practice sentences using AI.

### 16.5 Incomplete Content

A vocabulary verb must not require complete conjugation practice content as a condition of publication in the ordinary vocabulary curriculum.

An eligible verb should support practice wherever the necessary approved content exists.

Missing content must not:

- Break session generation
- Produce fabricated examples
- Cause unsupported exercises to appear
- Silently award mastery
- Automatically advance the learner through an unsupported stage

Clearly distinguish content that is unavailable from content that is locked because of learner progression.

The administrative interface should communicate incomplete conjugation coverage.

Existing publication, validation, authorization, auditing, and curriculum identity rules must be respected.

---

## 17. XP and Gamification

Integrate Grammar Practice with the existing gamification domain.

Award XP for correctly completed conjugation work.

Irregular conjugation work should award more XP than equivalent regular conjugation work.

XP must be calculated server-side using centralized configuration.

Do not hardcode XP calculations into UI components.

Duplicate requests, repeated submissions, and session retries must not award XP multiple times for the same rewardable action.

The exact XP values, reward granularity, replay rewards, supplemental practice rewards, and anti-farming behavior require explicit definition.

Do not invent new ranks, achievements, or streak rules as part of this feature.

---

## 18. Vocabulary Item Page Integration

Vocabulary item pages belonging to verbs should display conjugation-specific progress and statistics.

The learner should be able to understand their progress independently of the verb's core vocabulary SRS stage.

Display applicable information such as:

- Conjugation eligibility
- Available conjugation tenses
- Locked conjugation tenses
- Current stage by tense
- Mastered conjugations
- Review availability
- Accuracy and practice statistics

For example:

| Conjugation tense | Progress |
|---|---|
| Present indicative | Mastered |
| Preterite | Stage 2 |
| Imperfect | Stage 1 |
| Future | Locked |

This information should integrate naturally into the existing item-page progress interface.

Do not create duplicate vocabulary item pages for individual conjugated forms.

Conjugation statistics must remain clearly distinguishable from core vocabulary SRS statistics.

---

## 19. Settings and Reset Integration

Add Grammar Practice progress-reset functionality to the existing Settings experience.

Learners must be able to reset their conjugation progress for the applicable language.

The reset must appropriately clear conjugation-specific learning state, including applicable:

- Lesson completion
- Conjugation stages
- Review schedules
- Partial exercise completion
- Conjugation statistics
- Mastery state

A dedicated conjugation reset must not unintentionally reset ordinary vocabulary or grammar SRS progress.

Existing broader language and account resets must also account for the new conjugation-related data.

Reset operations must use the existing authorization, confirmation, transaction, and progress-reset conventions.

The precise behavior of historical XP, session history, feature unlock state, and vocabulary-derived eligibility after explicit resets must be established before implementing destructive operations.

---

## 20. UI and Design Requirements

Follow `ui-context.md` and the current Polyglot implementation.

Grammar Practice must preserve the existing visual identity:

- Warm notebook-inspired backgrounds
- Subtle graph-paper pattern
- Existing typography and appearance preferences
- Semantic design tokens
- Existing grammar category colors
- Established card and button styles
- Existing border radius conventions
- Existing light and dark themes
- Existing responsive layouts
- Established animation and feedback patterns

### Page Conventions

**Setup Page**

Use the ordinary signed-in application layout and existing navigation.

**Session Page**

Use the focused learning layout already established by lessons and reviews.

**Summary Page**

Reuse the existing learning-summary visual hierarchy and navigation patterns.

### Accessibility

All interactions must support:

- Keyboard navigation
- Visible focus indicators
- Screen-reader-accessible labels
- Touch devices
- Reduced motion
- Color-blind assistance
- Non-color correctness indicators

The chart must remain usable on smaller mobile screens without requiring excessive horizontal scrolling.

All data-driven interfaces must implement loading, empty, error, and success states.

Do not introduce an unrelated design system or generic dashboard aesthetic.

---

## 21. Architecture Requirements

Implement within the existing modular monolith.

Respect the established responsibilities of the applicable domains:

| Domain | Responsibility |
|---|---|
| practice | Conjugation practice, progression rules, and session orchestration |
| curriculum | Canonical vocabulary identities and official learning content |
| progress | Learner-specific progress integration |
| srs | Existing core SRS and authoritative prerequisite state |
| languages | Language-specific conjugation configuration |
| admin | Administrative content-management workflows |
| gamification | XP calculations and rewards |
| users | Settings and user preference integration |
| media | Pronunciation audio and media references |

Inspect existing domain boundaries before determining exact service, repository, and schema placement.

### Data Integrity

- Separate official conjugation content from learner progress.
- Reference canonical vocabulary item identities.
- Scope learner progress to the appropriate user and language.
- Preserve progress when curriculum items are moved or edited.
- Use server-authoritative eligibility and progression.
- Validate all progress-affecting submissions.
- Use transactions for consistency-sensitive operations.
- Protect progress mutations through idempotency, authorization, and rate limiting.
- Prevent stale or concurrent submissions from awarding duplicate progress.
- Never trust client-supplied correctness, stage, XP, or eligibility as authoritative.

Schema changes must use reviewed migrations and follow existing backward-compatibility requirements.

Do not introduce a separate backend, background job system, or unnecessary external conjugation service.

### Practice Hub Integration

Integrate completed Grammar Practice sessions with the existing `practice_sessions` activity log.

The activity log must not become the authoritative source of conjugation progression.

Update Practice hub statistics using actual completed session activity.

---

## 22. Implementation Strategy

This feature is too substantial to implement as one large unverified change.

Divide implementation into small, independently verifiable units according to `ai-workflow-rules.md`.

A proposed implementation sequence is:

### Unit 1 — Conjugation Domain Foundation

- Establish approved conjugation content and progress models.
- Establish eligibility rules.
- Establish tense prerequisites.
- Establish regular and irregular classification.
- Introduce required additive migrations.
- Implement and test deterministic conjugation rules.

### Unit 2 — Admin Content Management

- Regular conjugation management
- Irregular conjugation management
- Lesson authoring
- Sentence authoring
- Content validation
- Publication integration

### Unit 3 — Grammar Practice Setup and Unlock UI

- Practice hub integration
- Feature unlock state
- Individual verb eligibility
- Tense eligibility
- Setup interface
- Session configuration

### Unit 4 — Lessons and Comprehension Quizzes

- Shared regular lessons
- Dedicated irregular lessons
- Lesson completion
- Audio presentation
- Lesson replay

### Unit 5 — Conjugation Chart Exercises

- Six-input chart
- Keyboard navigation
- Accent input
- Independent cell grading
- Partial completion
- Targeted retries

### Unit 6 — Simple and Complex Sentence Exercises

- Stage-specific sentence presentation
- Subject-form coverage
- Deterministic answer validation
- Corrective feedback
- Curriculum-appropriate sentence selection

### Unit 7 — Conjugation SRS and Mastery

- Scheduled progression
- Stage advancement
- Demotion
- Review eligibility
- Mastery
- Unlimited mastered practice
- Session persistence and concurrency protection

### Unit 8 — Remaining Integrations

- Session summary
- XP
- Vocabulary item page statistics
- Settings resets
- Practice activity history

### Unit 9 — End-to-End Verification

- Complete learner workflow
- Administrative workflows
- Progress preservation
- Reset behavior
- Responsive layouts
- Accessibility
- Regression testing

This sequence is a proposed implementation breakdown, not permission to introduce unapproved architecture.

Individual units may need to be split further after inspecting the existing code.

Required domain logic must be available before shipping any dependent learner-facing functionality.

Do not proceed to the next implementation unit until the current unit satisfies Polyglot's established completion and verification standards.

---

## 23. Unresolved Product Decisions

The following details are intentionally unresolved.

Do not implement arbitrary defaults for them.

| Decision | Clarification required |
|---|---|
| SRS intervals | How long should the learner wait between the three progression stages? |
| Advancement criteria | Is one fully correct scheduled exercise sufficient for advancement? |
| Stage 1 penalty | Does an incorrect Stage 1 attempt remain at Stage 1, reset its schedule, or require another action? |
| Chart retries | Do incorrect cells return within the same session, during the next scheduled review, or both? |
| Chart completion | How does eventually correcting every cell interact with the original incorrect review outcome? |
| Sentence scoring | Must all six subject forms be correct before advancing? How are incorrect subject forms retried? |
| Review transaction boundary | When is a chart or sentence-based review considered complete and eligible for a single stage transition? |
| Tense prerequisites | What exact curriculum grammar items unlock each tense, and what learning stage satisfies the prerequisite? |
| Shared lesson ordering | How is the first regular teaching verb selected when multiple eligible verbs exist? |
| Quiz format | Which question types are required for regular and irregular lesson quizzes? |
| Simple sentence format | Which hints, subject cues, and translations are visible? |
| Complex sentence format | Cloze, multiple blanks, full translation, or a combination? |
| Answer tolerance | How strictly should accents, spelling, and conjugated endings be graded? |
| Session size | Should size measure verbs, verb-tense combinations, questions, or estimated time? |
| Review selection | How are available new and due items prioritized, and are early reviews permitted? |
| Mastered reviews | Is mastery permanent, or do mastered items receive maintenance reviews? |
| Supplemental practice | Can learners choose exercise types, and can supplemental mistakes change mastery? |
| Saved setup | Should preferences persist between sessions? |
| Lesson replay quiz | Must replayed lessons include a comprehension quiz? |
| Missing content | How should progression behave when an available stage lacks sufficient sentence content? |
| Unlock counting | Do qualifying verbs without practice content count toward the initial seven-verb requirement? |
| Locked content visibility | Which future curriculum verbs should be visible in the setup list? |
| XP | Exact rewards, irregular bonuses, reward granularity, and repeat-practice limits |
| Reset behavior | Which history, unlocks, rewards, and prerequisite states survive different reset operations? |
| Settings interaction | Does conjugation SRS have separate preferences, and does Vacation Mode affect its scheduling? |
| Dashboard integration | Should due conjugation reviews appear outside Grammar Practice? |
| Streaks and achievements | Does Grammar Practice contribute to existing streaks and achievements? |
| Bulk imports | Should dedicated conjugation CSV/TSV import functionality be included in this spec? |
| Demo mode | Is Grammar Practice available to unauthenticated demo users? |
| Stage labels | What learner-facing stage names and language-specific labels should be used? |

Recommended solutions may be presented for these decisions, but they must not be silently treated as approved.

Resolve each decision before implementing the unit that depends on it.

---

## 24. Acceptance Criteria

The feature is considered complete when all applicable requirements below are satisfied.

### Unlocking

- [ ] Grammar Practice remains locked before seven verbs reach Familiar 1.
- [ ] Grammar Practice unlocks when the seven-verb requirement is satisfied.
- [ ] Ordinary vocabulary SRS demotion does not revoke earned eligibility.
- [ ] Newly qualifying verbs become available automatically.
- [ ] Locked verbs cannot be selected or practiced.
- [ ] Additional tenses unlock through approved curriculum grammar prerequisites.
- [ ] New tenses become available across eligible verbs with supporting content.

### Lessons

- [ ] The first regular verb for each relevant ending and tense introduces its shared conjugation lesson.
- [ ] Subsequent verbs following the same regular pattern do not require duplicate lessons.
- [ ] Irregular verbs receive dedicated lessons for their applicable irregular tenses.
- [ ] Lesson quizzes require successful comprehension.
- [ ] Incorrect lesson answers return without an SRS penalty.
- [ ] Completed conjugation lessons can be replayed.
- [ ] Pronunciation audio and supporting explanations function appropriately.

### Practice Exercises

- [ ] Conjugation charts contain the six approved subject inputs.
- [ ] Mexican Spanish exercises do not include vosotros.
- [ ] Chart inputs support Tab and Enter navigation.
- [ ] Individual chart cells are graded independently.
- [ ] Incorrect chart cells can be retried without unnecessarily repeating correct cells.
- [ ] Incomplete charts do not advance progression.
- [ ] Simple sentence content covers every subject form.
- [ ] Complex sentence content covers every subject form.
- [ ] Missing content is handled without fabricated exercises.

### Progression

- [ ] Every verb-tense combination maintains independent progress.
- [ ] Exactly three active progression stages exist.
- [ ] Correct scheduled reviews advance progression according to approved rules.
- [ ] Incorrect scheduled reviews apply the approved one-stage penalty.
- [ ] Mastery is reached only after completing all three stages.
- [ ] Mastered conjugations support unlimited supplemental practice.
- [ ] Core vocabulary and grammar SRS remain unaffected.
- [ ] Completed progress survives interrupted sessions.
- [ ] Duplicate submissions cannot award duplicate progress or XP.

### Integration

- [ ] Grammar Practice is accessible through the Practice hub.
- [ ] Setup supports the approved session modes and filters.
- [ ] Session summaries report accurate results.
- [ ] Summary navigation supports Practice, Dashboard, and Setup.
- [ ] Correct conjugation work awards XP.
- [ ] Irregular conjugation work receives greater XP according to approved rules.
- [ ] Verb item pages display conjugation-specific progress.
- [ ] Settings supports safe conjugation progress resets.
- [ ] Completed sessions appear in the existing Practice activity history.

### Administration

- [ ] Administrators can manage conjugation content.
- [ ] Regular forms can be calculated deterministically.
- [ ] Administrators can override calculated forms.
- [ ] Irregular conjugations require approved content.
- [ ] Administrators can manage lessons and sentence exercises.
- [ ] Missing content is identifiable.
- [ ] Existing canonical curriculum identities are preserved.

### Quality and Verification

- [ ] Existing architectural invariants remain intact.
- [ ] Existing learning workflows remain functional.
- [ ] UI follows all established Polyglot design requirements.
- [ ] Light mode and dark mode work correctly.
- [ ] Mobile, tablet, and desktop layouts are usable.
- [ ] Keyboard accessibility is verified.
- [ ] Loading, empty, error, and success states are implemented.
- [ ] Relevant unit tests pass.
- [ ] Relevant integration tests pass.
- [ ] Relevant end-to-end tests pass.
- [ ] Type checking passes.
- [ ] Linting passes.
- [ ] Formatting checks pass.
- [ ] Production build passes.
- [ ] Migration verification passes where applicable.
- [ ] Required context documentation is synchronized.
- [ ] `progress-tracker.md` accurately reflects completed and remaining work.

---

## 25. Final Implementation Directive

The goal is not simply to create a functioning conjugation practice page.

The goal is to introduce a reliable, curriculum-driven conjugation learning system that integrates naturally with Polyglot's established architecture and learning philosophy.

Prioritize learning accuracy, progress integrity, maintainability, and consistency with existing product behavior.

Implement only approved requirements.

When requirements are ambiguous, investigate and surface the ambiguity rather than hallucinating a solution.

Never sacrifice established architectural invariants, curriculum accuracy, or learner progress integrity for implementation convenience.