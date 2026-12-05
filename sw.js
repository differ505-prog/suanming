/**
 * Service Worker v5 — 靜態資源離線快取
 *
 * 修正紀錄：
 *  - 快取路徑對齊 build 輸出（build.mjs 會把 bundle 輸出到 dist/bundle.js，
 *    部署根目錄即為 /bundle.js，先前寫成 /dist/bundle.js 會全部 404 快取失敗）
 *  - 移除 js/*.js 原始檔條目（建置後已 bundle 成單一 bundle.js，不存在獨立檔案）
 */

const CACHE_NAME = 'suanming-v7';

/** 需要預先快取的靜態資源（路徑相對於部署根目錄） */
const ASSETS = [
  '/',
  '/index.html',
  '/css/style.css',
  '/bundle.js',
  '/sw-bundle.js',
  '/manifest.json',
  '/favicon.svg',
  '/og-image.svg',
  '/og-image.png'
];

// 安裝：緩存所有靜態資源（單一資源失敗不阻擋整體安裝）
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.allSettled(
        ASSETS.map(url =>
          cache.add(new Request(url, { cache: 'reload' })).catch(err => {
            console.warn('[SW] 快取失敗：', url, err);
          })
        )
      ))
      .then(() => self.skipWaiting())
  );
});

// 啟動：清理舊版本快取
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// 請求攔截：導航走 Network-First，其他靜態資源走 Cache-First
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (!e.request.url.startsWith(self.location.origin)) return;

  // 導航請求：優先網路（取得新版），離線時回退 index.html
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then(response => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('/index.html', clone));
          return response;
        })
        .catch(() => caches.match('/index.html').then(cached =>
          cached || new Response('離線中，且沒有快取頁面。', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          })
        ))
    );
    return;
  }

  // 應用程式程式碼（bundle.js / sw-bundle.js / css）：Stale-While-Revalidate
  // 先回傳快取內容讓使用者立即看到畫面，同時背景更新快取，
  // 下一次載入即可拿到新版 —— 避免 Cache-First 讓部署後的更新永遠送不到使用者。
  if (isAppAsset(e.request)) {
    e.respondWith(
      caches.open(CACHE_NAME).then(cache =>
        cache.match(e.request).then(cached => {
          const networkFetch = fetch(e.request)
            .then(response => {
              if (response && response.status === 200 && response.type === 'basic') {
                cache.put(e.request, response.clone());
              }
              return response;
            })
            .catch(() => cached || new Response('', { status: 503 }));

          // 有快取就立刻回傳，並在背景更新；無快取則等網路
          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // 其他靜態資源：Cache-First
  e.respondWith(
    caches.match(e.request).then(cached => {
      if (cached) return cached;

      return fetch(e.request).then(response => {
        if (!response || response.status !== 200 || response.type !== 'basic') {
          return response;
        }
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
        return response;
      }).catch(() => new Response('', { status: 503 }));
    })
  );
});

/**
 * 判斷請求是否為「應更新策略」的應用程式資源
 * @param {Request} request
 * @returns {boolean}
 */
function isAppAsset(request) {
  if (request.mode === 'navigate') return false;
  const path = new URL(request.url).pathname;
  return (
    path.endsWith('/bundle.js') ||
    path.endsWith('/sw-bundle.js') ||
    path.endsWith('/style.css')
  );
}
