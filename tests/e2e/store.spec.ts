import { expect, test } from "@playwright/test";

const productId = "55555555-5555-4555-8555-555555555555";
const categoryId = "44444444-4444-4444-8444-444444444444";
const settings = {
  mode: "test", realFundsEnabled: false, pointsPerYuan: 1, exchangeVersion: 2,
  minRechargeCents: 100, maxRechargeCents: 500000, settlementDays: 7,
};
const product = {
  id: productId, creatorId: "11111111-1111-4111-8111-111111111111", categoryId,
  title: "验收用入门资源", summary: "浏览器商城验收商品。", description: "公开商品介绍。",
  coverUrl: null, coverPath: null, kind: "digital", pricePoints: 12, comparePoints: null,
  deliveryType: "text", status: "on_sale", featured: true, stock: 8, purchaseLimit: 1,
  version: 1, license: null, afterSales: null, updateNotes: null, externalUrl: null,
  preview: { text: "可见的免费预览", images: [] }, content: null, files: [], gallery: [], variants: [],
  fileCount: 0, createdAt: "2026-12-01T00:00:00.000Z", publishedAt: "2026-12-01T00:00:00.000Z",
};

test("store home and product detail route load with server-priced data and return to the catalog", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("heika-demo-v1", JSON.stringify({ onboardingDone: true }));
  });
  await page.route("**/api/client-config", (route) => route.fulfill({ json: {
    url: "https://store-acceptance.supabase.co", key: "test-public-key",
  } }));
  await page.route("**/api/demo/cards**", (route) => route.fulfill({ json: { data: [] } }));
  await page.route("**/api/v1/store**", async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("view") === "product") {
      await route.fulfill({ json: { data: {
        product, creator: null, category: { id: categoryId, slug: "ai-tools", name: "AI 工具" },
        owned: false, entitlement: null, favorited: false, gallery: [], variants: [],
        reviewSummary: { average: 0, count: 0 }, reviews: [], myReview: null, canReview: false,
        files: [], content: null, related: [], settings,
      } } });
      return;
    }
    await route.fulfill({ json: { data: {
      settings,
      categories: [{ id: categoryId, slug: "ai-tools", name: "AI 工具", description: "", sort: 1 }],
      featured: [product], recommendations: [],
      products: { items: [product], total: 1, page: 1, limit: 12, hasMore: false },
      wallet: null, signedIn: false,
    } } });
  });

  await page.goto("/store", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "商城", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "编辑精选" })).toContainText("验收用入门资源");
  await page.locator(".store-editorial-text button").first().click();
  await expect(page).toHaveURL(new RegExp(`/store/${productId}$`));
  await expect(page.locator(".store-detail-page").getByRole("heading", { name: product.title })).toBeVisible();
  await expect(page.locator(".store-buybar-price")).toContainText("12 黑卡币");
  await expect(page.locator(".store-detail-block").filter({ hasText: "购买须知" })).toContainText("不产生真实收款");
  await page.getByRole("button", { name: "返回" }).click();
  await expect(page).toHaveURL(/\/store$/);
  await expect(page.getByRole("heading", { name: "商城", exact: true })).toBeVisible();
});
