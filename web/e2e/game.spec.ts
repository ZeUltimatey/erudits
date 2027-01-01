import { Page } from "@playwright/test";
import { button, expect, jump, sees, test } from "./fixtures";

/** What the sound or video on a page is doing. */
const media = (page: Page, kind: "audio" | "video") =>
  page.evaluate((tag) => {
    const found = document.querySelector(tag);
    return found && { playing: !found.paused && found.currentTime > 0, silent: found.muted, controls: found.controls };
  }, kind);

test("a question from start to reveal, with points and standings", async ({ panel, player, api, session }) => {
  const host = await panel();
  const [anna, bruno] = await Promise.all([player("Anna"), player("Bruno", { width: 1280, height: 800 })]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "1. kārta no");
  await sees(anna, "galvaspilsēta", 10_000); // The countdown moves on by itself.
  await button(anna, /Rīga/).click();
  await button(bruno, /Liepāja/).click();
  await sees(anna, /Pareizi/); // Everybody has answered, so the answer shows by itself.
  await sees(bruno, "Šoreiz nē");
  const { players } = await api("GET", `/host-state/${session.id}`);
  expect(Object.fromEntries(players.map((p: any) => [p.name, p.points]))).toEqual({ Anna: 1, Bruno: 0 });
  await button(host, /Nākamais jautājums/).click();
  await sees(bruno, "karogs redzams");
  await expect(bruno.locator("img").first()).toHaveJSProperty("complete", true);
  expect(await bruno.locator("img").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100);
});

test("sound and video play on the main screen and wait for a tap on phones", async ({ panel, host: open, player, session }) => {
  const host = await panel();
  const screen = await open(`/admin/screen/${session.id}`, { width: 1600 });
  await screen.getByText("Sākt ekrānu").click();
  const [anna] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "1. kārta no");

  await jump(host, "Klausies!");
  await sees(anna, "Klausies!");
  await expect.poll(() => media(screen, "audio")).toMatchObject({ playing: true, silent: false });
  await expect.poll(() => media(anna, "audio")).toMatchObject({ playing: false });
  await button(anna, "Atskaņot skaņu").click();
  await expect.poll(() => media(anna, "audio")).toMatchObject({ playing: true });
  const preview = await media(host, "audio");
  expect(!preview || preview.silent || !preview.playing).toBe(true);

  await jump(host, "Skaties video!");
  await expect.poll(() => media(screen, "video")).toMatchObject({ playing: true });
  await expect.poll(() => media(anna, "video")).toMatchObject({ controls: true });

  await jump(host, "Attēls un skaņa");
  await sees(anna, "kuras valsts");
  await anna.fill("#answer", "latvija"); // Small letters count too.
  await button(anna, "Iesniegt").click();
  await sees(anna, "Iesniegts");
});

test("test round: answers count without pressing anything else", async ({ panel, player, api, session }) => {
  const host = await panel();
  const [anna, bruno] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "1. kārta no");
  await jump(host, "4. Tests");
  await sees(anna, "4. kārta");
  await button(host, /Sākt testu/).click();
  await button(anna, /Merkurs/).click();
  await button(bruno, "3. jautājums").click();
  await bruno.fill("#answer", "366");
  await expect.poll(async () => (await api("GET", `/host-state/${session.id}`)).players.map((p: any) => p.answers ?? p.answered), { timeout: 8_000 }).toHaveLength(2);
  await expect(host.getByText("atbildēti 1")).toHaveCount(2);
  await button(host, /Beigt testu/).click();
  await sees(anna, "Punkti: 1");
  await sees(bruno, "Punkti: 1");
});

test("handing in a test ends it when everybody is done", async ({ panel, player }) => {
  const host = await panel();
  const [anna, bruno] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "1. kārta no");
  await jump(host, "4. Tests");
  await sees(anna, "4. kārta");
  await button(host, /Sākt testu/).click();
  for (const page of [anna, bruno]) {
    await button(page, "4. jautājums").click();
    await button(page, /Jūnijā/).click();
    await button(page, "Iesniegt testu").click();
    await button(page, "Jā").click(); // Three answers are still missing.
  }
  await sees(anna, "1. vieta");
});

