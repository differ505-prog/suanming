// build.mjs — esbuild 建構腳本
import * as esbuild from 'esbuild';
import { createHash } from 'crypto';
import { mkdirSync, existsSync, copyFileSync, readFileSync, writeFileSync, statSync } from 'fs';

const isWatch = process.argv.includes('--watch');
const isDev = process.argv.includes('--dev');
// 方案 B：建置期閉環稽核開關（僅當 ENABLE_LLM_AUDIT_LOOP === 'true' 才注入附錄與 noindex，預設完全不打包進 dist/bundle.js）
const enableAuditLoop = process.env.ENABLE_LLM_AUDIT_LOOP === 'true';

function loadAuditAppendixForBuild() {
  if (!enableAuditLoop) return '';
  const rubricPath = 'docs/llm-audit-rubric.md';
  if (!existsSync(rubricPath)) return '';
  const md = readFileSync(rubricPath, 'utf8');
  const startMarker = '<!-- AUDIT_APPENDIX_START -->';
  const endMarker = '<!-- AUDIT_APPENDIX_END -->';
  const start = md.indexOf(startMarker);
  const end = md.indexOf(endMarker);
  if (start < 0 || end < 0 || end <= start) return '';
  return md.slice(start + startMarker.length, end).trim();
}

const auditAppendix = loadAuditAppendixForBuild();
if (enableAuditLoop) {
  console.log('🔒 ENABLE_LLM_AUDIT_LOOP=true：本次建置僅供私密部署／本機稽核使用');
}

/**
 * v5.1 V51-0｜移除未使用外語語系與 i18next 的 esbuild plugin
 *
 * `iztro` 的 i18n 模組會「靜態載入全部 6 套語系」並掛上 `i18next`（46.9 KB），
 * 但本專案僅使用預設的 `zh-CN`（`i18next` 預設 lng = 'zh-CN'），從未呼叫
 * `setLanguage()`，其餘 `en-US / ja-JP / ko-KR / vi-VN` 為純死重（約 25 KB）。
 *
 * 本 plugin 讓 `dist/bundle.js` 嚴守手機紅線 `< 800 KB`：
 *  1. 將四套未使用語系換成空模組（**保留 `zh-CN` 與 `zh-TW`** 繁體台灣備援）
 *  2. 將 `i18next` 換成極簡 stub（保留 `init` / `changeLanguage` / `t` 介面）
 *
 * stub 的 `t()` 直接回傳 key 本身 —— 本專案所有中文文案均為硬編碼於
 * `js/ziwei.js`、`js/card.js` 等自製模組，iztro 的 `t()` 僅用於內部英文 fallback，
 * 不影響任何使用者可見文字。
 */
const iztroUnusedLocales = ['en-US', 'ja-JP', 'ko-KR', 'vi-VN'];
const iztroKeptLocales = ['zh-CN', 'zh-TW'];

