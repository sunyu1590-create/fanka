const VERSION = '2.90.21';
const SHELL_CACHE = `heika-shell-${VERSION}`;
const STATIC_CACHE = `heika-static-${VERSION}`;
const MEDIA_CACHE = `heika-media-${VERSION}`;
const SHELL_PATHS = ['/', '/apps', '/apps/discover'];
const MAX_MEDIA_ENTRIES = 120;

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
            const response = await fetch(shellPath, { cache: 'reload' });
            if (response.ok) await cache.put(shellPath, response);
          } catch {
            // Keep installation available when the network is temporarily unavailable.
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
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith('heika-') &&
              key !== SHELL_CACHE &&
              key !== STATIC_CACHE &&
              key !== MEDIA_CACHE,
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

  // 图片 Stale-While-Revalidate：跳过视频/Range 请求，命中即秒显并在后台静默刷新。
  const isRange = request.headers.has('range');
  const isImageExt = /\.(png|jpe?g|webp|avif|gif|svg|ico)(\?|$)/i.test(url.pathname);
  const isMediaImageApi =
    url.origin === self.location.origin &&
    url.pathname === '/api/v1/media' &&
    !/\.(mp4|webm|mov|m4v)(\b|$)/i.test(url.searchParams.get('path') || '');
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
        const networkPromise = fetch(request)
          .then(async (response) => {
            const contentType = response.headers.get('content-type') || '';
            if (response.ok && response.status === 200 && !contentType.startsWith('video/')) {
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

        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      })(),
    );
    return;
  }

  if (request.mode === 'navigate' && SHELL_PATHS.includes(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(SHELL_CACHE);
            await cache.put(url.pathname, response.clone());
          }
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(url.pathname)) ||
            (await caches.match('/')) ||
            new Response('HEIKA 当前离线，请连接网络后重试。', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        }),
    );
  }
});