test("buzzers, tiebreak and winners", async ({ panel, host: open, player, session }) => {
  const host = await panel();
  const screen = await open(`/admin/screen/${session.id}`, { width: 1600 });
  await screen.getByText("Sākt ekrānu").click();
  const [anna, bruno] = await Promise.all([player("Anna"), player("Bruno", { width: 1280, height: 800 })]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "1. kārta no");
  await jump(host, "Ieslēdz zummerus");
  await sees(anna, "Ieslēdz zummerus");
  await button(host, "Zummeri").click();
  await sees(anna, "Spied!");
  await sees(bruno, "Spied!");
  await bruno.keyboard.press("Space");
  await sees(screen, "Bruno");
  await sees(host, "nospieda pirmais");
  await button(host, "Nepareizi").click();
  await button(anna, "Spied!").click();
  await expect(host.locator(".cr-buzz b", { hasText: "Anna" })).toBeVisible();
  await button(host, /^Pareizi/).click();

  await host.getByLabel("Izvēlēties Anna").check();
  await host.getByLabel("Izvēlēties Bruno").check();
  await button(host, "Neizšķirts").click();
  await sees(anna, "papildjautājums");
  await sees(screen, "Neizšķirts");
  await button(host, "Beigt spēli").click();
  await button(host, "Jā").click();
  await sees(screen, "Uzvarētāji");
  await sees(anna, "1. vieta");
  await sees(bruno, "2. vieta");
});

test("the host's page is the show: code, full screen, nothing given away", async ({ host: open, player, session }) => {
  const host = await open(`/admin/panel/${session.id}`);
  await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, session.code);
  await sees(host, "Bruno");
  await button(host, /Sākt spēli/).click();
  await expect.poll(() => host.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await sees(host, "galvaspilsēta", 10_000);
  await expect(host.getByText("Redzi tikai tu")).toHaveCount(0);
  await button(host, "Vadības panelis").click();
  await expect(host.locator(".cr-left h2")).toBeVisible();
  await expect.poll(() => host.evaluate(() => !!document.fullscreenElement)).toBe(false);
});

test("pause, extra time and moving on by hand", async ({ panel, player }) => {
  const host = await panel({ width: 412 }); // The host may use a phone too.
  const [anna] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "galvaspilsēta", 10_000);
  const pause = host.locator(".cr-transport .btn").nth(1);
  const time = async () => Number((await anna.locator(".timer b").innerText()).replace(/^0:/, ""));
  await pause.click();
  await sees(anna, "Pauze");
  const before = await time();
  await anna.waitForTimeout(2_000);
  expect(await time()).toBe(before);
  await pause.click();
  await expect(anna.getByText("Pauze")).toHaveCount(0);
  await button(host, "+15 s").click();
  await expect.poll(time).toBeGreaterThan(before + 8);
  await button(host, /Atklāt atbildi/).click();
  await sees(anna, "Nav atbildes");
  await button(host, /Nākamais jautājums/).click();
  await sees(anna, "karogs redzams", 4_000); // Without waiting for the 8 seconds.
});

test("60 players answer at the same moment", async ({ api, session }) => {
  const send = (url: string, body: unknown, headers = {}) =>
    fetch(`${process.env.E2E_API}/api${url}`, {
      method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
    });
  const players: any[] = [];
  for (let i = 0; i < 60; i++) players.push(await (await send("/create-player", { player_name: `P${i}`, instance_id: session.id })).json());
  await api("POST", "/game-flow", { instance_id: session.id, action: "start" });
  await api("POST", "/game-flow", { instance_id: session.id, action: "next" });
  const { state } = await api("GET", `/host-state/${session.id}`);
  const replies = await Promise.all(players.map((p) =>
    send("/player-answers", { player_id: p.id, question_id: state.question.id, round_id: state.round.id, answer: state.question.options[0].id },
      { "X-Player-Id": p.id, "X-Player-Token": p.token })));
  expect(replies.map((reply) => reply.status)).toEqual(Array(60).fill(200));
  expect((await api("GET", `/host-state/${session.id}`)).answered).toBe(60);
});
