const VERSION = '2.115.0';
const SHELL_CACHE = `heika-shell-${VERSION}`;
const STATIC_CACHE = `heika-static-${VERSION}`;
const MEDIA_CACHE = `heika-media-${VERSION}`;
// Persistent bucket for Explore Center artwork (not wiped on app VERSION bumps).
const EXPLORE_CACHE = 'heika-explore-assets-v1';
const SHELL_PATHS = ['/', '/apps', '/apps/discover'];
const MAX_MEDIA_ENTRIES = 720;
const MAX_EXPLORE_ENTRIES = 800;
const SHELL_PRECACHE_TIMEOUT_MS = 5000;
const NAV_TIMEOUT_MS = 6000;
const STATIC_TIMEOUT_MS = 15000;
const STATIC_RETRY_DELAYS_MS = [300, 800];
const MEDIA_TIMEOUT_MS = 10000;

function fetchWithTimeout(input, init, timeoutMs) {
  if (typeof AbortController !== 'function') {
    return init ? fetch(input, init) : fetch(input);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const options = init ? { ...init, signal: controller.signal } : { signal: controller.signal };
  return fetch(input, options).finally(() => clearTimeout(timer));
}

function raceWithTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SW_FETCH_TIMEOUT')), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return String(a).localeCompare(String(b));
}

function getPreviousStaticCachesSorted(keys) {
  return keys
    .filter((key) => key.startsWith('heika-static-') && key !== STATIC_CACHE)
    .sort((a, b) =>
      compareSemver(a.slice('heika-static-'.length), b.slice('heika-static-'.length)),
    );
}

async function matchStaticFallbackCache(request) {
  const keys = await caches.keys();
  const prevCaches = getPreviousStaticCachesSorted(keys).reverse();
  for (const name of prevCaches) {
    const prevCache = await caches.open(name);
    const hit = await prevCache.match(request);
    if (hit) return hit;
  }
  return null;
}

