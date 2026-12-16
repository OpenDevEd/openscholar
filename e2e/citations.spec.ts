import { test, expect, type Page } from "./test";
import type { NextFixture } from "next/experimental/testmode/playwright";
import { sendsAnalytics } from "../lib/posthog-options";
import type { Work } from "@sickrin/openalex-sdk/dist/src/types/work";

const paperTitle = "Deterministic citation fixture for result cards";
const paper: Work = {
  id: "https://openalex.org/W9999999999",
  display_name: paperTitle,
  title: paperTitle,
  publication_year: 2024,
  publication_date: "2024-01-01",
  type: "article",
  authorships: [{ author: { id: "https://openalex.org/A9999999999", display_name: "Ada Example" } }],
  primary_location: { source: { id: "https://openalex.org/S9999999999", display_name: "Example Journal" } },
  biblio: { volume: "1", issue: "2", first_page: "3", last_page: "4" },
};

async function showResults(page: Page, next: NextFixture, works: Work[]) {
  let servedServerSearch = false;
  next.onFetch((request) => {
    const url = new URL(request.url);
    if (url.hostname !== "api.openalex.org") return;
    // The paper's own record, which its page reads when a card's link to it is prefetched.
    const record = works.find((work) => url.pathname === `/works/${work.id.split("/").at(-1)}`);
    if (record) return Response.json(record);
    if (url.pathname !== "/works") throw new Error(`Unexpected OpenAlex request: ${url.pathname}`);
    // Next adds this header to requests intercepted on the server.
    if (request.headers.has("next-test-stack")) servedServerSearch = true;
    return Response.json({
      meta: { count: works.length, db_response_time_ms: 0, page: 1, per_page: 10, next_cursor: null },
      results: works,
      group_by: [],
    });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`/results?q=${encodeURIComponent(paperTitle)}`);
  if (process.env.NEXT_PUBLIC_POSTHOG_KEY && sendsAnalytics(new URL(page.url()).hostname)) {
    await page.getByRole("button", { name: "Reject non-essential", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: new RegExp(paperTitle, "i") }).first()).toBeVisible();
  expect(servedServerSearch, "the search must use the fixed server response").toBe(true);
}

test("focus follows the filtered list and does not swap papers when a rating changes", async ({ page, next }) => {
  const rated = (id: string, title: string): Work => ({ ...paper, id: `https://openalex.org/${id}`, title, display_name: title });
  const first = "Distance learning in primary schools";
  const second = "Distance learning in secondary schools";
  await showResults(page, next, [paper, rated("W9999999998", first), rated("W9999999997", second)]);
  const ratings = page.getByRole("combobox", { name: "Your rating" });
  // A closed rating control accepts a number before its menu has ever been opened.
  await ratings.nth(1).press("3");
  await expect(ratings.nth(1)).toHaveText(/^3\b/);
  for (const index of [1, 2]) {
    await ratings.nth(index).click();
    await page.getByRole("option", { name: "4 stars" }).click();
  }

  await page.goto(`/results?q=${encodeURIComponent(paperTitle)}&rated=true`);
  await expect(ratings).toHaveCount(2);
  const focus = page.getByRole("dialog");
  // Enter opens the selected card once. If it also clicks the dialog's first button, the paper
  // loses its rating and vanishes from this filtered list when the dialog closes.
  for (const layout of ["Simple list", "2-column grid"]) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    const card = page.getByRole("button", { name: new RegExp(second) });
    await card.press("Enter");
    await expect(focus.getByRole("heading", { name: second })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(card).toBeFocused();
    await expect(ratings).toHaveCount(2);
  }

  await page.getByRole("button", { name: "Detailed list", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(first) }).click();
  await expect(focus.getByRole("heading", { name: first })).toBeVisible();
  await page.keyboard.press("x");
  await page.keyboard.press("ArrowRight");
  await expect(focus.getByRole("heading", { name: second })).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(focus.getByRole("heading", { name: first })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(ratings).toHaveCount(1);
  await expect(page.getByRole("button", { name: new RegExp(second) })).toBeVisible();
});

test("copies the selected citation from every result-card layout", async ({ page, context, next }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await showResults(page, next, [paper]);
  const resultsUrl = page.url();

  for (const layout of ["Detailed list", "Simple list", "2-column grid", "3-column grid"]) {
    await page.getByRole("button", { name: layout, exact: true }).click();
    await page.getByRole("button", { name: "Cite", exact: true }).first().click();
    const panel = page.getByRole("dialog");
    const text = panel.locator('[aria-live="polite"]');

    for (const style of ["APA 7", "BibTeX"]) {
      await panel.getByRole("button", { name: /^Citation style/ }).click();
      if (style === "BibTeX" && layout === "Detailed list") {
        const field = page.getByRole("combobox", { name: /Search styles or journals/ });
        // The common format and the catalogue style share a saved ID. A screen reader must follow the second row.
        await field.fill(style);
        const second = page.getByRole("option", { name: /^BibTeX/ }).nth(1);
        await expect(second).toBeVisible();
        await field.press("ArrowDown");
        await expect
          .poll(() => second.evaluate((option) => document.activeElement?.ariaActiveDescendantElement === option))
          .toBe(true);
      }
      await page.getByRole("option", { name: style, exact: true }).click();
      await expect(panel).toHaveCount(1);
      const copy = panel.getByRole("button", { name: "Copy", exact: true });
      await expect(copy).toBeEnabled();
      const displayed = (await text.innerText()).trim();
      expect(displayed.replace(/[{}]/g, "").toLowerCase()).toContain(paperTitle.toLowerCase());
      if (style === "BibTeX") {
        expect(displayed).toMatch(/^@\w+\{os_W\d+,/);
      } else {
        expect(displayed).not.toMatch(/^@\w+\{/);
      }
      await page.evaluate(() => navigator.clipboard.writeText(""));
      await copy.click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(displayed);
    }

    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(resultsUrl);
  }
});
