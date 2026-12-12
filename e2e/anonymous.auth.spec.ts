import { test, expect } from "@playwright/test";
import { clerk } from "@clerk/testing/playwright";

test("rail links keep their names, mark the page they open and take one keyboard stop each", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await clerk.loaded({ page });
  const rail = page.getByRole("navigation", { name: "Main", exact: true });
  const search = rail.getByRole("link", { name: "Search", exact: true });
  const library = rail.getByRole("link", { name: "Library", exact: true });
  await expect(search).toHaveAttribute("aria-current", "page");
  await search.focus();
  await page.keyboard.press("Tab");
  await expect(library).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(rail.getByRole("link", { name: "History", exact: true })).toBeFocused();
  await expect(rail.getByRole("link", { name: "Screen", exact: true })).toBeVisible();
  // Signed out, the rail ends in the account card: it opens from the keyboard, and Escape closes it and gives the keyboard back.
  const account = page.getByRole("button", { name: "Account", exact: true });
  const card = page.getByRole("dialog", { name: "Account", exact: true });
  await account.focus();
  await page.keyboard.press("Enter");
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect(account).toBeFocused();
});

test("choosing History dismisses the mobile navigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await clerk.loaded({ page });
  await page.getByRole("button", { name: "Expand panel", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toBeVisible();
  await drawer.getByRole("link", { name: "History", exact: true }).click();
  await expect(page).toHaveURL(/\/history(?:\?|$)/);
  await expect(drawer).toHaveCount(0);
});

test.describe("clerk auth flows", () => {
  test("anonymous user is redirected from protected route to /sign-in", async ({
    page,
  }) => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/sign-in/);
  });

  test("/sign-in and /sign-up stay public when anonymous", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page).toHaveURL(/\/sign-in/);

    await page.goto("/sign-up");
    await expect(page).toHaveURL(/\/sign-up/);
  });
});
