import type { RateLimitPolicy, RateLimitPolicyName } from "./types";

/**
 * Named, centralized rate-limit policies (spec 08 §54). Call sites reference
 * a policy by name — never raw window/count numbers. `lesson-complete` is
 * the policy spec 07 unit 6 will consume once it exists; add further
 * policies here as their real consumers land, not speculatively ahead of them.
 */
export const RATE_LIMIT_POLICIES: Record<RateLimitPolicyName, RateLimitPolicy> =
  {
    "lesson-complete": {
      windowSeconds: 60,
      maxRequests: 5,
      failOpen: false,
    },
    // Spec 09 §13 — every authoritative review submission (each question
    // answered, not just each item completed) goes through this. Generous
    // enough for real interactive keyboard-driven use (spec 09 §16's "Enter
    // remains the primary review hotkey" implies rapid consecutive
    // submissions are normal, unlike a once-per-lesson completion), while
    // still bounding abuse. Fails closed like every other progress-affecting
    // mutation (spec 09 §13's explicit requirement).
    "review-submit": {
      windowSeconds: 60,
      maxRequests: 60,
      failOpen: false,
    },
    // Spec 11 (rewrite) — ordinary Admin mutations (create/edit/save-draft/
    // move/reorder/archive/delete/duplicate-resolution). Generous for real
    // interactive editing, still bounded against a compromised session
    // (architecture.md's "blast-radius containment" rationale).
    "admin-mutation": {
      windowSeconds: 60,
      maxRequests: 30,
      failOpen: false,
    },
    // Publishing (including bulk publish) is the highest-impact Admin
    // mutation — it's what actually changes what learners see — so it gets
    // its own, tighter policy rather than sharing "admin-mutation"'s budget.
    "admin-publish": {
      windowSeconds: 60,
      maxRequests: 10,
      failOpen: false,
    },
    // Spec 26 Unit 6 — changing another account's role. The most privileged
    // thing the console does (a role decides who may publish, read the logs,
    // or change roles), so it gets its own tight budget instead of sharing
    // "admin-mutation"'s: a compromised session cannot churn roles, and an
    // Admin working through a handful of people never comes near it.
    "admin-role-change": {
      windowSeconds: 60,
      maxRequests: 10,
      failOpen: false,
    },
    // Spec 26 Unit 6 — listing and searching accounts. Enumerating who has an
    // account is itself sensitive, so every read is counted. Sized for a person
    // typing into the search box (React Admin debounces it) and paging — not for
    // a script walking the whole table.
    "admin-user-search": {
      windowSeconds: 60,
      maxRequests: 30,
      failOpen: false,
    },
    "sandbox-mutation": {
      windowSeconds: 60,
      maxRequests: 30,
      failOpen: false,
    },
    // Spec 14 — learner-owned deck writes (create/rename/add/remove/reorder/
    // delete). Deck content is not learning progress, but it is still
    // user-owned data a compromised session could churn, so it is bounded on
    // the same "blast-radius containment" reasoning as the admin policies.
    "deck-mutation": {
      windowSeconds: 60,
      maxRequests: 30,
      failOpen: false,
    },
    // Spec 14 — one graded deck-practice answer. Sized like "review-submit"
    // because the interaction is the same shape: rapid consecutive
    // keyboard-driven submissions are normal. Fails closed to match every
    // other policy here; a practice session is supplementary, so refusing it
    // while the limiter is unreachable costs the learner no progress.
    "deck-practice-answer": {
      windowSeconds: 60,
      maxRequests: 60,
      failOpen: false,
    },
    // Spec 28 Units 5-7 — beginning a Grammar Practice exercise, submitting
    // answers to it, and logging a finished session. Sized like "review-submit":
    // a chart is checked a handful of answers at a time and a sentence exercise
    // one answer at a time, at keyboard speed. Fails closed like every other
    // progress-affecting write; an answer refused while the limiter is
    // unreachable is simply asked again, and nothing is lost.
    "conjugation-exercise": {
      windowSeconds: 60,
      maxRequests: 60,
      failOpen: false,
    },
    // Spec 15 — finishing onboarding. A learner does this once, so the limit
    // only needs to be generous enough to absorb a double-click and a retry.
    // Fails closed like every other policy here; the underlying write is
    // already exactly-once, so a refusal costs nothing but a retry.
    "onboarding-complete": {
      windowSeconds: 60,
      maxRequests: 10,
      failOpen: false,
    },
    // Spec 16 — choosing or changing the curriculum mode (and the Theme
    // mode's selected theme). Not progress-affecting: it writes one settings
    // row and can never touch SRS state or unlocks. Still bounded on the same
    // "blast-radius containment" reasoning as "deck-mutation", and still
    // fails closed, since a refused preference change costs a retry and
    // nothing else.
    "curriculum-preference": {
      windowSeconds: 60,
      maxRequests: 20,
      failOpen: false,
    },
    // Spec 20 — ordinary Settings field saves (Name, and further Account/
    // General fields as later units add them). Not progress-affecting, but
    // still bounded on the same "blast-radius containment" reasoning as
    // "curriculum-preference", and fails closed for the same reason: a
    // refused save costs the learner a retry, nothing else. Settings Security
    // calls for *stronger* limits on genuinely sensitive/destructive actions
    // (username change, password change, resets, account deletion) — those
    // get their own tighter policy as each ships, rather than sharing this one.
    "account-settings": {
      windowSeconds: 60,
      maxRequests: 20,
      failOpen: false,
    },
    // Settings Security explicitly calls out username change for a *stronger*
    // limit than ordinary settings ("sensitive/destructive settings require
    // stronger rate limits"), since a tight loop of claim attempts is exactly
    // how a compromised session would probe for available names.
    "username-change": {
      windowSeconds: 60,
      maxRequests: 5,
      failOpen: false,
    },
    // Spec 20 Danger Zone — the tighter policy this file already anticipated
    // ("resets, account deletion get their own tighter policy"). Covers every
    // Reset Grammar/Vocabulary variant (Main/Ghost/Leech/CEFR), Reset to
    // Level, Manual Streak, and Reset Dismissable Warnings — all genuinely
    // destructive, all gated behind their own confirmation dialog already, so
    // this exists purely as the server-side backstop against a compromised
    // session looping the action, not against normal interactive use.
    "danger-zone-reset": {
      windowSeconds: 60,
      maxRequests: 5,
      failOpen: false,
    },
    // Spec 20 Danger Zone — Reset Entire Account (and Delete Account's own
    // request step, once it ships). The same "sensitive/destructive settings
    // require stronger rate limits" escalation "username-change" already
    // gets over "account-settings" — this is the single most destructive
    // per-account operation short of deletion itself, so it gets the
    // tightest budget in this file rather than sharing "danger-zone-reset"'s
    // with the five narrower, per-category reset operations.
    "danger-zone-account-reset": {
      windowSeconds: 60,
      maxRequests: 2,
      failOpen: false,
    },
    // Spec 27 Unit 27.3 — the browser telling the server a session started
    // (`lesson_started`, `review_session_started`, `onboarding_started`). A
    // learner starts a handful of sessions a minute at the very most, so this is
    // generous for a person and tight for a script. It fails closed, which for
    // analytics means the event is simply not recorded: nothing here is
    // progress, and losing an analytics event costs the learner nothing.
    "analytics-intent": {
      windowSeconds: 60,
      maxRequests: 30,
      failOpen: false,
    },
    // Spec 27 Unit 27.7 — the public health probes, keyed by a hash of the
    // caller's address. Both fail OPEN, unlike every policy above: a probe that
    // is refused because the limiter's store is down would report an outage
    // that is not there, and the point of the probe is to tell the truth. The
    // external check calls liveness once every five minutes, so the budgets
    // are for someone poking at it, not for the monitor.
    "health-live": {
      windowSeconds: 60,
      maxRequests: 120,
      failOpen: true,
    },
    // Readiness reaches the database, so it is held tighter.
    "health-ready": {
      windowSeconds: 60,
      maxRequests: 30,
      failOpen: true,
    },
  };