const stripUnusedLocalesPlugin = {
  name: 'strip-unused-iztro-locales',
  setup(build) {
    // 攔截 node_modules/iztro/lib/i18n/locales/<lang>/** 的載入
    const localeFilter = /node_modules[\\/]iztro[\\/]lib[\\/]i18n[\\/]locales[\\/]([^\\/]+)[\\/]/;

    build.onLoad({ filter: localeFilter }, (args) => {
      const match = args.path.match(localeFilter);
      const lang = match ? match[1] : '';

      // 保留 zh-CN / zh-TW → 正常載入
      if (iztroKeptLocales.includes(lang)) return null;

      // 其餘語系 → 回傳空模組（default export 為空物件）
      if (iztroUnusedLocales.includes(lang)) {
        return {
          contents: 'export default {};',
          loader: 'js'
        };
      }

      return null;
    });

    // 攔截 i18next 本體 → 極簡真實翻譯器（釋放約 47 KB）
    //
    // 重要：不可用「回傳 key 本身」的假 stub —— iztro 的 `astro` 會以
    // `t('wuquMaj')` 取得主星名稱，假 stub 會讓「命宮主星」變成 `wuquMaj`，
    // 直接毀損本專案的核心功能。此處改為直接載入 `zh-TW` 語系字典，
    // 以巢狀 key 查找回傳真正的繁體中文（與原 i18next 行為一致）。
    const i18nextFilter = /node_modules[\\/]i18next[\\/]/;
    build.onLoad({ filter: i18nextFilter }, () => ({
      // 精簡 i18next：僅保留iztro 實際需要的 init/changeLanguage/t/on/off/use，
      // 直接以 zh-TW 字典查找星曜名稱（不得改用回傳 key 的假 stub，會讓主星變英文）。
      contents: `
import zhTW from 'iztro/lib/i18n/locales/zh-TW/index.js';
const instance = {
  init() { return Promise.resolve(); },
  changeLanguage() { return Promise.resolve(); },
  t(key, opts) {
    if (typeof key !== 'string') return '';
    const parts = key.split('.');
    let node = zhTW;
    for (const part of parts) {
      if (node && typeof node === 'object' && part in node) node = node[part];
      else return key;
    }
    if (typeof node !== 'string') return key;
    return opts && opts.count && opts.count !== 1 ? node.replace(/{{count}}/g, String(opts.count)) : node;
  },
  on() { return instance; },
  off() { return instance; },
  use() { return instance; }
};
export default instance;
`,
      loader: 'js'
    }));
  }
};

// 確保 dist 目錄存在
if (!existsSync('dist')) {
  mkdirSync('dist');
}

// === Bundle 1: 主應用程式 ===
const mainBuild = await esbuild.build({
  entryPoints: ['js/app.js'],
  bundle: true,
  format: 'esm',
  minify: !isDev,
  // 低頻功能（限動圖卡）以 dynamic import 載入，esbuild 會產生獨立 chunk；
  // 主 bundle 因此可穩定低於 800 KB，不影響既有 API。
  splitting: !isDev,
  // 上市紅線：移除第三方授權註解（約 1 KB），讓主 bundle 穩定低於 800 KB。
  // 授權條款仍保留於各 node_modules 套件原始碼，不影響使用者功能。
  legalComments: 'none',
  // 中文文案以 UTF-8 原字輸出（index.html 已宣告 charset=UTF-8），
  // 避免 esbuild 預設將每個中文字轉成 \uXXXX 逃脫序列而虛胖約 57 KB。
  charset: 'utf8',
  sourcemap: isDev,
  outdir: 'dist',
  entryNames: 'bundle',
  target: ['es2020'],
  define: {
    'process.env.NODE_ENV': isDev ? '"development"' : '"production"',
    '__ENABLE_LLM_AUDIT_LOOP__': JSON.stringify(enableAuditLoop),
    '__AUDIT_LOOP_APPENDIX__': JSON.stringify(auditAppendix)
  },
  plugins: [stripUnusedLocalesPlugin],
  logLevel: 'info',
});

// 依 bundle.js 與 style.css 內容雜湊產生快取破壞版本參數，防止新 HTML 搭舊 SW 快取
const shortHash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 8);
const jsVer = shortHash(readFileSync('dist/bundle.js'));
const cssVer = shortHash(readFileSync('css/style.css'));

