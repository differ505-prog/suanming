/**
 * Service Worker v5 — 靜態資源離線快取
 *
 * 修正紀錄：
 *  - 快取路徑對齊 build 輸出（build.mjs 會把 bundle 輸出到 dist/bundle.js，
 *    部署根目錄即為 /bundle.js，先前寫成 /dist/bundle.js 會全部 404 快取失敗）
 *  - 移除 js/*.js 原始檔條目（建置後已 bundle 成單一 bundle.js，不存在獨立檔案）
 */

const CACHE_NAME = 'suanming-v8';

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

  // Vercel Web Analytics（/_vercel/insights/*）一律直連網路，絕不快取
  if (new URL(e.request.url).pathname.startsWith('/_vercel/')) return;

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

  // 應用程式程式碼（bundle.js / sw-bundle.js / css）：Network-First（離線時回退快取）
  // 確保線上使用者取得新 index.html 時同步取得最新版 bundle.js 與 style.css，
  // 絕不發生「新版 HTML 按鈕搭配舊版無監聽器 JS」的死按鈕事故。
  if (isAppAsset(e.request)) {
    e.respondWith(
      fetch(e.request)
        .then(response => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
          }
          return response;
        })
        .catch(() => caches.open(CACHE_NAME).then(cache => cache.match(e.request))
          .then(cached => cached || new Response('', { status: 503 })))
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
