import AxeBuilder from "@axe-core/playwright";
import { Page } from "@playwright/test";
import { button, expect, jump, sees, test } from "./fixtures";

/** Readable text, named buttons and no sideways scrolling. */
const check = async (page: Page, where: string) => {
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target} ${n.any[0]?.message ?? ""}`).slice(0, 4).join(" | ")}`), where).toEqual([]);
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(extra, `${where} scrolls sideways`).toBeLessThanOrEqual(0);
  const header = await page.evaluate(() => {
    const element = document.querySelector("header");
    const shown = [...(element?.children ?? [])].filter((child) => child.checkVisibility());
    if (shown.length < 2) return true;
    const [first, last] = [shown[0], shown[shown.length - 1]].map((child) => child.getBoundingClientRect());
    return first.top < last.bottom && last.top < first.bottom && first.right <= last.left;
  });
  expect.soft(header, `${where}: header in one row`).toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${where.replace(/ /g, "-")}.png` });
};

for (const dark of [false, true]) {
  const theme = dark ? "dark" : "light";

  test(`pages are readable, ${theme}`, async ({ device, host, game }) => {
    const phone = await device({ width: 360, height: 740, dark });
    await phone.goto("/");
    await sees(phone, "Cik daudz tu zini");
    await check(phone, `${theme} start phone`);
    const pc = await device({ width: 1440, dark });
    await pc.goto("/");
    await sees(pc, "Cik daudz tu zini");
    await check(pc, `${theme} start pc`);
    const login = await device({ width: 1440, dark });
    await login.goto("/admin/login");
    await check(login, `${theme} login`);

    const admin = await host("/admin/games", { width: 1440, dark });
    await sees(admin, game.title);
    await check(admin, `${theme} games`);
    await admin.goto(`/admin/games/${game.id}`);
    await admin.locator(".ed-open", { hasText: "karogs redzams" }).click();
    await check(admin, `${theme} editor`);
    await admin.setViewportSize({ width: 412, height: 900 });
    await check(admin, `${theme} editor phone`);
  });

  test(`the game is readable, ${theme}`, async ({ host: open, player, session }) => {
    const host = await open(`/admin/panel/${session.id}`, { width: 1440, dark });
    const [anna, bruno] = await Promise.all([player("Anna", { dark }), player("Bruno", { dark })]);
    await sees(host, "Bruno");
    await check(host, `${theme} lobby`);
    await check(anna, `${theme} lobby phone`);
    await button(host, /Sākt spēli/).click();
    await sees(anna, "1. kārta no");
    await button(host, "Pauze").click();
    await check(host, `${theme} round`);
    await check(anna, `${theme} round phone`);
    await button(host, "Turpināt").click();
    await sees(anna, "galvaspilsēta", 10_000);
    await check(host, `${theme} question`);
    await check(anna, `${theme} question phone`);
    await button(anna, /Rīga/).click();
    await button(bruno, /Liepāja/).click();
    await sees(bruno, "Šoreiz nē");
    await button(host, "Pauze").click();
    await check(host, `${theme} reveal`);
    await check(anna, `${theme} right phone`);
    await check(bruno, `${theme} wrong phone`);
    await button(host, "Vadības panelis").click();
    await check(host, `${theme} panel`);
    await button(host, "Turpināt").click();
    await jump(host, "Ieslēdz zummerus");
    await sees(anna, "Ieslēdz zummerus");
    await button(host, "Zummeri").click();
    await sees(anna, "Spied!");
    await check(anna, `${theme} buzzer phone`);
    await button(host, "Beigt spēli").click();
    await button(host, "Jā").click();
    await sees(anna, "1. vieta");
    await check(anna, `${theme} end phone`);
  });
}
