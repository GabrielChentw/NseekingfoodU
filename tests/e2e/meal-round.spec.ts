import { expect, test, type Browser, type Page } from "@playwright/test";
import { call, TEST_NOW } from "../integration/client";

async function party(browser: Browser) {
  const names = ["房主", "小谷", "小田", "小路"];
  const contexts = await Promise.all(names.map(() => browser.newContext({
    baseURL: "http://127.0.0.1:5173", viewport: { width: 390, height: 844 }, reducedMotion: "reduce",
  })));
  const pages = await Promise.all(contexts.map(context => context.newPage()));
  try {
    await Promise.all(pages.map(async (page, index) => {
      await page.goto("/");
      await page.getByLabel("暱稱").fill(names[index]!);
      await page.getByRole("button", { name: "進入美食地圖" }).click();
      await expect(page.getByLabel("你的好友代號")).toBeVisible();
    }));
    const [host, ...guests] = pages;
    for (const [index, guest] of guests.entries()) {
      const code = await guest.getByLabel("你的好友代號").textContent();
      await host!.getByLabel("好友代號", { exact: true }).fill(code!);
      await host!.getByRole("button", { name: "加好友" }).click();
      await guest.getByRole("button", { name: "接受好友" }).click();
      await host!.getByRole("checkbox", { name: names[index + 1] }).check();
    }
    await host!.getByRole("button", { name: "建立房間" }).click();
    await Promise.all(guests.map(guest => guest.getByRole("button", { name: "加入房間" }).click()));
    await expect(host!.getByText("4 人進房")).toBeVisible();
    await host!.getByRole("button", { name: "開始投票", exact: true }).click();
    await Promise.all(pages.map(page => expect(page.getByRole("heading", { name: "想吃哪一家？" })).toBeVisible()));
    return { contexts, pages, host: host! };
  } catch (error) {
    await Promise.all(contexts.map(context => context.close()));
    throw error;
  }
}

async function pick(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "選這家", exact: true }).click();
  await page.getByRole("button", { name: "送出選擇 1/3" }).click();
}

test("four browsers converge on one draw and the next room sees 12 pinecones", async ({ browser }) => {
  await call("fixtureTick", { nowMs: TEST_NOW });
  const { contexts, pages, host } = await party(browser);
  try {
    await Promise.all(pages.slice(0, 3).map(page => pick(page, "紅樓牛肉麵")));
    await pages[3]!.getByRole("button", { name: "放棄投票" }).click();
    for (const page of pages) await expect(page.getByRole("heading", { name: "紅樓牛肉麵", exact: true })).toBeVisible();
    for (const [index, score] of [5, 4, 3].entries()) {
      const page = pages[index]!;
      await page.getByRole("button", { name: score + " 顆松果", exact: true }).click();
      await page.getByRole("button", { name: "送出評分" }).click();
      await expect(page.getByText("已給 " + score + " 顆松果")).toBeVisible();
    }
    await pages[3]!.getByRole("button", { name: "略過" }).click();
    await host.getByRole("link", { name: "返回首頁" }).click();
    await host.getByRole("button", { name: "建立房間" }).click();
    await host.getByRole("button", { name: "開始投票", exact: true }).click();
    await expect(host.getByRole("button", { name: /紅樓牛肉麵.*12 顆松果/ })).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await call("fixtureTick", { resetClock: true });
  }
});

test("a closing shop disappears before an offline deadline settles the remaining ticket", async ({ browser }) => {
  await call("fixtureTick", { nowMs: TEST_NOW });
  const { contexts, pages, host } = await party(browser);
  try {
    await pick(host, "咖哩老師");
    await pick(pages[1]!, "太極飯糰");
    await call("fixtureTick", { nowMs: TEST_NOW + 30_000, clockOnly: true });
    await expect(host.getByRole("button", { name: "咖哩老師", exact: true })).toHaveCount(0);
    const url = host.url();
    await Promise.all(pages.map(page => page.close()));
    await call("fixtureTick", { nowMs: TEST_NOW + 180_000, clockOnly: true });
    const reconnect = await contexts[0]!.newPage();
    await reconnect.goto(url);
    await expect(reconnect.getByRole("heading", { name: "太極飯糰", exact: true })).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await call("fixtureTick", { resetClock: true });
  }
});
