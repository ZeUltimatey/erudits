import { test as base, expect, Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join as path } from "node:path";

export { expect };
export const MEDIA = path(import.meta.dirname, "media");
const API = () => `${process.env.E2E_API}/api`;

/** A page with a switch for its internet connection. */
export type Device = Page & { offline: () => void; online: () => Promise<void> };

interface Size { width?: number; height?: number; mobile?: boolean; dark?: boolean }

interface Fixtures {
  /** Calls the API as the host. */
  api: (method: string, path: string, body?: unknown) => Promise<any>;
  /** A fresh test game with every kind of question, not open yet. */
  game: { id: string; title: string };
  /** The same game, open for players. */
  session: { id: string; code: string };
  device: (size?: Size) => Promise<Device>;
  /** The host, signed in. */
  host: (path: string, size?: Size) => Promise<Device>;
  /** The host on the detailed control page. */
  panel: (size?: Size) => Promise<Device>;
  player: (name: string, size?: Size) => Promise<Device>;
}

export const test = base.extend<Fixtures>({
  api: async ({}, use) => {
    await use(async (method, url, body) => {
      const response = await fetch(API() + url, {
        method,
        headers: { Authorization: `Bearer ${process.env.E2E_TOKEN}`, Accept: "application/json", "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      if (!response.ok) throw new Error(`${method} ${url} ${response.status} ${text.slice(0, 200)}`);
      return text ? JSON.parse(text) : null;
    });
  },

  game: async ({}, use) => {
    const suffix = ` ${randomBytes(3).toString("hex")}`;
    const id = execFileSync("php", [path(import.meta.dirname, "seed.php"), process.env.E2E_FOLDER!, "host@example.test", MEDIA], {
      encoding: "utf8", env: { ...process.env, SUFFIX: suffix },
    }).trim();
    await use({ id, title: `TESTA SPĒLE - visi gadījumi${suffix}` });
  },

  session: async ({ game, api }, use) => {
    const code = randomBytes(3).toString("hex").toUpperCase();
    const end = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const { id } = await api("POST", "/activate", { game_id: game.id, code, private: false, end_date: end });
    await use({ id, code });
  },

  device: async ({ browser }, use) => {
    const crashes: string[] = [];
    const contexts: { close: () => Promise<void> }[] = [];
    await use(async ({ width = 412, height = 900, mobile = width < 800, dark = false } = {}) => {
      const context = await browser.newContext({
        baseURL: process.env.E2E_WEB, viewport: { width, height }, locale: "lv", hasTouch: mobile, isMobile: mobile,
        colorScheme: dark ? "dark" : "light",
      });
      contexts.push(context);
      let connected = true;
      let sockets: { close: () => void }[] = [];
      await context.routeWebSocket(new RegExp(`:${process.env.E2E_WS}/`), (ws) => {
        if (!connected) return void ws.close({ code: 4200 });
        const server = ws.connectToServer();
        ws.onMessage((message) => server.send(message));
        server.onMessage((message) => ws.send(message));
        sockets.push({ close: () => { ws.close({ code: 4200 }); server.close(); } });
      });
      await context.route(`${process.env.E2E_API}/**`, (route) => (connected ? route.fallback() : route.abort()));
      const page = (await context.newPage()) as Device;
      page.on("pageerror", (error) => crashes.push(error.message));
      page.offline = () => {
        connected = false;
        sockets.forEach((socket) => socket.close());
        sockets = [];
      };
      page.online = async () => {
        connected = true;
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
      };
      return page;
    });
    await Promise.all(contexts.map((context) => context.close()));
    expect(crashes, "errors in the page").toEqual([]);
  },

  host: async ({ device }, use) => {
    await use(async (url, size = { width: 1440 }) => {
      const page = await device(size);
      await page.addInitScript((token) => localStorage.setItem("TOKEN", token), process.env.E2E_TOKEN!);
      await page.goto(url);
      return page;
    });
  },

  panel: async ({ host, session }, use) => {
    await use(async (size = { width: 1440 }) => {
      const page = await host(`/admin/panel/${session.id}`, size);
      if ((size.width ?? 0) >= 1080) await page.getByRole("button", { name: "Vadības panelis" }).click();
      return page;
    });
  },

  player: async ({ device, session }, use) => {
    await use(async (name, size) => {
      const page = await device(size);
      await page.goto(`/?kods=${session.code}`);
      await page.getByRole("button", { name: "Spēlēt" }).first().click();
      await page.fill("#playername", name);
      await page.getByRole("button", { name: "Pievienoties" }).click();
      await sees(page, "Čau,");
      return page;
    });
  },
});

export const sees = (page: Page, text: string | RegExp, timeout = 8_000) =>
  expect(page.getByText(text).first()).toBeVisible({ timeout });

export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });

/** Jumps to a question or round from the host's list. */
export const jump = async (host: Page, text: string) => {
  await host.locator(".cr-outline button", { hasText: text }).click();
  await button(host, "Jā").click();
};
