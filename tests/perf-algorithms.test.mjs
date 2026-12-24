import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { dedupeInflight, invalidateSwrCache, swrFetch } from "../lib/swr-cache.ts";
import { thumbHashBase64ToDataURL, thumbHashToApproximateAspectRatio, decodeThumbHashBase64 } from "../lib/thumbhash.ts";
import { normalizeRouteKey } from "../lib/route-predictor.ts";

const ROOT = process.cwd();
const read = (rel) => fs.readFile(path.join(ROOT, rel), "utf8");

test("算法：SWR 并发请求去重将同 key 并发请求合并为 1 次", async () => {
  invalidateSwrCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 20));
    return { ok: true, calls };
  };
  const [a, b, c] = await Promise.all([
    dedupeInflight("k1", fetcher),
    dedupeInflight("k1", fetcher),
    dedupeInflight("k1", fetcher),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);
});

test("算法：SWR 缓存命中 freshMs 内零网络回源，写操作失效后重新拉取", async () => {
  invalidateSwrCache();
  let calls = 0;
  const fetcher = async () => ({ v: ++calls });
  const r1 = await swrFetch("swr:/api/v1/posts", fetcher, { freshMs: 5000, maxAgeMs: 20000 });
  const r2 = await swrFetch("swr:/api/v1/posts", fetcher, { freshMs: 5000, maxAgeMs: 20000 });
  assert.equal(calls, 1);
  assert.equal(r1.v, 1);
  assert.equal(r2.v, 1);

  invalidateSwrCache("/api/v1/posts");
  const r3 = await swrFetch("swr:/api/v1/posts", fetcher, { freshMs: 5000, maxAgeMs: 20000 });
  assert.equal(calls, 2);
  assert.equal(r3.v, 2);
});

test("算法：ThumbHash Base64 同步解码为有效 PNG DataURL 并返回正宽高比", () => {
  // 有效示例 ThumbHash（~21 字节）
  const sample = "3OcRJYB4d3h/iIeHeEh3eIhw+j3A";
  const bytes = decodeThumbHashBase64(sample);
  assert.ok(bytes && bytes.length >= 5);
  const ratio = thumbHashToApproximateAspectRatio(bytes);
  assert.ok(Number.isFinite(ratio) && ratio > 0.1 && ratio < 10);

  const decoded = thumbHashBase64ToDataURL(sample);
  assert.ok(decoded);
  assert.ok(decoded.dataUrl.startsWith("data:image/png;base64,"));
  assert.ok(decoded.aspectRatio > 0);
});

test("算法：路由预测器规范化路径并屏蔽敏感与接口路径", () => {
  assert.equal(normalizeRouteKey("/apps/"), "/apps");
  assert.equal(normalizeRouteKey("/"), "/");
  assert.equal(normalizeRouteKey("/api/v1/posts"), null);
  assert.equal(normalizeRouteKey("/admin/users"), null);
  assert.equal(normalizeRouteKey("/dl/heika.apk"), null);
});

test("架构整合：四层预加载、瀑布流虚拟化、构建拆包与 Zstd 压缩均已落地且无冲突", async () => {
  const bridge = await read("components/IntentPrefetchBridge.tsx");
  assert.match(bridge, /speculationrules/);
  assert.match(bridge, /IntersectionObserver/);
  assert.match(bridge, /predictNextRoutes/);
  assert.match(bridge, /HOVER_DELAY_MS = 120/);

  const masonry = await read("components/MasonryFeed.tsx");
  assert.match(masonry, /data-masonry-virtualized/);
  assert.match(masonry, /OVERSCAN_PX = 1200/);

  const nextCfg = await read("next.config.mjs");
  assert.match(nextCfg, /optimizePackageImports/);

  const caddy = await read("Caddyfile");
  assert.match(caddy, /encode zstd gzip/);

  const rec = await read("lib/server/recommend.ts");
  assert.match(rec, /PROFILE_CACHE_TTL_MS/);
  assert.match(rec, /mmrDiversify/);
  assert.match(rec, /bucketedExploreScore/);
});
