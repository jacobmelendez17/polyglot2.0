# UI Context

## Theme

Polyglot uses a **cozy, playful learning-tool aesthetic** with the structure and clarity of a modern SaaS application.

The visual direction is a hybrid:

- Clean, organized application layouts
- Warm notebook/paper-inspired backgrounds
- Handwritten-feeling typography
- Soft cream, peach, and muted green surfaces
- Stronger color only where it communicates learning state or interaction
- Polished motion and playful details without making the application feel childish
- Approximately **6-7 / 10 on the professional-to-playful scale**

The current Polyglot screenshots are the primary visual reference. New UI should feel like an extension of that design rather than a redesign into a generic SaaS dashboard.

### Theme Modes

Polyglot supports:

- Light mode
- Dark mode
- System preference

Light mode is the primary visual reference.

Dark mode must preserve the same warm/cozy visual language. Do not turn dark mode into a high-contrast neon, cyberpunk, or technical-dashboard aesthetic.

Implemented as spec 20 Appearance's Theme setting (`/settings/appearance`) — System (default), Light, or Dark, device-local, applied via the `.dark` class already defined below (`app/globals.css`).

### Color Palette (Appearance)

Spec 20 Appearance also offers a curated accent choice on top of the base theme, applied via `[data-palette]` (`app/globals.css`): **Sage** (default — the palette below), **Ocean**, **Amber**, **Plum**. Each only repoints `--accent-primary`/`--accent-primary-hover`/`--accent-foreground` (and everything already defined in terms of them — `--primary`, `--ring`, `--sidebar-primary`, ...); the learning-type, SRS-stage, and state colors below are fixed regardless of palette.

### Product vs Landing Page

The public landing page may be more expressive and animated than the authenticated application.

**Landing page**

- Large typography
- Animated multilingual details
- Handwritten/writing effects
- Larger decorative compositions
- Product previews
- Stronger storytelling

**Application**

- Cleaner and more task-focused
- Still warm, handwritten, and animated
- Prioritize learning clarity and speed over decoration

---

## Colors

All application colors must use semantic CSS custom properties.

Do not hardcode hex values inside components.

The light palette is based on the existing Polyglot design shown in the reference screenshots.

### Light Theme

| Role                 | CSS Variable             | Value     |
| -------------------- | ------------------------ | --------- |
| Page background      | `--bg-base`              | `#F8EFE7` |
| Primary surface      | `--bg-surface`           | `#FFFFFF` |
| Warm surface         | `--bg-warm`              | `#F3DDD3` |
| Soft neutral surface | `--bg-soft`              | `#F1E7D9` |
| Primary text         | `--text-primary`         | `#3E4440` |
| Muted text           | `--text-muted`           | `#97938A` |
| Primary accent       | `--accent-primary`       | `#7FA69C` |
| Primary accent hover | `--accent-primary-hover` | `#6E978C` |
| Accent foreground    | `--accent-foreground`    | `#27322E` |
| Border               | `--border-default`       | `#E1D4C2` |
| Grid line            | `--grid-line`            | `#EFE3D4` |
| Peach accent         | `--accent-peach`         | `#EBC4B4` |
| Error                | `--state-error`          | `#BE7068` |
| Success              | `--state-success`        | `#6F9B7F` |
| Warning              | `--state-warning`        | `#D4A85F` |
| Header accent        | `--header-accent`        | `#9AC9AE` |
| Header foreground    | `--header-foreground`    | `#27322E` |

### Dark Theme

Dark mode should use warm charcoal and muted botanical tones.

| Role                 | CSS Variable             | Value                                    |
| -------------------- | ------------------------ | ---------------------------------------- |
| Page background      | `--bg-base`              | `#202521`                                |
| Primary surface      | `--bg-surface`           | `#292F2B`                                |
| Warm surface         | `--bg-warm`              | `#3B302C`                                |
| Soft neutral surface | `--bg-soft`              | `#32352F`                                |
| Primary text         | `--text-primary`         | `#F3ECE4`                                |
| Muted text           | `--text-muted`           | `#B8B0A6`                                |
| Primary accent       | `--accent-primary`       | `#8DB5AA`                                |
| Primary accent hover | `--accent-primary-hover` | `#9BC3B8`                                |
| Accent foreground    | `--accent-foreground`    | `#1F2925`                                |
| Border               | `--border-default`       | `#444B45`                                |
| Grid line            | `--grid-line`            | `#343A35`                                |
| Peach accent         | `--accent-peach`         | `#9B7061`                                |
| Error                | `--state-error`          | `#D3877F`                                |
| Success              | `--state-success`        | `#87B395`                                |
| Warning              | `--state-warning`        | `#D8B371`                                |
| Header accent        | `--header-accent`        | `#34463D` (deep muted green; 2026-10-03) |
| Header foreground    | `--header-foreground`    | `#F3ECE4`                                |

### Learning-Type Colors

Only learning categories that currently require a strong visual identity receive dedicated colors.

| Learning Type | CSS Variable            | Light     | Dark      |
| ------------- | ----------------------- | --------- | --------- |
| Vocabulary    | `--learning-vocabulary` | `#7FA8C2` | `#8DB5CE` |
| Grammar       | `--learning-grammar`    | `#C98279` | `#D79289` |

Do not invent unique colors for speaking, listening, reading, writing, tests, or other practice types unless the design is explicitly expanded later.

### SRS Stage Colors

SRS progression uses a light-to-dark green progression.

| Stage        | CSS Variable         | Light     |
| ------------ | -------------------- | --------- |
| Beginner     | `--srs-beginner`     | `#CFE1D8` |
| Familiar     | `--srs-familiar`     | `#ADCCBE` |
| Intermediate | `--srs-intermediate` | `#8CB5A4` |
| Master       | `--srs-master`       | `#69947F` |
| Fluent       | `--srs-fluent`       | `#405F50` |

Dark mode may adjust these values for contrast while preserving the same ordering from light green to deep green.

The core SRS progression has nine stages (Beginner 1-4, Familiar 1-2, Intermediate, Master, Fluent), but color is grouped by stage name rather than assigned per sub-stage: all Beginner sub-stages (1-4) use `--srs-beginner`, and both Familiar sub-stages (1-2) use `--srs-familiar`. Sub-stage number is communicated through text, not a separate color.

SRS color is supporting information. Text labels must remain present; color alone must never communicate stage.

### Onboarding Illustration Colors

The onboarding slideshow (`components/onboarding/`, v2 — 2026-09-27) follows the token rule for everything that is UI: its `--ob-*` variables in `onboarding.css` are aliases of the tokens above, so light/dark mode and the accent palette apply automatically. Four things are deliberately fixed in both themes because they are illustration, not interface: the marigold finale background and its dark text, the welcome slide's blue background and its light text, the postcard artwork (`components/onboarding/lib/content.ts`), and the postcard paper. The welcome and finale tones are otherwise-flat illustration panels, so neither uses `.ob-grid`. The slide-1 tower colors its nine plates with a card → accent → ink gradient rather than the per-stage `--srs-*` tokens; every plate is labelled with its stage name, so color still never carries stage on its own.

### Practice Skill Colors

The Practice hub (`/practice`) is the one place the four practice skills need distinct identities, so it introduces four fixed tokens (user-supplied wireframe, 2026-09-23). This is the explicit design expansion the paragraph above says would be required; it does not extend to any other screen.

| Skill     | CSS Variable           | Light     | Dark      |
| --------- | ---------------------- | --------- | --------- |
| Listening | `--practice-listening` | `#8CB5A4` | `#8CB5A4` |
| Speaking  | `--practice-speaking`  | `#7FA69C` | `#8DB5AA` |
| Reading   | `--practice-reading`   | `#D4A85F` | `#D8B371` |
| Writing   | `--practice-writing`   | `#9B7061` | `#B58A7A` |

Like the learning-type colors, these do not change with the Appearance Color Palette. Every use is paired with the skill's label and icon — color is never the only cue. The Grammar conjugations card uses `--learning-grammar`, and Tests use `--srs-master`, so no other practice invents a color.

