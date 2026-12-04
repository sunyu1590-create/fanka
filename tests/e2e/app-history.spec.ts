import { expect, test } from "@playwright/test";

test("browser Back unwinds settings detail, settings category, and settings page in order", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("heika-demo-v1", JSON.stringify({ onboardingDone: true }));
  });
  await page.route("**/api/client-config", (route) => route.fulfill({ json: { url: "https://settings.supabase.co", key: "test-public-key" } }));
  await page.route("**/api/demo/cards**", (route) => route.fulfill({ json: { data: [] } }));
  await page.goto("/", { waitUntil: "domcontentloaded" });

  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "我的" }).click();
  await page.getByRole("button", { name: "打开设置", exact: true }).click();
  await page.getByRole("button", { name: "外观与装扮" }).click();
  await expect(page.getByRole("heading", { name: "外观与装扮" })).toBeVisible();
  await page.getByRole("button", { name: /主题外观/ }).click();
  await expect(page.getByRole("heading", { name: "主题外观" })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { name: "外观与装扮" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "设置", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator(".mine-page")).toBeVisible();

  await page.getByRole("button", { name: "打开设置", exact: true }).click();
  await page.getByRole("button", { name: "应用与支持" }).click();
  await page.getByRole("button", { name: /关于黑卡/ }).click();
  await expect(page.getByRole("heading", { name: "黑卡 HEIKA" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "应用与支持" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "设置", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator(".mine-page")).toBeVisible();

  await page.getByRole("navigation", { name: "主导航" }).getByRole("button", { name: "首页" }).click();
  await page.getByRole("button", { name: "打开通知" }).click();
  await expect(page.getByRole("button", { name: "返回，当前页面：通知" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("navigation", { name: "主导航" })).toBeVisible();
});
