import { Page } from "@playwright/test";
import { button, expect, jump, sees, test } from "./fixtures";

const phone = { width: 360, height: 740 };

/** Nothing is cut off at the side, and the whole button can be tapped. */
const fits = async (page: Page, where: string) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - 360);
  expect(wide, `${where} is wider than the phone`).toBeLessThanOrEqual(0);
  const out = await page.evaluate(() => [...document.querySelectorAll("button, a, input, h1, h2")]
    .filter((e) => e.checkVisibility() && !e.closest(".stage"))
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && (r.left < -1 || r.right > 361); })
    .map((e) => e.textContent || e.getAttribute("aria-label")));
  expect(out, `${where}: cut off`).toEqual([]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/phone-${where}.png` });
};

test("host builds a game on a phone", async ({ host, game }) => {
  const page = await host("/admin/games", phone);
  const card = page.locator(".game-card", { hasText: game.title });
  await fits(page, "games");
  await card.getByRole("button", { name: "Labot spēli" }).click();
  await expect(page.locator(".ed-nav")).toBeVisible();
  await expect(page.locator(".ed-form")).toBeHidden();
  await fits(page, "contents");
  await page.locator(".ed-open", { hasText: "Par spēli" }).click();
  await expect(page.getByLabel("Nosaukums")).toHaveValue(game.title);
  await button(page, "Saturs").click();
  await page.locator(".ed-open", { hasText: "galvaspilsēta" }).click();
  await expect(page.locator(".ed-nav")).toBeHidden();
  await page.locator(".ed-field textarea").fill("Kura pilsēta ir galvaspilsēta?");
  await expect(page.locator(".ed-preview h2")).toHaveText("Kura pilsēta ir galvaspilsēta?");
  await fits(page, "question");
  await button(page, "Saglabāt").click();
  await sees(page, "Jautājums saglabāts");
  await page.goBack();
  await expect(page.locator(".ed-nav").getByText("Kura pilsēta ir galvaspilsēta?")).toBeVisible();
});

test("host runs a game on a phone", async ({ panel, player }) => {
  const host = await panel(phone);
  const [anna] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  await fits(host, "lobby");
  await button(host, "Sākt spēli").click();
  await sees(anna, "galvaspilsēta", 12_000);
  await expect(host.locator(".cr-status")).toContainText("Atbildēja 0 no 2");
  await expect(button(host, "Atklāt atbildi")).toBeInViewport({ ratio: 1 });
  await fits(host, "running");
  await host.getByRole("tab", { name: "Spēles gaita" }).click();
  await jump(host, "Ieslēdz zummerus");
  await sees(anna, "Ieslēdz zummerus");
  await button(host, "Zummeri").click();
  await button(anna, /Spied/).click();
  await expect(button(host, /Pareizi \+/)).toBeInViewport({ ratio: 1 });
  await expect(button(host, "Nepareizi")).toBeEnabled();
  await fits(host, "buzzer");
  await host.setViewportSize({ width: 820, height: 1100 });
  const extra = await host.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(extra, "tablet scrolls sideways").toBeLessThanOrEqual(0);
  if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/phone-tablet.png` });
});

test("player's pages fit a small phone", async ({ panel, player }) => {
  const host = await panel();
  const [anna] = await Promise.all([player("Anna", phone), player("Bruno")]);
  await fits(anna, "player-lobby");
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "galvaspilsēta", 12_000);
  await fits(anna, "player-question");
  await jump(host, "4. Tests");
  await sees(anna, "4. kārta");
  await button(host, /Sākt testu/).click();
  await button(anna, "4. jautājums").click();
  await fits(anna, "player-test");
  await button(anna, "Iesniegt testu").click();
  await fits(anna, "player-confirm");
  await expect(button(anna, "Jā")).toBeInViewport({ ratio: 1 });
});
