import { expect, test, type Browser, type Page } from "@playwright/test";
import { call, TEST_NOW } from "../integration/client";

test.describe.configure({ timeout: 180_000 });

async function party(browser: Browser, checkHome = false) {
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
      await expect(page.getByLabel("你的好友代號")).toBeVisible({ timeout: 45_000 });
    }));
    const [host, ...guests] = pages;
    if (checkHome) await checkHomeShortcuts(host!);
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
    await expect(host!.getByLabel("剩餘時間")).toHaveCount(0);
    await host!.getByRole("button", { name: "開始投票", exact: true }).click();
    await Promise.all(pages.map(page => expect(page.getByRole("heading", { name: "想吃哪一家？" })).toBeVisible()));
    return { contexts, pages, host: host! };
  } catch (error) {
    await Promise.all(contexts.map(context => context.close()));
    throw error;
  }
}

async function checkHomeShortcuts(page: Page) {
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const start = page.getByRole("link", { name: "揪朋友吃飯" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.focus();
  await start.press("Enter");
  await expect(page.getByRole("region", { name: "揪團選餐" })).toBeFocused();
  await page.getByRole("link", { name: "店家地圖" }).press("Enter");
  await expect(page.getByRole("region", { name: "瀏覽店家" })).toBeFocused();
  await page.reload();
  await expect(page.getByRole("region", { name: "瀏覽店家" })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "好友邀請" }).press("Enter");
  await expect(page.getByRole("region", { name: "好友邀請" })).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
}

async function pick(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await page.getByRole("button", { name: "選這家", exact: true }).click();
  await page.getByRole("button", { name: "送出選擇 1/3" }).click();
  await expect(page.getByRole("status").filter({ hasText: "已回應，等待揭曉。" })).toBeVisible({ timeout: 45_000 });
}

test("four browsers converge on one draw and the next room sees 12 pinecones", async ({ browser }) => {
  await call("fixtureTick", { nowMs: TEST_NOW });
  const { contexts, pages, host } = await party(browser, true);
  try {
    await host.setViewportSize({ width: 390, height: 620 });
    await expect(host.getByRole("button", { name: "放棄投票" })).toBeInViewport({ ratio: 1, timeout: 5_000 });
    await host.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(() => host.evaluate(() => window.scrollY)).toBeGreaterThan(150);
    await expect(host.getByLabel("剩餘時間")).toBeInViewport({ ratio: 1, timeout: 5_000 });
    await expect(host.getByRole("button", { name: "放棄投票" })).toBeInViewport({ ratio: 1 });
    expect(await host.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await Promise.all(pages.map(async (page, index) => {
      if (index < 3) await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.evaluate(() => document.addEventListener("animationstart", event => {
        if (event.animationName === "spin") document.documentElement.dataset.spun = "true";
      }));
    }));
    await Promise.all(pages.slice(0, 3).map(page => pick(page, "紅樓牛肉麵")));
    await pages[3]!.setViewportSize({ width: 390, height: 620 });
    await pages[3]!.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(() => pages[3]!.evaluate(() => window.scrollY)).toBeGreaterThan(150);
    await pages[3]!.getByRole("button", { name: "放棄投票" }).click();
    for (const [index, page] of pages.entries()) {
      await expect(page.getByRole("heading", { name: "紅樓牛肉麵", exact: true })).toBeInViewport({ timeout: 45_000 });
      await expect(page.getByText("紅樓牛肉麵 ×3", { exact: true })).toBeVisible();
      if (index < 3) await expect(page.locator("html")).toHaveAttribute("data-spun", "true");
      else await expect(page.locator("html")).not.toHaveAttribute("data-spun", "true");
    }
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
    await expect(reconnect.getByRole("heading", { name: "太極飯糰", exact: true })).toBeVisible({ timeout: 45_000 });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await call("fixtureTick", { resetClock: true });
  }
});
