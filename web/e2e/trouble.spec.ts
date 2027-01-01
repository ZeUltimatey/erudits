import { button, expect, sees, test } from "./fixtures";

test("a phone that loses signal catches up, and its answer still arrives", async ({ panel, player, api, session }) => {
  const host = await panel();
  const [anna, bruno] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  anna.offline();
  await button(host, "Sākt spēli").click();
  await sees(bruno, "galvaspilsēta", 10_000);
  await anna.online();
  await sees(anna, "galvaspilsēta");

  anna.offline();
  await button(anna, /Rīga/).click();
  await anna.waitForTimeout(900);
  await anna.online();
  await expect.poll(async () => (await api("GET", `/host-state/${session.id}`)).players.find((p: any) => p.name === "Anna").answered, { timeout: 10_000 }).toBeTruthy();
});

test("the main screen keeps the game going when the control page is closed", async ({ panel, host: open, player, session }) => {
  const host = await panel();
  const screen = await open(`/admin/screen/${session.id}`, { width: 1600 });
  await screen.getByText("Sākt ekrānu").click();
  const [anna, bruno] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  await button(host, "Sākt spēli").click();
  await sees(anna, "1. kārta no");
  await host.close();
  await sees(anna, "galvaspilsēta", 12_000);
  await button(anna, /Rīga/).click();
  await button(bruno, /Rīga/).click();
  await sees(screen, "karogs redzams", 16_000);
});

test("a disqualified player is told", async ({ player, api, session }) => {
  const bruno = await player("Bruno");
  const { players } = await api("GET", `/host-state/${session.id}`);
  await api("POST", "/disqualify-player", { player_ids: players[0].id });
  await sees(bruno, "diskvalificēts");
});

test("joining: every mistake is explained in the middle of the screen", async ({ device, player, session }) => {
  const phone = await device();
  const play = () => button(phone, "Spēlēt").first().click();
  await phone.goto("/");
  await phone.fill("#code", "ZZZZZ9");
  await play();
  await sees(phone, "nav atrasta");
  const box = (await phone.locator(".toasts button").first().boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 206)).toBeLessThan(20);
  expect(Math.abs(box.y + box.height / 2 - 450)).toBeLessThan(90);

  phone.offline();
  await play();
  await sees(phone, "Nav savienojuma ar serveri");
  await phone.online();

  const join = /\/api\/join/;
  await phone.route(join, (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<h1>fixing</h1>" }));
  await play();
  await sees(phone, "Serverī radās kļūda");
  await phone.unroute(join);
  await phone.route(join, (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"SQLSTATE secret"}' }));
  await play();
  await phone.waitForTimeout(400);
  await expect(phone.getByText("SQLSTATE")).toHaveCount(0);
  await phone.unroute(join);

  await player("Anna");
  await phone.goto(`/?kods=${session.code}`);
  await play();
  await phone.fill("#playername", "Anna");
  await button(phone, "Pievienoties").click();
  await sees(phone, "jau ir aizņemts");
});

test("the host is told when offline and can start after reconnecting", async ({ panel, player }) => {
  const host = await panel();
  const [anna] = await Promise.all([player("Anna"), player("Bruno")]);
  await sees(host, "Bruno");
  host.offline();
  await button(host, "Sākt spēli").click();
  await sees(host, "Nav savienojuma");
  await host.online();
  await expect(async () => {
    await button(host, "Sākt spēli").click({ timeout: 1_000 });
    await sees(anna, "1. kārta no", 2_000);
  }).toPass();
});

test("unknown page, damaged saved data, signed-out host", async ({ device }) => {
  const page = await device({ width: 1000 });
  await page.goto("/nav-tadas");
  await sees(page, "Šādas lapas nav");
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("currentGame", "{bad");
    localStorage.setItem("currentPlayer", "{bad");
  });
  await page.reload();
  await sees(page, "Cik daudz tu zini");
  await page.goto("/admin/games");
  await page.waitForURL("**/admin/login");
});

test("a broken page offers a way back and the game goes on", async ({ player }) => {
  const anna = await player("Anna");
  anna.removeAllListeners("pageerror");
  const state = { version: 9999, phase: "question", round: { id: "x" }, question: { id: "q", title: "t", options: null }, buzzers: { on: false } };
  await anna.route(/play-state/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ state, me: { answers: {} } }) }));
  await anna.reload();
  await sees(anna, "Kaut kas nogāja greizi");
  await anna.unroute(/play-state/);
  await button(anna, "Ielādēt vēlreiz").click();
  await sees(anna, "Čau, Anna");
});
