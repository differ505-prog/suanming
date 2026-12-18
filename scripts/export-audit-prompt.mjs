#!/usr/bin/env node
/**
 * 本機開發用：匯出「正式提示詞 ＋ 引擎閉環評分附錄」
 *
 * 隱私設計：
 *  - 本腳本位於 scripts/，docs/llm-audit-rubric.md 位於 docs/，皆不會打包進 dist/。
 *  - 正式網站用戶永遠只拿到純淨的 buildPrompt() 輸出，不含任何評分／除錯區塊。
 *
 * 用法：
 *  node scripts/export-audit-prompt.mjs --case regression
 *  node scripts/export-audit-prompt.mjs --case regression --no-audit
 *  ENABLE_LLM_AUDIT_LOOP=false node scripts/export-audit-prompt.mjs --case regression
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { castLiuYao } from '../js/liuyao.js';
import { divinate } from '../js/meihua.js';
import { buildPrompt } from '../js/prompt.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = join(__dirname, '..');
const RUBRIC_PATH = join(ROOT, 'docs', 'llm-audit-rubric.md');

export const ENABLE_LLM_AUDIT_LOOP = process.env.ENABLE_LLM_AUDIT_LOOP !== 'false';

/**
 * 從 docs/llm-audit-rubric.md 讀取單一來源的閉環附錄模板
 */
export function loadAuditAppendix() {
  const md = readFileSync(RUBRIC_PATH, 'utf8');
  const startMarker = '<!-- AUDIT_APPENDIX_START -->';
  const endMarker = '<!-- AUDIT_APPENDIX_END -->';
  const start = md.indexOf(startMarker);
  const end = md.indexOf(endMarker);
  if (start < 0 || end < 0 || end <= start) {
    throw new Error(`在 ${RUBRIC_PATH} 找不到閉環模板標記`);
  }
  return md.slice(start + startMarker.length, end).trim();
}

/**
 * 為任一引擎產出的 Prompt 附加閉環評分附錄，並分離正式回答字數上限
 * @param {string} basePrompt buildPrompt() 的回傳字串
 * @param {{ enabled?: boolean }} [opts]
 * @returns {string}
 */
export function appendAuditLoop(basePrompt, opts = {}) {
  const enabled = opts.enabled ?? ENABLE_LLM_AUDIT_LOOP;
  if (!basePrompt || !enabled) return basePrompt;

  // 將正式回答字數限制與附錄明確分離
  const separated = basePrompt.replace(
    /# 字數\n(全文不超過\s*\d+\s*字。)/,
    '# 字數\n$1（**僅計算上方正式解讀內容，不含文末「引擎閉環評分與除錯回饋」附錄字數**）'
  );

  return `${separated}\n\n${loadAuditAppendix()}`;
}

function parseArgs(argv) {
  const out = { caseName: 'regression', audit: ENABLE_LLM_AUDIT_LOOP, engine: 'liuyao', ziwei: true };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--no-audit') out.audit = false;
    else if (a === '--audit') out.audit = true;
    else if (a === '--no-ziwei') out.ziwei = false;
    else if (a === '--case' && argv[i + 1]) out.caseName = argv[++i];
    else if (a === '--engine' && argv[i + 1]) out.engine = argv[++i];
  }
  return out;
}

function buildRegressionPrompt(opts) {
  const question = '12/19天亮後的家具修復課，剩三張板子（我一天可以修兩張，在考慮要不要加班修3張）因為我如果沒有如期畢業中途需要先離開惠州陪太太香港旅遊還得自己再回惠州';
  const result = castLiuYao({
    year: 2026,
    month: 12,
    day: 19,
    hour: 3,
    castMethod: 'manual',
    manualValues: [7, 6, 6, 9, 8, 8],
    scenario: 'general',
    question
  });
  const base = buildPrompt({
    engine: 'liuyao',
    result,
    scenario: result.scenario,
    question,
    ziweiResult: opts.ziwei
      ? {
          chartId: 'mock-ziwei-regression',
          mingStar: '紫微',
          shenStar: '天機',
          fiveElementsClass: '木三局',
          dataNote: '本機回歸測試假資料（驗證尺度限制文案用，勿與實盤命盤混比）'
        }
      : null
  });
  return appendAuditLoop(base, { enabled: opts.audit });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = parseArgs(process.argv.slice(2));
  if (args.engine === 'meihua') {
    const res = divinate({ type: 'time', year: 2026, month: 12, day: 19, hour: 3 });
    const base = buildPrompt({ engine: 'meihua', result: res, scenario: 'general', question: '測試梅花閉環匯出' });
    console.log(appendAuditLoop(base, { enabled: args.audit }));
  } else {
    console.log(buildRegressionPrompt(args));
  }
}
