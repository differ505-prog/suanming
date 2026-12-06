// build.mjs — esbuild 建構腳本
import * as esbuild from 'esbuild';
import { mkdirSync, existsSync, copyFileSync, readFileSync, writeFileSync } from 'fs';

const isWatch = process.argv.includes('--watch');
const isDev = process.argv.includes('--dev');

// 確保 dist 目錄存在
if (!existsSync('dist')) {
  mkdirSync('dist');
}

// 複製並修正 index.html 路徑
mkdirSync('dist/css', { recursive: true });
const html = readFileSync('index.html', 'utf8');
const fixed = html
  .replace(/src="dist\//g, 'src="')
  .replace(/href="css\//g, 'href="css/')
  .replace(/\/dist\/sw-bundle\.js/g, '/sw-bundle.js');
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

// === Bundle 1: 主應用程式 ===
const mainBuild = await esbuild.build({
  entryPoints: ['js/app.js'],
  bundle: true,
  format: 'esm',
  splitting: false,
  minify: !isDev,
  sourcemap: isDev,
  outfile: 'dist/bundle.js',
  target: ['es2020'],
  define: {
    'process.env.NODE_ENV': isDev ? '"development"' : '"production"'
  },
  logLevel: 'info',
});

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

if (isWatch) {
  console.log('👀 Watch mode, watching for changes...');
  const ctx = await esbuild.context({
    entryPoints: ['js/app.js', 'sw.js'],
    bundle: true,
    format: 'esm',
    splitting: false,
    minify: !isDev,
    sourcemap: isDev,
    outdir: 'dist',
    target: ['es2020'],
  });
  await ctx.watch();
} else {
  console.log('✅ Build 完成 → dist/');
}