// 複製並修正 index.html 路徑（含 ?v=hash 防舊版 SW 快取錯配）
mkdirSync('dist/css', { recursive: true });
const html = readFileSync('index.html', 'utf8');
let fixed = html
  .replace(/src="dist\/bundle\.js"/g, `src="bundle.js?v=${jsVer}"`)
  .replace(/src="dist\//g, 'src="')
  .replace(/href="css\/style\.css"/g, `href="css/style.css?v=${cssVer}"`)
  .replace(/href="css\//g, 'href="css/')
  .replace(/\/dist\/sw-bundle\.js/g, '/sw-bundle.js');
if (enableAuditLoop) {
  fixed = fixed.replace('</head>', '  <meta name="robots" content="noindex,nofollow">\n</head>');
}
writeFileSync('dist/index.html', fixed);

// 複製靜態資源到 dist/
copyFileSync('css/style.css', 'dist/css/style.css');
copyFileSync('manifest.json', 'dist/manifest.json');
copyFileSync('sw.js', 'dist/sw.js');

// OG / 分享圖 & Favicon（SEO 與分頁小圖示）
if (existsSync('public/og-image.svg')) {
  copyFileSync('public/og-image.svg', 'dist/og-image.svg');
  copyFileSync('public/og-image.svg', 'og-image.svg');
}
if (existsSync('public/og-image.png')) {
  copyFileSync('public/og-image.png', 'dist/og-image.png');
  copyFileSync('public/og-image.png', 'og-image.png');
} else {
  console.warn('⚠️  找不到 public/og-image.png，OG 分享圖將不會被複製到 dist/');
}
if (existsSync('public/favicon.svg')) {
  copyFileSync('public/favicon.svg', 'dist/favicon.svg');
  copyFileSync('public/favicon.svg', 'favicon.svg');
}

// === v5.0 DB2｜指揮室（獨立靜態頁，不打包進 bundle、不加入正式用戶導航）===
if (existsSync('dashboard.html')) {
  writeFileSync('dist/dashboard.html', readFileSync('dashboard.html', 'utf8'));
}

// === Bundle 2: SW（Service Worker 需要獨立 bundle）===
const swBuild = await esbuild.build({
  entryPoints: ['sw.js'],
  bundle: true,
  format: 'iife',
  minify: !isDev,
  outfile: 'dist/sw-bundle.js',
  target: ['es2020'],
  logLevel: 'info',
});

// === v5.1 V51-0｜Bundle 體積紅線守門員（< 800 KB）===
// 手機端首屏下載紅線：dist/bundle.js 必須嚴格小於 800 KB。
// 超標即讓建置失敗，讓問題在建置階段爆掉，而非上線後才發現。
const BUNDLE_SIZE_LIMIT_KB = 800;
if (!isWatch && !isDev) {
  const bundleBytes = statSync('dist/bundle.js').size;
  const bundleKB = bundleBytes / 1024;
  if (bundleKB >= BUNDLE_SIZE_LIMIT_KB) {
    console.error('');
    console.error(`❌ Bundle 體積紅線爆表：dist/bundle.js = ${bundleKB.toFixed(1)} KB（上限 ${BUNDLE_SIZE_LIMIT_KB} KB）`);
    console.error('   請執行以下其中一項以瘦身：');
    console.error('   1) 確認 build.mjs 的 stripUnusedLocalesPlugin 仍生效（移除 iztro 未用語系與 i18next）');
    console.error('   2) 將低頻功能改為動態 import()（例：roughjs、modern-screenshot）');
    console.error('   3) 精簡大型靜態資料表（例：js/sayings.js、js/line-texts.js）');
    console.error('');
    process.exit(1);
  }
  console.log(`✅ Bundle 體積守門通過：${bundleKB.toFixed(1)} KB < ${BUNDLE_SIZE_LIMIT_KB} KB`);
}

if (isWatch) {
  console.log('👀 Watch mode, watching for changes...');
  const ctx = await esbuild.context({
    entryPoints: ['js/app.js', 'sw.js'],
    bundle: true,
    format: 'esm',
    minify: !isDev,
    sourcemap: isDev,
    outdir: 'dist',
    target: ['es2020'],
    define: {
      '__ENABLE_LLM_AUDIT_LOOP__': JSON.stringify(enableAuditLoop),
      '__AUDIT_LOOP_APPENDIX__': JSON.stringify(auditAppendix)
    },
    plugins: [stripUnusedLocalesPlugin],
  });
  await ctx.watch();
} else {
  console.log('✅ Build 完成 → dist/');
}
