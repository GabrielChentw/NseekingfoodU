import { expect, test, type Page } from "@playwright/test";
import { call, TEST_NOW } from "../integration/client";

async function signIn(page: Page, name: string) {
  await page.goto("/");
  await page.getByLabel("暱稱").fill(name);
  await page.getByRole("button", { name: "進入美食地圖" }).click();
  await expect(page.getByLabel("你的好友代號")).toBeVisible({ timeout: 45_000 });
}

test("notification bell receives invitations, accepts them and clears dismissed or stale entries", async ({ browser }) => {
  await call("fixtureTick", { nowMs: TEST_NOW });
  const contexts = await Promise.all(["host", "guest"].map(() => browser.newContext({
    baseURL: "http://127.0.0.1:5173", viewport: { width: 390, height: 844 },
  })));
  try {
    const [host, guest] = await Promise.all(contexts.map(context => context.newPage()));
    await Promise.all([signIn(host!, "通知房主"), signIn(guest!, "通知好友")]);
    const bell = guest!.getByRole("button", { name: /^通知(?:，|$)/ });
    const dialog = guest!.getByRole("dialog", { name: "站內通知清單" });

    const logo = guest!.locator(".brand-mark img");
    await expect(logo).toBeVisible();
    await expect.poll(() => logo.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await bell.click();
    await expect(dialog.getByText("目前沒有新通知")).toBeVisible();
    await guest!.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    const code = await guest!.getByLabel("你的好友代號").textContent();
    await host!.getByLabel("好友代號", { exact: true }).fill(code!);
    await host!.getByRole("button", { name: "加好友" }).click();
    await expect(guest!.getByRole("button", { name: "立即接受" })).toBeVisible();
    await expect(bell).toHaveAccessibleName("通知，1 則未處理邀請");
    await expect(guest!).toHaveTitle(/^(\(1\)) /);
    await bell.click();
    await dialog.getByRole("button", { name: "接受好友" }).click();
    await expect(dialog.getByText("目前沒有新通知")).toBeVisible();
    await expect(guest!).not.toHaveTitle(/^\(1\)/);
    await guest!.keyboard.press("Escape");

    async function invite() {
      if (host!.url().includes("#room/")) await host!.getByRole("link", { name: "返回首頁" }).click();
      await host!.getByRole("checkbox", { name: "通知好友" }).check();
      await host!.getByRole("button", { name: "建立房間" }).click();
      await expect(host!.getByText("1 人進房")).toBeVisible();
      await expect(bell).toHaveAccessibleName("通知，1 則未處理邀請");
    }

    await invite();
    await expect(guest!.getByRole("button", { name: "立即入房" })).toBeVisible();
    await guest!.getByRole("button", { name: "立即入房" }).click();
    await expect(host!.getByText("2 人進房")).toBeVisible();
    await expect(guest!.getByText("2 人進房")).toBeVisible();
    await expect(bell).toHaveAccessibleName("通知");
    await guest!.getByRole("link", { name: "返回首頁" }).click();

    await invite();
    await host!.getByRole("button", { name: "開始投票", exact: true }).click();
    await expect(host!.getByRole("heading", { name: "想吃哪一家？" })).toBeVisible();
    await bell.click();
    await dialog.getByRole("button", { name: "加入房間" }).click();
    await expect(dialog.getByText("這輪已開始或已結束，已幫你自動清除過期邀請。")).toBeVisible();
    await expect(bell).toHaveAccessibleName("通知");
    await guest!.keyboard.press("Escape");

    await invite();
    await bell.click();
    await dialog.getByRole("button", { name: "移除這則通知" }).click();
    await expect(bell).toHaveAccessibleName("通知");
    await guest!.reload();
    await expect(bell).toHaveAccessibleName("通知");
    await bell.click();
    await expect(dialog.getByText("目前沒有新通知")).toBeVisible();
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await call("fixtureTick", { resetClock: true });
  }
});