function offlineFallbackResponse() {
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HEIKA</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0e1013;color:#e8eaed;font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:24px}.card{max-width:320px}p{font-size:14px;line-height:1.6;color:#9aa0a6;margin:12px 0 20px}button{background:#e8eaed;color:#111317;border:0;border-radius:999px;padding:10px 22px;font-size:14px;font-weight:600;cursor:pointer}</style></head><body><div class="card"><div style="font-size:18px;font-weight:600">黑卡 · HEIKA</div><p>HEIKA 当前离线，请连接网络后重试。</p><button onclick="location.reload()">重新加载</button></div></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function isCacheableResponse(response, requireRasterImage = false) {
  if (!response || !response.ok || response.status !== 200) return false;
  const cacheControl = response.headers.get('cache-control') || '';
  if (/\b(private|no-store)\b/i.test(cacheControl)) return false;
  if (requireRasterImage) {
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.startsWith('image/') || contentType.startsWith('image/svg+xml')) return false;
  }
  return true;
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const excess = keys.length - maxEntries;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        SHELL_PATHS.map(async (shellPath) => {
          try {
            const response = await fetchWithTimeout(shellPath, { cache: 'reload' }, SHELL_PRECACHE_TIMEOUT_MS);
            if (isCacheableResponse(response)) await cache.put(shellPath, response);
          } catch {
            // Keep installation available when the network is temporarily unavailable or slow.
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const prevStaticCaches = getPreviousStaticCachesSorted(keys);
      const keepPreviousStaticCache = prevStaticCaches.length
        ? prevStaticCaches[prevStaticCaches.length - 1]
        : null;
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('heika-') &&
              key !== SHELL_CACHE &&
              key !== STATIC_CACHE &&
              key !== keepPreviousStaticCache &&
              key !== MEDIA_CACHE &&
              key !== EXPLORE_CACHE,
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  const isLocalHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (request.method !== 'GET' || isLocalHost) {
    return;
  }

  // Explore Center static artwork: persistent cache-first + background SWR so repeat visits are instant.
  const isRange = request.headers.has('range');
  const isExploreAsset =
    !isRange &&
    url.origin === self.location.origin &&
    url.pathname.startsWith('/images/explore/') &&
    request.destination !== 'video' &&
    request.destination !== 'audio';

  if (isExploreAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(EXPLORE_CACHE);
        const cached = await cache.match(request);
        const networkPromise = fetchWithTimeout(request, undefined, MEDIA_TIMEOUT_MS)
          .then(async (response) => {
            if (isCacheableResponse(response, true)) {
              await cache.put(request, response.clone());
              void trimCache(EXPLORE_CACHE, MAX_EXPLORE_ENTRIES);
            }
            return response;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const fresh = await networkPromise;
        return fresh || new Response('', { status: 504 });
      })(),
    );
    return;
  }

  // 图片 Stale-While-Revalidate：跳过视频/Range 请求，命中即秒显并在后台静默刷新。
  const isImageExt = /\.(png|jpe?g|webp|avif|gif|svg|ico)(\?|$)/i.test(url.pathname);
  const isMediaImageApi =
    url.origin === self.location.origin &&
    url.pathname === '/api/v1/media' &&
    url.searchParams.get('redirect') === '1' &&
    !request.headers.has('authorization') &&
    !/\.(mp4|webm|mov|m4v|avi|mkv|ogv|3gp|mp3|m4a|aac|ogg|wav|flac|opus)(\b|$)/i.test(url.searchParams.get('path') || '');
  const isStaticImage =
    !isRange &&
    (isMediaImageApi ||
      (url.origin === self.location.origin &&
        (url.pathname.startsWith('/icons/') || isImageExt)));

  if (isStaticImage && request.destination !== 'video' && request.destination !== 'audio') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(MEDIA_CACHE);
        const cached = await cache.match(request);
        const networkPromise = fetchWithTimeout(request, undefined, MEDIA_TIMEOUT_MS)
          .then(async (response) => {
            if (isCacheableResponse(response, true)) {
              await cache.put(request, response.clone());
              void trimCache(MEDIA_CACHE, MAX_MEDIA_ENTRIES);
            }
            return response;
          })
          .catch(() => null);
        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const fresh = await networkPromise;
        return fresh || new Response('', { status: 504 });
      })(),
    );
    return;
  }

  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;

        const prevCached = await matchStaticFallbackCache(request);
        if (prevCached) return prevCached;

        let response = null;
        for (let attempt = 0; attempt <= STATIC_RETRY_DELAYS_MS.length; attempt += 1) {
          if (attempt > 0) {
            await delay(STATIC_RETRY_DELAYS_MS[attempt - 1]);
          }
          try {
            response = await fetchWithTimeout(request, undefined, STATIC_TIMEOUT_MS);
            if (response.status !== 502 && response.status !== 503 && response.status !== 504) {
              break;
            }
          } catch {
            response = null;
          }
        }
        if (!response) {
          return Response.error();
        }
        if (isCacheableResponse(response)) {
          await cache.put(request, response.clone());
        }
        return response;
      })(),
    );
    return;
  }

  const isFreshExploreNav =
    request.mode === 'navigate' &&
    (url.pathname === '/atlas' || url.pathname === '/explore' || url.pathname.startsWith('/explore/'));

  if (isFreshExploreNav) {
    event.respondWith(
      raceWithTimeout(fetch(request, { cache: 'no-store' }), NAV_TIMEOUT_MS)
        .catch(async () => (await caches.match(request)) || offlineFallbackResponse()),
    );
    return;
  }

  if (request.mode === 'navigate' && SHELL_PATHS.includes(url.pathname)) {
    event.respondWith(
      raceWithTimeout(fetch(request), NAV_TIMEOUT_MS)
        .then(async (response) => {
          if (response.ok) {
            if (isCacheableResponse(response)) {
              const cache = await caches.open(SHELL_CACHE);
              await cache.put(url.pathname, response.clone());
            }
            return response;
          }
          if (response.status >= 500) {
            return (await caches.match(url.pathname)) || (await caches.match('/')) || response;
          }
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(url.pathname)) ||
            (await caches.match('/')) ||
            offlineFallbackResponse()
          );
        }),
    );
  }
});
