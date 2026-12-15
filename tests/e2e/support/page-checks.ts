import { expect, type Locator, type Page } from "@playwright/test";

import { lowestTextContrast, type ContrastSkip } from "./contrast";

/**
 * Checks several specs make of a page the same way: nothing scrolls sideways on
 * a phone, no text falls below 4.5:1 in either theme (code-standards.md), and a
 * screenshot when `E2E_SHOTS_DIR` asks for one.
 */

const SHOTS = process.env.E2E_SHOTS_DIR;

export async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
}

export async function noSidewaysScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function expectScheme(
  page: Page,
  scheme: "light" | "dark",
): Promise<void> {
  await page.emulateMedia({ colorScheme: scheme });
  if (scheme === "dark") {
    await expect(page.locator("html")).toHaveClass(/dark/);
  } else {
    await expect(page.locator("html")).not.toHaveClass(/dark/);
  }
}

/**
 * The regions whose lowest text contrast is under 4.5:1, each with the text that
 * is, so one run reports everything. A region where nothing was measured is a
 * failure too: "nothing was below 4.5" cannot be true of text nobody looked at.
 *
 * `skip` leaves some text out of every region (see {@link ContrastSkip}): the
 * text of disabled controls, which WCAG exempts, and — only where a failure
 * belongs to a shared token that is reported on its own — a narrowly named piece.
 */
export async function textBelowAA(
  page: Page,
  regions: readonly [string, Locator][],
  skip: ContrastSkip = {},
): Promise<string[]> {
  // The shared Button animates its colors, and a color read mid-transition is
  // neither the one a person settles on nor a failure. Wait for whatever is
  // animating to end — not for a fixed time — and skip anything that never ends.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) =>
          Number.isFinite(animation.effect?.getComputedTiming().endTime),
        )
        .map((animation) => animation.finished),
    ),
  );
  const failures: string[] = [];
  for (const [name, region] of regions) {
    const reading = await lowestTextContrast(region, skip);
    if (reading.measured === 0) {
      failures.push(`${name}: no text was measured`);
    } else if (reading.ratio < 4.5) {
      failures.push(
        `${name}: ${reading.ratio.toFixed(2)}:1 on "${reading.text}"`,
      );
    }
  }
  return failures;
}