### Practice Station Illustration

The Practice hub's "Today's practice" scene (2026-10-12) uses the user's own drawings, and it is the explicit design decision the Animation section below requires for illustration-heavy motion. It replaces the old "Today's walk" card. By the user's direction it is **not a card**: a black outline (1.5px, `.practice-sketch`'s radius) frames it, and the page background shows through. It spans the content column margin to margin, but is at most `--station-h` (20rem) tall.

- **Art only, for now:** nothing is overlaid on the train. Today's total appears only in the heading.
- **Track:** once the column is wider than the 16:9 drawing at that height, the drawing sits toward the right. Repeatable strips cut from its own track band (`public/practice-station/track-left.png`, `track-right.png`) carry the rails to both sides.
- **Edges:** the outline clips the train like a window. The drawing's cut-off left edge fades out above the track band.
- **Heading:** from a 58rem-wide column, it sits inside the frame, in the empty space left of the station. Below that, it sits above the frame.
- **Dark mode:** the line art and the outline invert to `#E6E6E6`. The train's colors are fixed in both themes, like the onboarding artwork.

### Skill Progress Labels

Speaking, listening, and other skill-practice stages are displayed using the active language's translated stage labels (for example, Spanish terms) rather than the English SRS stage names, so learners never confuse a skill-practice stage with a core SRS stage.

---

## Background Pattern

The notebook/grid-paper background is part of Polyglot's visual identity.

Use a subtle square grid over `--bg-base`.

- Grid lines use `--grid-line`.
- Grid contrast must remain low.
- The grid should support the page rather than compete with content.
- Cards and primary content surfaces may obscure the grid with solid surfaces.
- Dark mode should retain a subtle grid using the dark `--grid-line` token.
- Do not introduce unrelated dotted, technical blueprint, or high-contrast graph patterns.

---

## Typography

### Primary UI Font

Polyglot's primary application font is **Shantell Sans**, a warm handwritten Google Font.

Map it to:

```css
--font-sans
```

Load it with a realistic fallback stack, for example:

```css
--font-sans: "Shantell Sans", "Comic Sans MS", cursive, sans-serif;
```

Shantell Sans supports Latin Extended, which covers Spanish diacritics (á, é, í, ó, ú, ü, ñ).

The handwritten typeface is intentional and should be used for:

- Navigation
- Buttons
- Dashboard cards
- Headings
- Body copy
- Learning interfaces
- Statistics
- Landing-page copy

Do not replace it with Geist, Inter, Arial, or another generic UI typeface unless explicitly instructed.

**Spec 20 Appearance's Font Family setting is that explicit instruction** — Shantell Sans ("Polyglot / Cozy") remains the default and the primary visual voice everywhere it isn't overridden, but a learner may opt into "Formal" (Lora) or "Standard" (Inter) for the whole app via Settings. This is a learner-chosen, persisted _alternative_, not a redesign of the default — see `context/architecture.md`'s "Appearance Architecture."

### Mono Font

Use a clean monospace font only for technical/admin/debug contexts where monospace is genuinely useful.

```css
--font-mono
```

The normal learner-facing UI should not look like a code editor.

### Language-Specific Typography

Language content must allow script-specific fallback fonts where necessary.

The primary UI font should not prevent proper display of:

- Spanish diacritics
- Japanese
- Korean
- Chinese
- Devanagari
- Other future scripts

Language-specific font handling should be configurable rather than hardcoded throughout components.

### Typography Character

Typography should feel:

- Human
- Warm
- Relaxed
- Handwritten
- Clear enough for repeated study sessions

Avoid overly polished corporate typography or aggressive gamified display fonts.

---

## Border Radius

Use moderate rounding.

| Context                              | Class         |
| ------------------------------------ | ------------- |
| Small badges / compact controls      | `rounded-md`  |
| Buttons / inputs                     | `rounded-lg`  |
| Cards / dashboard widgets            | `rounded-xl`  |
| Large panels / modals / celebrations | `rounded-2xl` |

Pill shapes are appropriate for:

- Primary action buttons
- Compact filters
- Language selectors
- Small segmented controls
- Tags

Do not make every component a pill.

---

## Borders and Shadows

The current design relies more on soft borders and layered surfaces than heavy shadows.

### Default Cards

Use:

- `--bg-surface`
- subtle `--border-default`
- minimal soft shadow only where depth is useful

### Important Learning Cards

Lessons, reviews, and other important learning actions may use:

- `--bg-warm`
- stronger accent treatment
- subtle tinted background
- larger visual hierarchy

Avoid:

- Heavy black drop shadows
- Glassmorphism as the default visual language
- Bright neon outlines
- excessive gradients
- strong 3D skeuomorphism

---

## Component Library

Use **shadcn/ui on top of Tailwind CSS**.

Base components live in:

```text
components/ui/
```

Reusable Polyglot application components live in:

```text
components/shared/
```

Prefer composing or wrapping shadcn components instead of recreating accessible primitives from scratch.

Do not alter shadcn base components merely to make one page look different when a wrapper or variant is more appropriate.

Use CVA for reusable visual variants where appropriate.

### Admin Console (React Admin / Material UI)

The Admin console (`/admin`) is being migrated onto React Admin, which renders
with Material UI (spec 26). That is the one place this rule has an exception:
Material UI lives **only** in the Admin subtree and never replaces or globally
overrides a shadcn primitive.

It must still look like Polyglot, so the MUI theme is **derived from the same
semantic CSS variables** (`components/admin/react-admin/polyglot-theme.ts`),
not from a second palette:

- Palette colors are read from the live document (`--bg-base`, `--bg-surface`,
  `--text-*`, `--accent-primary`, `--accent-foreground`, `--border-default`,
  `--state-*`), because MUI computes hover/alpha shades from them and cannot do
  arithmetic on a `var()` string. Component surfaces, borders, and radii use
  `var(--...)` directly.
- The theme is re-read whenever `<html>`'s `class` (light/dark/system) or
  `data-palette`/`data-font-*`/`data-color-blind` change, so every Appearance
  setting keeps working. MUI's default purple secondary and blue info colors are
  remapped onto Polyglot tokens, and its dark-mode Paper elevation tint is off.
- **The accent is a fill, not a text color — on the light page it is too faint
  to read** (2026-10-14). Polyglot paints its accent as a background with
  `--accent-foreground` on top, but Material UI also paints the _text_ of
  outlined and text buttons, links and a focused field label in the primary
  color: for the default Sage accent that is 2.4:1 against the cream page (Amber
  2.6, Ocean 3.2, Plum 3.5; WCAG AA asks 4.5). `readable-accent.ts` gives those
  controls the accent moved toward the text color **only as far as needed** to
  reach 4.5:1 on the page, on a card, and under Material UI's own hover tint
  (black 4% in light mode, white 8% in dark) — in every palette, light and dark.
  Fills, borders and checkboxes keep the accent itself. A new Material UI
  control that paints the primary color as text needs the same override in
  `polyglot-theme.ts`; `admin-palettes.spec.ts` measures a real button in all
  four palettes.
- The handwritten font (`--font-sans`), `rounded-lg` buttons, `rounded-xl`
  cards, soft borders instead of shadows, `prefers-reduced-motion`, and the four
  interface states (loading, empty, error, forbidden) apply here exactly as
  elsewhere. Loading uses a Tailwind skeleton, not a spinner.
- **Tables that exist to take an action** (the review queue's **Publish**) keep
  that column `position: sticky` at the right edge, opaque and in the row's own
  surface, so a table that scrolls sideways _inside its frame_ at 390px (the page
  itself never scrolls sideways) cannot scroll its primary action out of reach.
  Row hover highlights are off for rows that are not clickable.
- **A change that alters what learners see is confirmed in a dialog first.** It
  names the item, says in one sentence what will happen to learner-visible
  content, and shows the facts needed to be sure (meaning, where, who edited it).
  While the request is in flight the confirm button reads "Publishing…", is
  disabled, and the dialog cannot be dismissed. A failure changes the buttons to
  what can actually help: a stale version offers **Reload** only (never a blind
  retry), a lost permission **Close** only, a transient failure **Try again**.
- **Forms** (spec 26 Unit 4: "Add level", a level's properties) are built from
  React Admin's form primitives with `noValidate`, so its validators — not the
  browser's native tooltips — say what is wrong, in the page and in the app's own
  words (the native `min`/`step` check would otherwise block the submit before
  they ran). The submit button waits until something has changed and shows its
  progress; a refusal from the server appears in the form (or the dialog that
  caused it) with what was typed kept, so it can be fixed and sent again. A
  successful save says **Saved** in an always-present live region (so assistive
  technology announces it) and clears itself as soon as there is something new
  to save.
- **An optional select says what "none" is.** Use React Admin's `emptyValue` /
  `emptyText` with a _non-empty_ sentinel value (for example `none` / "Not set"):
  Material UI shows nothing at all for a select whose value is the empty
  string, which makes a field that is correctly empty look broken. React Admin
  names that option "Clear value" for assistive technology — the same built-in
  empty option the curriculum filters use.
- **Someone who may see a record but not change it gets it read-only**, not a
  form full of controls that would only ever be refused: the same facts as a
  labelled list, and one line saying whose job editing is. The decision follows
  the server's permissions (`GET /api/v1/admin/me`, refetched on focus), so a
  role revoked mid-session turns the form read-only on the next focus.
- **A filter that depends on another gets its own filter form** (spec 26 Unit 5:
  a group list's Level depends on its Language). React Admin's filter form does
  not re-sync from the URL the first time the URL changes after _the person_
  edited it — so that a delayed value cannot overwrite what they just typed — and
  a dependent field the application changed in the same step (a language switch
  resets the level) is swallowed with it: the select kept the old value, which
  was no longer among its choices, and showed blank while the list beneath it was
  correctly another level's. Give the dependent select a form of its own and
  remount it (`key`) when what it depends on changes.
- **A list scoped to one thing names it, and never offers "all".** The groups
  list always shows which level it is showing and has no "All levels" option: a
  group's position means something only inside its level. A scope that cannot be
  chosen (a language with no levels) is a designed empty state that points at
  where to fix it, and nothing is requested for it.
- **A way into a specialist tool appears only where it can do something, and
  only to someone who may use it** (the "Reorder groups" link: Admins, and only
  when the level has at least two groups). The tool stays reachable by address
  only for those allowed; anyone else who types it gets the ordinary list.
- **A change that takes access away says exactly what is lost before it can be
  confirmed** (spec 26 Unit 6, the role dialog). Choosing a role writes out what
  the person will gain, and — as a _warning_, not a footnote — what they will no
  longer be able to do, taken from the spec's role matrix; the confirm button
  stays disabled until a different role has been chosen, and the dialog says that
  the change takes effect on their next request and touches no progress. "Learner"
  is the word for the database role `user`. A role is always shown as an icon and
  its name together, never colour alone.
- **An action that would only be refused is not offered, and says why.** Your own
  row in the account list reads "That's you" instead of a button (the server
  refuses a self-change regardless). A failure that pressing again cannot fix —
  the account changed since the list was read, it is gone, it would leave no
  Admin — offers **Close** only, and closing re-reads the list so the Admin sees
  what the account is now.
- **A list whose rows have no detail page is not styled as clickable** (no hover
  highlight, no row link). Its one action stays reachable at 390 px: the action
  column is pinned at the table's right edge while the other columns scroll
  inside the table's own frame.
- **A selection bar says what it will do before anything is sent** (spec 26
  Unit 7, the curriculum list). Once rows are selected a bar appears above the
  table with the count and an **Unselect** button, then one button per command
  (Publish, Move to level, Move to group, Archive — never a delete); each opens a
  confirmation that lists the selected items and states the impact on _this_
  selection: how many will change, how many are left alone, what learners lose
  or gain at once, what is discarded. A command that cannot work is not offered
  and says why beside the disabled button (Publish needs every item Pending),
  with a way to narrow the selection the person chooses — never a quiet subset.
  Archive is the one styled as a warning. The bar wraps at 390 px (every action
  stays reachable) and is announced as it changes.
- **Selection exists only for someone who can act on it.** A role that may read a
  list but not use its commands gets no checkbox column — not a column that
  selects rows and then offers nothing. The decision follows the server's
  permissions, and the table waits for them rather than flashing a column that
  disappears.
- **A selection is scoped to the view it was made in.** It is cleared when the
  page or any filter changes; a confirmation open about it closes with it. The
  confirmation holds a snapshot of the rows from when it opened, so a refresh
  behind it cannot change what it will send. After a success the selection is
  cleared and the list is read again; after a stale refusal the only way forward
  is **Reload the list**, from nothing selected.
- **Lists inside dialogs keep their markers.** The application's base styles
  remove list bullets everywhere; a short list of consequences restates them
  (`listStyle: disc`) so it reads as a list.
- **A status is a badge, an icon and a few words — never colour alone** (spec 26
  Unit 8, the import history). An import's status is the same kind of badge the
  curriculum's statuses use: "Processing" for the five states in which the
  background pipeline holds it (uploading, queued, previewing, importing),
  "Needs review", "Ready to import", "Completed", "Failed" — and under it a few
  words on where it is ("Validating rows", "Waiting for confirmation"). The list
  and the import's own page use one view model, so a status never reads two ways.
  Counts are worded as what the import _would do_ ("30 to create") until it has
  completed ("43 created"); an import that has not been read yet, or failed before
  anything was counted, says "Not counted yet" instead of claiming zero rows.
- **A list of things that change in the background reads itself again — only while
  something is changing.** The import history is read again every few seconds
  while any listed import is being worked on, so "Processing" becomes "Needs
  review" with no reload, and stops when everything waits for a person or is
  final; a refresh that fails keeps the rows and warns, rather than asking again
  every few seconds of an outage. The import's own page announces a change in a
  polite status region.
- **A command that is reversible has no dialog; one that is not asks for the
  word.** Archive and Restore are one click and say what they did ("Archived
  “x”. It is under Archived now."). Permanently deleting asks the person to type
  `DELETE` — exactly, case and spaces included — and says what it removes (the
  record, stored row results, remaining source file) and what it does not (the
  curriculum changes the import made). The button waits for the word, Enter does
  not get round it, and a press made before the first is answered is ignored, so
  one click is one request.
- **On a phone a table keeps what it is for and lets the rest give way.** The
  import history shows file, status and the action at 390 px; the dates appear
  from 600 px and the counts from 900 px, the archived history's two buttons
  stack, and a file name breaks at its hyphens rather than at every letter.
  (The import's own page — the specialist review table — still scrolls sideways
  inside its frame at 390 px, so its Fix, Skip and Approve buttons are out of
  sight until it is scrolled; unchanged by Unit 8.)
- **A list that pages by offset says where the page is, and what a page past the
  end means** (spec 26 Unit 9, the dictionary queue). It reads "1–25 of 130"
  with Previous and Next only — no jump to a page number, which would only invite
  landing past the end. An address that names a page past the end (what was
  there has since been removed) says "There is nothing more on this page" and how
  many there are in all ("130 in all"), never a range like "0–1000 of 27" and
  never "no vocabulary", and Previous is the way back; an offset between pages
  is read as the page that holds it.
- **In a table with a selection, a row that cannot be ticked shows a _disabled_
  checkbox, not a missing one** — the column stays aligned, and "Select all"
  takes only the rows that can be chosen (in the queue: a candidate that is not
  confirmed yet). The row's name is the link, **and the row is not a click
  target**: a link stretched over the whole row, as the lists without a selection
  use (levels, decks), would sit on top of the checkbox.
- **On a phone the way into a row must never be a column of its own.** The
  dictionary queue's separate "Review" column was the first thing pushed out of
  sight at 390 px, so the word itself is the link (named "Review" plus the word
  for assistive technology) and the table keeps word and status; the lookup form appears from
  900 px, the candidate and regional columns from 600 px. The decks list keeps
  name, size and availability and gives its description up first. A status badge
  may wrap its confidence under its label on a phone ("Auto-matched" over
  "· High"), never inside the label, and stays on one line from 600 px.
- **A navigation link offers only what would open.** The sidebar and the phone
  menu show a link when the person's effective permissions include its resource,
  so a writer's menu is the curriculum sections, Dictionary and Decks — no
  Imports, Logs, Sandbox or Users — and a developer's is Overview, Logs and the
  Sandbox. The section a nested page belongs to is marked current
  (`aria-current="page"` on exactly one link) — an import's own page marks Imports,
  a deck's page marks Decks.
- **A row that opens to show more has a real button, with the state it
  controls** (the audit log). "Show details" / "Hide details" is a button the
  keyboard reaches, with `aria-expanded` and `aria-controls` pointing at the
  panel under the row; React Admin's own expand icon is `aria-hidden` and cannot
  be focused, so it is hidden and the button drives the same state. One row is
  open at a time. On a phone the table keeps when and what and the button, and
  the columns it gives up first (actor, resource, reason) are in the panel,
  which also holds the whole ids. A scrollable block inside it (the recorded
  JSON) is focusable, so the keyboard can scroll it.
- **A read-only view of an editor shows the same facts and none of the
  controls** (a writer's deck page): the details, when learners see the deck, the
  items in their order — nothing to press, type into or reorder, and a line on the
  page saying an Admin edits it. The editor itself is rendered for an Admin
  alone, and each of its commands re-checks the role regardless.
- **The Logs page's System tab is a status panel, not a log** (spec 27 Unit
  27.10, 2026-10-18). Four sections with `h2` headings — "Telemetry on this
  server", "Dashboards and alerts", "Health checks", "Free-plan limits" — of small
  cards (`Card size="sm"`), two columns from `sm:` and one on a phone. A signal's
  card has an `h3` ("Product analytics · PostHog"), a badge that **reads** On, Off
  or Blocked (a dot and a border colour from `--state-success`, `--border-default`
  or `--state-warning` go with the word, never replace it), one sentence of what it
  does, the reasons a block exists — each a setting name in `code` and a plain
  clause — and "Switch: NAME". Setting names and paths are monospace and may break
  anywhere, so a long name cannot push a phone sideways. The panel says what it
  cannot see (whether a vendor is receiving anything, how much of an allowance is
  used) and links to the vendor's own page instead of drawing a meter.
- **A link that leaves Polyglot is marked, and opens elsewhere.** `ExternalLink`
  is underlined (a thicker underline on hover, not a colour change), ends in an
  external-link icon (decorative, `aria-hidden`), opens a new tab with
  `rel="noopener noreferrer"`, and carries "(opens in a new tab)" for a screen
  reader inside the same run of text as its label, so the two are spoken as
  words. Its focus ring is the usual one. In the sidebar and the phone menu it
  takes the page links' look (no underline), sits **after** them, and is offered
  only to someone who may use developer tools and only when its address setting
  passed validation — today, "Analytics".
- **The Conjugations screens** (spec 28 Unit 2, forms only, 2026-12-13). "Conjugations"
  sits in the sidebar and the phone menu between Dictionary and Decks, for anyone
  who may author curriculum (a developer without that role sees neither the link
  nor the page).
  - **The list** (`/admin/conjugations`) shows where every verb in one language and
    tense stands, and changes nothing. Above the table, a row of counts — Not
    started, Pending, Changes waiting, Published, Archived, in that order because
    what needs a person comes first — that ignore the filters. The filters (level,
    status, search; the language is always one, the tense is the language's first
    unless the address says otherwise) live in the address, as on the other lists.
    Columns: Verb (the link, "Edit hablar"), Classification, **Forms saved** (not
    "Live forms": a saved form is not necessarily live) and Status; 25 a page with
    a real total.
  - **The editor** (`/admin/conjugations/<verb id>`) reads top to bottom: a status
    panel (where it stands; "what learners see now", only while an unpublished edit
    makes that differ from the form; and either "Ready to publish." with a check
    icon or what is missing); the form (classification, then one row per subject in
    the language's order — the form, its other accepted answers, and an
    **Origin** badge, Generated or Authored — and an optional explanation); Save and
    Revert edits, with "You have unsaved changes." beside them; and a "Publishing"
    section holding Publish (Publish changes when a draft waits), Discard
    unpublished changes, Restore and Archive. "Fill empty forms from the regular
    rules" is a **suggestion**: it fills rows that have no form, never touches
    anything typed, and is offered only while it would fill something.
  - **Commands act on what is saved**, so every Publishing button is disabled while
    there is unsaved text, and Publish is disabled until the status panel says
    ready. Publish, Discard, Archive and Restore each confirm in a dialog that says
    what will happen (Archive also takes an optional reason). A record someone else changed shows the
    server's message and **Reload latest**, which says that reloading replaces what
    was typed; the editor then remounts from what the server holds. A role that
    cannot publish is not offered Publish, Archive or Restore, and one that cannot
    edit sees the facts and "You can view this conjugation but not change it."
  - **Status is a badge, an icon and words** (`conjugation-coverage-badge.tsx`):
    Not started is a dashed outline; Pending and Changes waiting share a warning
    tint; Published a success tint; Archived a muted fill. The origin badge is an
    outline (Generated) or a primary tint (Authored). Every label is
    `text-foreground`, never the state color, because the state colors fall short
    as text in the light theme.
  - **Words are primary text.** The form is a hand-rolled controlled MUI form
    (react-admin 5.15 does not re-export react-hook-form's hooks). MUI's default
    label and helper text are `text.secondary`, which the theme builds from
    `--text-muted` — 2.7:1 on the light page — so `readable-text.ts` gives every
    label, helper and note `text.primary`. Archive is an outline in `error.main`
    with primary text, not error-colored text (3.24:1). The page's E2E measures
    every text region at 4.5:1 in both themes and checks 390 px for sideways scroll.
  - **Known theme gap, not fixed here.** The contained primary buttons (Save,
    Publish) are 3.72:1 in the light theme and about 1.92:1 in the dark one,
    because `--accent-foreground` is cream on the light teal fill. It is the shared
    theme, so every contained button in the console has it; the E2E leaves Publish
    out of its measurement with the reason written beside it, and the progress
    tracker records the numbers.
- **The Conjugation lessons screens** (spec 28 Unit 4, 2026-12-14/15). "Conjugation
  lessons" sits in the sidebar and the phone menu right after "Conjugations", for
  the same people, and the Conjugations page links to it. The screens are the
  Conjugations screens' twins and keep every rule above; only what differs is here.
  - **The list** (`/admin/conjugations/lessons`) shows each _shared_ lesson of one
    language and tense — one row per regular ending ("Regular -AR verbs · Present
    indicative") with the same coverage badge and counts — and changes nothing. A
    verb that is not regular has its own lesson, so the list says to open it from
    the verb: the verb's editor shows the lesson it needs (the group's, or its own)
    and a link to it, and a regular verb whose infinitive fits no group says so
    instead of linking to nothing.
  - **The editor** (`/admin/conjugations/lessons/<group or verb id>?tense=`) reads:
    a status panel; a "Shown with this lesson" region (the endings, or the
    verb's forms, which learners see beside the text but nobody types here); then
    the form — "When this tense is used" and "How the endings work" (an irregular
    lesson: "What makes it irregular", plus stem changes, spelling changes,
    irregular endings and similar patterns), "Examples" with a sentence and its
    English translation each, "Common mistakes" and "Usage notes and exceptions"
    as lists with Add and Remove — then Save, Revert edits and the same Publishing
    section. A lesson can be saved a section at a time; the status panel lists what
    is missing ("To publish, fix:") and Publish stays disabled until it is ready.
    Publish, "Publish changes" (dialog: "Publish these changes?"), Discard, Archive
    and Restore each confirm in a dialog, exactly as for forms.
  - **Same words, same contrast rules.** Text is primary text, a status is a badge
    with an icon and words, and the page's E2E measures it at 4.5:1 in both themes
    and checks 390 px for sideways scroll. The contained Save and Publish buttons
    carry the same known theme gap; the E2E skips disabled controls (WCAG exempts
    them) and contained buttons, and measures everything else in each region.

---

## Navigation

### Desktop Signed-In Navigation

Use a **top navigation bar only**.

Layout:

```text
[ polyglot logo ]          [ levels ] [ reviews ] [ decks ] [ practice ] [ journey ] [ profile ]
```

- Logo remains on the left.
- Primary navigation remains on the right.
- Profile may include avatar and active-language controls.
- The header uses a solid `bg-header-accent` background (2026-09-30, final revision after two same-day iterations — previously a light, translucent surface blending into the notebook background, then `--accent-primary-hover`, then plain `--accent-primary`/`bg-primary`). `--header-accent` (`#9AC9AE`) is a **dedicated, fixed brand green** — unlike every other accent usage in the app, it does not come from `--accent-primary` and is not overridden by the Appearance Color Palette (Ocean/Amber/Plum) or by dark mode; it reads the same regardless of which accent the learner has chosen, because none of the existing muted sage tones were saturated enough to "pop" the way a universal brand header wants to. Wordmark and nav-link text still use `--accent-foreground`/`text-primary-foreground` (full opacity for the wordmark and active/hover links, `/75` opacity for resting links) — those remain palette-adaptive, but every palette's foreground value is dark enough to stay readable against this light, fixed green.
- No visible bottom border is needed once the header has its own solid color — the color change against the page background already marks the boundary.
- Do not introduce a permanent desktop sidebar unless the product direction explicitly changes.

### Public (Marketing) Header

The landing page and other `(marketing)` pages use `SiteHeader`, which now matches the signed-in header: a solid `bg-header-accent` bar with `text-header-foreground` wordmark and links (`/75` opacity at rest), in both light and dark mode (2026-10-04). It is no longer transparent at the top of the page, and there is no scroll-triggered color change — the bar is the same color at every scroll position. The "Sign up" pill is inverted (`bg-header-foreground text-header-accent`) because the default primary green is too close to the header's own green to read as a button.

### Mobile Navigation

Use bottom navigation for the most important learner destinations:

```text
Home | Learn | Reviews | Practice | More
```

Less-used navigation belongs under **More**.

The exact navigation labels may map to product terminology, but the mobile hierarchy should prioritize frequent learning actions.

---

## Dashboard

The dashboard uses a responsive widget grid.

### General Structure

Recommended visual hierarchy:

1. Greeting / welcome card
2. Lessons and Reviews
3. Progress
4. Review activity / forecast
5. XP / Fluent / tricky-item summaries
6. Practice links
7. Additional widgets
8. Dashboard customization control

### Widget Sizing

Dashboard cards **must not all be forced to the same width or height**.

Widget size should reflect its content.

Examples:

- Lessons: large
- Reviews: large
- Progress: wide
- XP: narrow
- Forecast: medium/wide
- Small statistics: compact
- Charts: wider than simple numeric widgets

The resulting grid should feel composed rather than mechanically uniform.

### Dashboard Customization

Users may:

- Reorder widgets

Users do not currently resize widgets or independently show/hide arbitrary widgets unless that requirement is added later.

Reordering should preserve responsive layout constraints.

### Lessons and Reviews

Lessons and Reviews are the strongest action cards.

They should clearly display:

- Available count
- Short explanatory copy
- Primary action
- Relevant secondary action when applicable

These cards may use stronger warm/accent surfaces than ordinary statistic cards.

### Charts

Charts should match the soft visual language.

- Avoid dense axes and heavy chart chrome.
- Prefer muted grid/label treatment.
- Use semantic tokens.
- SRS charts may use SRS stage colors.
- Forecast charts should remain readable without becoming visually dominant.

---

## Level Page

`/levels/[level]` (spec 10, extended by a 2026-09-29 redesign) identifies the
level, shows the learner's real progress toward it, and lists its curriculum
grouped the way it's actually taught.

### Header

Left: the level's admin-authored name when set (`levels.name` — omitted,
never fabricated, when unset), "Level N", and a content-count line ("12
grammar points · 48 words · 4 lessons") built from the level's real content,
omitted entirely for an empty level.

Right: a compact "Level progress" panel with one bar per content type
(Grammar, Vocabulary), each toward the real unlock threshold
(`domains/srs`'s `LEVEL_UNLOCK_RATIO`/`LEVEL_UNLOCK_MINIMUM_STAGE` — "Familiar
1+", never a different or hardcoded fraction). A bar is omitted for a
content type with no gating items in the level, rather than showing a
meaningless `0/0`.

### Stage Legend and Type Filter

A small legend (colored dot + label) for "Locked", "In Lessons", and each
SRS stage name — stage labels and grouping match `SrsStageBadge` exactly
(every Beginner sub-stage shares one color, both Familiar sub-stages share
the next). Beside it, an "All / Grammar / Vocabulary" filter (ephemeral UI
state, not persisted, never touching the URL).

### Stage Distribution Bar

Directly below the legend and above Grammar, one full-width horizontal bar
answers a different question from the header's two bars: not "how close is
this level to unlocking the next one," but "how is this level's progress
actually distributed right now." It is segmented by count into the same
seven buckets the legend shows (Locked, In Lessons, Beginner, Familiar,
Intermediate, Master, Fluent) — every item in the level, grammar and
vocabulary combined, in one bar. A bucket with zero items renders no segment
at all rather than a sliver; the whole bar is omitted for a level with no
items yet. Both this bar and the header's two progress bars stay — they are
deliberately different visualizations of the same underlying counts, not a
duplicate of each other.

Square corners, deliberately not a rounded pill — it spans edge to edge of
the same content width every other row in this card uses, and a pill shape
doesn't sit well against that mostly-rectangular, straight-edged layout.

### Content Organization

Grammar renders as one flat section, as before. Vocabulary is organized into
one collapsible section per vocabulary group, titled "Lesson N — Group
Name" — the group's `position` **is** the lesson number; this is not a
separately authored field. Each lesson section shows its item count and how
many of its items have reached Familiar+. A group with no published items
yet renders no section at all.

### Card Coloring

The whole card (or list row) fill carries meaning — not a thin edge accent —
using one of three states (`domains/curriculum/level-view.ts`'s
`LevelItemDisplayState`, computed once in the view model,
`components/levels/level-item-style.ts` turning it into classes shared by
grid and list mode):

- **Learned** (has a real progress row) — filled solid with that item's real SRS stage color (the legend's Beginner→Fluent gradient), text color switching to light-on-dark for Master/Fluent's darker greens.
- **In Lessons** — no progress yet, but the item belongs to the _active_ lesson: the earliest vocabulary lesson (by group position) that hasn't been fully taught yet. A light, inviting accent tint with a solid accent border.
- **Locked** — no progress, and either the item is grammar (which has no lesson grouping to be "active" in) or it belongs to a later, not-yet-reached lesson. A muted fill with a **dashed** border — dashed reads as "nothing here yet," not a low-contrast solid color a viewer has to already know to look for.

**A lesson counts as "fully taught" once every one of its items has _some_
progress row** — the real fact that a lesson session enrolled its whole
batch into SRS (architecture.md's Lesson Architecture), not a guess and not
the Familiar+ unlock threshold (a lesson can be fully taught while every
item is still at Beginner). This is a **display-sequencing convention for
the Level page only**: it never gates, changes, or duplicates real lesson
eligibility. A learner using "Choose Group as You Go" can still study any
group next, and clicking straight through to any item's own page always
works regardless of how its card is colored here.

---

## Landing Page

The landing page should be more expressive than the authenticated application.

Preserve the current visual concept:

- Warm graph-paper background
- Centered slogan/hero message
- Multilingual words around the hero
- Languages saying forms of “hello”
- Handwriting/writing-on animation
- Soft muted palette
- Primary green CTA
- Large handwritten typography

The multilingual “hello” writing animation is part of the desired identity and should remain.

Landing-page animation may be richer than normal dashboard animation, but it must remain performant and respect reduced-motion preferences.

---

## Demo Mode

Demo mode should have a persistent but unobtrusive notice.

Example concept:

> **Demo Mode** — Explore Level 1. Create an account to save your progress.

The banner should:

- Match the cozy palette
- Remain visible enough to prevent confusion
- Avoid looking like an error/warning
- Provide a clear account/signup action where appropriate

---

## Learning Item Page

Learning-item pages should feel detailed without becoming visually dense.

### Header

The top center contains:

- Item name
- Primary translation

Below it is a compact anchor-navigation row:

```text
Meaning | Examples | Resources
```

These links scroll to the corresponding page section rather than changing routes.

### Main Desktop Layout

Below the header:

```text
Main learning content            Progress sidebar
```

On mobile, the progress sidebar stacks below the main content.

### Content Order

The main content should generally follow:

1. Meaning / definition
2. Article / part of speech / item metadata
3. Pronunciation and IPA displayed together
4. Context card
5. Examples
6. Creator Notes
7. Your Notes
8. Resources

### Pronunciation

Audio pronunciation controls should sit visually near the IPA/pronunciation information rather than being separated into a distant section.

### Context Card

Context receives its own clear card before examples.

It should explain how the item is actually used rather than merely repeating its dictionary meaning.

### Notes

**Creator Notes** appear before **Your Notes**.

Creator Notes are official learning content.

Your Notes are personal user content and should be visually distinguishable without looking secondary or hidden.

### Resources

Resources appear below Your Notes and may contain approved supporting references or links.

### Progress Sidebar

The progress area may display:

- Core SRS stage
- Speaking stage
- Listening stage
- Other skill progress when available
- Unlock date
- Next review
- Fluent/completion date
- Statistics
- Reset-item action where allowed

Progress information should be scannable and should not overpower the educational content.

---

## Lesson Interface

Lessons use a **full-focus layout**.

Normal application navigation is hidden or minimized while a lesson is active.

### Lesson Header

The current learning item is displayed at the top center.

Provide an explicit exit control.

### Item Content

The current item displays the same major educational information used on its normal item page — same shared `ItemDetailView`/section components (Info/Examples/Resources), but **not** the item page's own shell (`ItemDetailLayout`/`ItemDetailShell`). Spec 18's "hero scrolls away, a compact header fades in" pattern is window-scroll-based and was explicitly rejected here (user decision, 2026-09-30): the word and its tabs stay **permanently pinned** at the top instead, and only the info card beneath them scrolls — see `LessonItemDetailView`. No "Vocabulary Info" / level / position kicker line above the word — that would duplicate the lesson header's own exit bar, which already shows it.

### Item Selector

Available lesson items appear as a row of pills **between the Back and Next buttons** in a single footer row (2026-09-30 — previously stacked in its own row above Back/Next; moved for more vertical room).

The current item must be visually distinct.

Track whether each item has been opened during the current ephemeral lesson session.

### Quiz Availability

The lesson quiz action appears only after every lesson item has been opened at least once.

The UI may visually communicate which items have and have not yet been viewed.

### Lesson Exit

Because unfinished lessons are intentionally ephemeral:

- Exiting does not imply saved lesson progress.
- Refreshing does not imply saved lesson progress.
- The interface should make destructive exit behavior understandable where necessary.

---

## Review Interface

Reviews use a distraction-free, Bunpro-inspired layout.

There is **no large card around the central review word**.

### Desktop Structure

```text
Exit                [ progress bar ]                Session stats

                         gato

                    [ answer input ]

               [ á ] [ é ] [ í ] [ ó ] [ ú ] [ ü ] [ ñ ]

                       Submit
```

### Top Bar

**Top left**

- Exit

**Top center**

- Review progress bar

**Top right**

- Remaining items
- Accuracy percentage
- Other compact session statistics when useful

### Input

- The answer field sits directly below the prompt.
- Provide clickable Spanish accented-character helpers:
  - á
  - é
  - í
  - ó
  - ú
  - ü
  - ñ
- These helpers insert the character into the active answer input.

### Keyboard Behavior

`Enter` is the primary review hotkey.

Expected behavior:

1. Enter submits the current answer.
2. After feedback is displayed, Enter advances to the next question.

Do not require mouse interaction for normal review flow.

### Correct Feedback

Correct responses may use:

- Green feedback
- Check animation
- Brief positive transition

Feedback should be clear and fast.

### Incorrect Feedback

Incorrect responses should:

- Use error styling
- Clearly show that the answer was incorrect
- Reveal supporting item information below the input
- Show what the learner entered
- Show the expected/correct answer
- Explain what was wrong where that information is available

The feedback area should expand below the central review interaction rather than navigating away.

Incorrect feedback should educate, not merely flash red.

---

## Grammar Practice Setup (spec 28, 2026-12-13)

`/practice/conjugation` is the setup page for Grammar conjugations, reached from the Practice hub's Grammar conjugations card. All of its state is in the address (`?mode=`, `?tense=`, `?type=`, and one `?verb=` for each ticked verb), so every choice is a plain link or a GET form — shareable, working with the Back button, and working without JavaScript — and the page never writes anything.

- **Locked.** While Grammar Practice is locked the page shows the requirement, an "n / 7 verbs" meter and three actions ("Start lessons", "Do reviews", "Back to Practice") — and nothing about the learner's verbs. The hub card says the same in the same words: a "Locked" badge beside the title, the requirement and meter in the body, and a disabled "Locked" button where "Set up" will be. "Start lessons" is the secondary button variant on purpose: the default variant's text is 3.7:1 on its fill in the light theme, a token issue that predates this page and is listed in the progress tracker.
- **Open.** In order: "Where you stand" (vocabulary eligibility beside conjugation progress — two different systems, kept visibly apart — with a count per state and the percentage mastered), "Choose what to practice" (mode pills, verb-type filters, the verb list), and a session preview whose sentence is the server's answer for the current choices. The preview is sticky beside the list on a wide screen and sits below it on a phone.
- **A state is never color alone.** Every verb and tense carries a badge with an icon and words: Locked, No content yet, New, Review due, Scheduled, Content not available yet (an item that has its stage but whose sentences are not published yet — an hourglass, never "Locked"), Mastered. They use existing tokens only (tints and outlines of `--muted`, `--primary`, `--state-warning`, `--secondary` and `--srs-master`), with primary text on each, and a locked verb says what unlocks it.
- **Text contrast.** Every sentence on the page is primary text, never `--text-muted`, because the words are the content (see Accessibility). The page's E2E measures every text region at 4.5:1 or better, in both themes.
- **Specific items** is a GET form: a native checkbox for each verb that can be practiced (none for locked or content-less ones), an "Update selection" button, and the ticked ids in the address. The boxes are re-created whenever the address changes (their `key` follows the server's answer), because a checkbox the browser has touched ignores a later `defaultChecked`, which left Back and Forward showing boxes that disagreed with the preview.
- **Start session** is a link to the session whenever a lesson or an exercise is ahead (the secondary variant, for the reason above); otherwise it is a disabled button with the reason beside it. A new verb's row says "Lesson first" or "Lesson done" beside its state, and the preview's sentence counts the lessons ("You'll begin with a short lesson that ends with a quiz." or "…N short lessons, each ending with a quiz.") and, when the choice is larger than one session, how many conjugations will wait for a later one. A "Your lessons" region (shown only once there is a completed lesson) links each one to its replay. The stage names are the owner's (spec 28 §23, 2026-12-15) and live in one constant: "Stage 1 · Chart", "Stage 2 · Simple sentences", "Stage 3 · Complex sentences", "Mastered".
- **Session size and Mastered practice.** Two more filter groups of plain links, like the others: "Session size" (5, 10 or 20 items; 10 is the default and is left out of the address) and — only in the modes that can hold Mastered items (Mastered and Specific) — "Practice mastered items with" (Chart, Simple sentences, Complex sentences, All three; the chart is the default). Specific mode's form carries both as hidden fields. The overview's "Content not available yet" count appears only while something is waiting.

---

## Grammar Practice Lessons (spec 28 Unit 4, 2026-12-14/15)

A lesson is a focus screen, outside the app shell like the vocabulary lessons: `/practice/conjugation/session` (the same address teaches the next lesson on each visit), with a completed lesson re-read at `/practice/conjugation/lessons/<group or verb id>?tense=` inside the ordinary shell. Nothing is written until the quiz is finished and the server confirms it; leaving or reloading mid-lesson records nothing, and the lesson starts again from the reading.

- **Reading.** A header with the exit control and the lesson's title ("Regular -AR verbs · Present indicative", or "tener — to have" for an irregular verb's own), then the lesson in the order a learner needs it: when the tense is used, how the endings work (or what makes the verb irregular), the chart (every form split into stem and ending, with the pronunciation control beside each form), the examples with their translations, common mistakes, and usage notes and exceptions. The footer holds **Start quiz** — always one tap away, with nothing to tick first — and a sentence saying every form will be typed and accents matter.
- **A change is never color alone.** In the chart the ending is bold and underlined; where a form departs from the regular pattern the underline is wavy **and** the row says so in words. A form no pattern applies to is shown whole rather than split by a guess.
- **Quiz.** One form at a time, typed, in the chromeless layout the vocabulary quiz uses: the prompt (verb, tense, subject) and the answer box stay put, and the feedback sits in a separate region so nothing moves when it appears. The Spanish character helpers are offered beside the box. A wrong answer says "Not quite", shows exactly what was expected — accents included — and says the form comes back later; a right one says so with an icon and words. The header's tally ("1 / 6 · 50%": forms answered right so far, and correct answers over all answers) and the next question are held back until the feedback has been seen, so the screen never changes under the learner's eyes. An empty answer does nothing: it is not an attempt and shows no error.
- **Done.** "Lesson complete" with the accuracy (correct answers over all answers, so one slip in seven reads 86%), how many lessons are still waiting in this session, and the way on: **Next lesson** when one is waiting (with "Back to Grammar Practice" beside it), otherwise **Back to Grammar Practice** with "Return to Dashboard". When no lesson is left and exercises follow, it says "That was the last lesson in this session. Time to practice what you learned." and the first action is **Start practice** (the session address, which now begins with the first chart). While the completion is being saved the screen says so; if saving fails it says that too, and that nothing was kept.
- **Not available.** Nothing to teach or practice (no lesson, no exercise): "Nothing to practice right now" and the way back. A failure a retry may fix offers **Try again**; any other offers to start the lesson again.
- **Replay** is the lesson alone: the same body under "Lesson you've completed", a "← Grammar Practice" link back to the setup page, no quiz, nothing recorded. A lesson the learner has not completed or that is not published is the ordinary Not Found page.
- **Primary actions are the secondary variant** (Start quiz, Continue, Next lesson, Back to Grammar Practice, Try again), so every label reaches 4.5:1 in both themes — see the setup page above. The screens' E2E measures the reading, the wrong-answer feedback and the completion screen at 4.5:1 in both themes and checks 390 px for sideways scroll.

---

## Grammar Practice Exercises (spec 28 Units 5–8, 2026-12-15)

The same address, `/practice/conjugation/session`, runs the exercises once no lesson is ahead, in the same chromeless focus layout as the lessons. Every screen has the exit control ("Exit exercise") and "Exercise n of m"; the heading is the verb, with its meaning and "Present indicative · Stage 2 · Simple sentences" beneath it. Nothing is recorded as a stage change until an exercise is finished.

- **Chart (Stage 1).** The whole chart at once: one labelled input per subject. **Enter walks down the rows and, on the last, to "Check answers" — it never submits by itself**, so a half-typed chart is never checked by accident; the button is disabled until something is typed. After a check, rows that were right become locked ("Correct:" for a screen reader), and each wrong row comes back empty with what it was ("You entered “hablé”." or "You left this empty."), what was expected, and "Type it again."; it is announced as a status and the first such row has focus.
- **Sentences (Stages 2 and 3).** One sentence at a time with its blank as an inline input, the infinitive in brackets after it, the Spanish character helpers, and "n / 6 sentences". A **simple** sentence shows its translation; a **complex** one keeps it behind a free "Show translation" button (and shows it once the learner has answered). An empty answer does nothing. Feedback sits in a bar fixed to the bottom with **Continue** (Enter works too); "Not quite" shows what was entered and expected and says the sentence will come back later, and the next sentence is held back until the feedback has been seen.
- **Result.** "Clean run!" or "Exercise finished", "5 of 6 right on the first try.", and where the item went in words — "Moved up to Stage 3 · Complex sentences. Next review in 3 days.", "Back to Stage 1 · Chart. Next review in 4 hours.", "Staying at Stage 1 · Chart…", "Mastered! You won't need to review this one again." — with "Worth another look" listing each missed form beside what was entered. Supplemental practice says "Supplemental practice: your stage and schedule didn't change." The next action is "Next exercise" or "See summary".
- **Summary.** "Session complete", the number of exercises, "Clean runs" and "Right first time" (supplemental exercises are labelled and left out of both), one line per exercise, and "Practice again" and "Back to Grammar Practice". There is no XP or streak line: neither exists for Grammar Practice.
- **Leaving.** "Leave this exercise?" says the answers are kept for a day and the progress doesn't change until the exercise is finished; **Keep practicing** and **Leave exercise**. A failure says "Something went wrong" and, as plainly, that the stage only changes when an exercise is finished; a retry-able failure offers **Try again**, any other **Start again**.
- **Contrast.** Every action is the secondary variant and every sentence is primary text. The exercise E2E measures the chart with a miss, the sentence feedback, the result and the summary at 4.5:1 in both themes and checks 390 px for sideways scroll; the only text left out is the shared character helpers (2.70:1 on the light page, the shared muted token, reported on its own).
- **Item page.** Beneath a verb's vocabulary progress, a "Grammar Practice" section with its own heading and a small table (Tense, Stage, Next practice, Right first time, Exercises done) and an "Open Grammar Practice" link — shown only once Grammar Practice is unlocked, and kept visibly apart from the vocabulary stage.
- **Settings → Danger Zone.** A "Reset Grammar Practice" card with a confirmation dialog that says what goes (lessons, stages, review dates, mastery, statistics) and what stays (vocabulary and grammar progress), in the same pattern as the other panels.
- **Admin → Conjugations → a verb → "Practice sentences for Stage 2 and 3".** Two sections ("Simple sentences · Stage 2", "Complex sentences · Stage 3"), each saying in words whether it is ready ("Ready: every subject has a published sentence…" or "Not ready: still needs a published sentence for …"), and one card per subject listing its sentences (text, translation, answer, accepted answers, "Available from level", and the status in words) with Edit, Publish, Archive, Restore and Delete as the person's role allows; deleting asks first. A new or edited sentence is a small form (sentence with `___`, translation, answer, other accepted answers, available-from level) whose refusals — a missing or repeated blank, an empty answer — are shown in words above the sections.

---

## Settings Save Controls

Every Settings field that stages a change (`SettingSaveControls`) keeps its Save and Cancel buttons on screen at all times and disables them until there is something to save (2026-10-04). Controls must not mount or unmount as state changes, because that moves everything below them. The button label stays constant ("Save"); progress and result text ("Saving…", "Saved", an error) appears beside the buttons without changing the row's height.

### Privacy settings (spec 27, 2026-10-17)

Settings → Privacy holds the analytics consent switch, built from the ordinary Settings toggle and its always-visible Save and Cancel. Three rules are specific to it:

- **The switch is off for anyone who has not chosen.** A pre-checked opt-in is a defect; "unknown" and "declined" both show off.
- **Saving can be refused as stale.** If the choice was changed from another device since the page loaded, saving an acceptance shows "changed on another device" in the usual status line beside the buttons and leaves the draft alone; a withdrawal always saves. The message is plain text, never colour alone.
- **The wording is versioned.** The explanation beside the switch (what may and may not be recorded, what withdrawing does and does not do) is covered by `ANALYTICS_POLICY_VERSION`. When the notice changes, a short status line above the switch says the earlier choice no longer counts. A sandbox persona sees an explanation instead of a switch.

---

## Accent Input Controls

Reusable text-input components used for Spanish answers should support optional accent helpers.

Accent helpers must:

- Be keyboard accessible
- Insert at the current caret position where practical
- Not erase existing input
- Work on touch devices
- Remain visually secondary to the main answer field

Future languages may provide their own configured character helpers rather than hardcoding Spanish accents into every input component.

---

## Celebrations

Important milestones may use larger celebratory presentation.

Examples:

- Level unlock
- Fluent milestone
- Achievement earned
- Important test completion

### Level-Up Modal

When a learner returns to the dashboard after earning a new level, show a larger animated modal.

The modal should communicate:

- Newly unlocked level
- Milestone/celebration message
- Everything newly unlocked with that level

This may include:

- Lessons
- Practices
- Tests
- Other features/content

Celebration should feel rewarding without blocking normal use for an excessive amount of time.

---

## Animation

Polyglot should feel **polished and highly animated**, but complex illustration/graphic-heavy animation should be added deliberately later rather than improvised during ordinary feature implementation.

Use:

- CSS/Tailwind for simple transitions
- Motion for richer UI animation

Appropriate animation includes:

- Card entrances
- Hover/tap states
- Progress changes
- Number/count transitions
- Page/section entrances
- Correct/incorrect feedback
- Modal transitions
- Level-up celebrations
- Landing-page writing effects
- Dashboard widget reordering

Do not invent elaborate mascots, illustrations, particle systems, or major graphic sequences without an explicit design step.

### Motion Rules

- Animations must never control authoritative business logic.
- Learning progress should save independently of animation completion.
- Keep frequent review interactions fast.
- Respect `prefers-reduced-motion`.
- Reduced-motion mode must preserve all functionality and information.

---

## Interface States

Every view that loads data has four states. All four are part of the design, not fallbacks bolted on afterward. A view shipped with only its success state is incomplete.

### Loading

- Use skeleton placeholders matching the shape and approximate size of the content they replace, so layout does not shift when data arrives.
- Skeletons use a subtle surface tone and a slow pulse, disabled under reduced motion.
- Never use a full-page spinner for a partial data load. Keep the surrounding layout stable and load regions independently.
- Do not show a loading state for content expected to resolve almost immediately; a flash of skeleton is worse than a brief pause.

### Empty

- Empty is a designed state with an explanation and a next action, not a blank region.
- Say why it is empty and what to do about it. "No reviews due" with the time of the next one is useful; an empty box is not.
- Distinguish "nothing yet" from "nothing matches your filter". These need different copy and different actions.
- Zero reviews due is a success state, not a failure. It should feel like an accomplishment.

### Error

- Say what failed and what the user can do. Never surface a raw error code or stack trace.
- Distinguish recoverable errors, which offer a retry, from permanent ones, which offer a route out.
- Errors are shown in place, scoped to the region that failed. One failed widget must not blank the dashboard.
- Never communicate an error by color alone. Pair the color with an icon and text.
- An error during a learning session must state clearly whether progress was saved. Ambiguity about saved progress is the worst possible message.

### Success

The normal populated state, as specified throughout this document.

---

## Frontend Performance

Animation quality is a product goal, and animation quality is mostly a performance problem.

### Budgets

| Metric                         | Target                                           |
| ------------------------------ | ------------------------------------------------ |
| Largest Contentful Paint, p75  | under 2.5 s                                      |
| Interaction to Next Paint, p75 | under 200 ms                                     |
| Cumulative Layout Shift        | under 0.1                                        |
| Animation frame rate           | 60 fps, no dropped frames during review feedback |

### Rules

- Animate only `transform` and `opacity`. Animating layout properties forces reflow and drops frames.
- Reserve space for images, media, and asynchronously loaded content so nothing shifts on arrival.
- Fonts load with a defined display strategy and a metric-compatible fallback, so text is readable during load and does not reflow when the font arrives.
- Load heavy client-only libraries dynamically. Animation and charting libraries must not sit in the initial bundle for routes that do not use them.
- Prefer Server Components. Push client boundaries as low in the tree as possible.
- Review interactions must feel instantaneous. Never gate the next question on an animation completing.
- Serve media in modern formats with explicit dimensions and long cache lifetimes.

---

## Responsive Layout

Use a mobile-first responsive system.

### Desktop

- Top navigation
- Multi-column dashboard grid
- Main-content + progress-sidebar item pages

### Tablet

- Preserve generous spacing
- Use large tap targets
- Support landscape layouts well
- Leave sufficient room for future handwriting/writing interfaces
- Prepare layouts for future Apple Pencil features without implementing Pencil-only functionality yet

### Mobile

- Bottom primary navigation
- Dashboard widgets stack/reflow naturally
- Item progress sidebar stacks below content
- Review input and accent controls remain comfortably tappable
- Full-focus lessons/reviews use nearly the full viewport

Avoid shrinking desktop layouts until they become cramped.

Recompose them for smaller screens.

---

## Icons

Use **Lucide React** for normal interface icons.

Guidelines:

| Context              | Size      |
| -------------------- | --------- |
| Inline               | `h-4 w-4` |
| Buttons / navigation | `h-5 w-5` |
| Major card icon      | `h-6 w-6` |

Use stroke-based icons consistently.

Custom illustrations and graphics are allowed for:

- Landing-page artwork
- Achievements
- Milestones
- Celebrations
- Future branded learning graphics

Do not mix multiple general-purpose icon libraries.

---

## Accessibility

The cozy visual style must not reduce usability.

- Maintain sufficient text/background contrast.
- **Muted text (`--text-muted`) is not for sentences that carry meaning.** In the light theme it is `#97938A`: 3.1:1 on a white card and 2.7:1 on the page, below the 4.5:1 that AA asks of body-size text (the dark theme's is 6.4:1 and 7.3:1). Where the words are the content — the System tab's explanations — use primary text and let size and weight carry the hierarchy. The idle sidebar links and page descriptions already use muted text and are below AA in the light theme; new UI should not add to them, and the System tab's own E2E fails if any of its text is under 4.5:1.
- Do not communicate SRS stage, correctness, or learning type through color alone.
- Preserve visible keyboard focus.
- Review flow must be fully keyboard operable.
- Touch targets must be appropriately sized.
- Respect reduced-motion preferences.
- Use semantic HTML and accessible shadcn/Radix primitives.
- Decorative handwritten background text must not interfere with screen-reader navigation.
- Decorative language text should be hidden from assistive technology when it does not add content.

---

## Visual Invariants

New UI must follow these rules:

1. Preserve the warm, notebook-like Polyglot identity.
2. Do not replace the palette with generic blue/purple SaaS colors.
3. Green remains the primary brand/action color.
4. Vocabulary uses blue and grammar uses red when category color is needed.
5. SRS progression moves from lighter green to darker green.
6. The graph-paper background remains a recurring brand motif.
7. Dashboard widgets may have different sizes based on content.
8. Do not force every dashboard card into an identical grid cell size.
9. Desktop application navigation remains top-based rather than sidebar-based.
10. Lessons and reviews use focused learning layouts rather than ordinary dashboard shells.
11. The existing handwritten font remains the primary visual voice.
12. Use semantic color tokens rather than component-level hardcoded colors.
13. Dark mode remains warm and cozy.
14. Animations enhance the experience but never determine learning state.
15. Highly elaborate graphics/animations require an explicit design decision rather than being improvised by the implementation agent.
16. Responsive layouts recompose content rather than merely shrinking desktop UI.
17. New components should look like they belong beside the existing dashboard and landing-page screenshots.

---

## Reference Direction

When there is uncertainty about visual styling, prefer the existing Polyglot screenshots/current implementation over generic shadcn defaults.

The goal is not to make Polyglot look like a standard shadcn application.

shadcn supplies accessible component behavior; **Polyglot's palette, typography, spacing, surfaces, background pattern, animation, and learning-state presentation define the product's identity**.

> **Header in dark mode (2026-10-03):** the fixed `#9AC9AE` header was too bright against the charcoal dark background, so dark mode now overrides `--header-accent` to `#34463D` and uses the new `--header-foreground` (light cream) for wordmark/nav text. Still not palette-adaptive.
