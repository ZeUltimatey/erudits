import { join } from "node:path";
import { button, expect, MEDIA, sees, test } from "./fixtures";

const filled = ".media-field[data-filled=true]";

test("editing a question keeps text and files", async ({ host, game }) => {
  const page = await host(`/admin/games/${game.id}`);
  const open = (text: string) => page.locator(".ed-open", { hasText: text }).click();
  const files = page.locator(".media-field input");
  await open("galvaspilsēta");
  await files.nth(0).setInputFiles(join(MEDIA, "karogs.png"));
  await files.nth(1).setInputFiles(join(MEDIA, "melodija.mp3"));
  await files.nth(2).setInputFiles(join(MEDIA, "kustiba.mp4"));
  await page.locator(".ed-field textarea").fill("Kura ir galvaspilsēta tagad?");

  await open("Vai Saule");
  await expect(page.locator(filled)).toHaveCount(0); // Nothing leaks into the next question.
  await open("galvaspilsēta tagad");
  await expect(page.locator(filled)).toHaveCount(3);

  await button(page, "Saglabāt").click();
  await sees(page, "Jautājums saglabāts");
  await page.reload();
  await expect(page.locator(filled)).toHaveCount(3);
  await sees(page, "galvaspilsēta tagad?");

  await button(page, "Noņemt: Video").click();
  await button(page, "Saglabāt").click();
  await sees(page, "Jautājums saglabāts");
  await page.reload();
  await expect(page.locator(filled)).toHaveCount(2);
});

test("a new round with a new question", async ({ host, game }) => {
  const page = await host(`/admin/games/${game.id}`);
  const round = page.locator(".ed-nav section", { hasText: "Mana kārta" });
  await button(page, "Jauna kārta").click();
  await page.locator(".ed-field input").first().fill("Mana kārta");
  await round.getByRole("button", { name: "Jauns jautājums" }).click();
  await page.locator(".ed-field textarea").fill("Vai tas strādā?");
  await page.getByLabel("1. atbilde", { exact: true }).fill("Jā");
  await page.getByLabel("2. atbilde", { exact: true }).fill("Nē");
  await button(page, "Saglabāt").click();
  await sees(page, "Jautājums saglabāts");
  await page.reload();
  await expect(round.getByText("Vai tas strādā?")).toHaveCount(1);
  await expect(page.locator(".ed-answer")).toHaveCount(2);
});

test("list of games: copy, delete, open, create", async ({ host, game }) => {
  const page = await host("/admin/games");
  const card = page.locator(".game-card", { hasText: game.title });
  await card.first().getByRole("button", { name: /Kopēt|Dublēt/ }).click();
  await button(page, "Jā").click();
  await expect(card).toHaveCount(2);
  await card.filter({ hasText: "(kopija)" }).getByRole("button", { name: /Dzēst/ }).click();
  await button(page, "Jā").click();
  await expect(card).toHaveCount(1);

  await card.getByRole("button", { name: "Sākt" }).click();
  await button(page, "Atvērt spēli").click();
  await page.waitForURL("**/admin/panel/**");
  await sees(page, "Vadības panelis");

  await page.goto("/admin/games");
  await button(page, "Jauna spēle").click();
  await sees(page, "Par spēli");
});
