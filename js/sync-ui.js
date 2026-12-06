/**
 * v4.8 跨裝置同步 UI（東方黑金同步 Modal）
 *
 * - 上半部：離線 SVG QR 碼（手機相機直掃）
 * - 下半部：一鍵複製同步連結（可貼 LINE / AirDrop 點開即同步）
 * - 安心說明：資料僅存在你的裝置與連結片段中，不經伺服器
 */

import { toast, copyToClipboard } from './ui.js';
import { icon } from './icons.js';
import {
  buildSyncLink,
  buildSyncToken,
  parseSyncPayload,
  detectAndApplySync,
  clearSyncHash,
  hasSyncHash
} from './sync.js';
import { generateQrSvg } from './qr.js';
import { loadData } from './storage.js';

const SYNC_MODAL_ID = 'sync-modal';
// v4.8.1：精簡短鍵格式後連結大幅縮短，QR 容量上限調高至 450 bytes
// （uqr ECC level M 支援高容量標準 QR，450 bytes 綽綽有餘）
const MAX_QR_BYTES = 450;

/**
 * 產生同步連結（必要時降級為主要人物）
 * @returns {{ link: string, token: string, degraded: boolean, byteLength: number }}
 */
export function makeSyncLink() {
  const data = loadData();
  let link = buildSyncLink({ data });
  let token = buildSyncToken({ data });
  let byteLength = new TextEncoder().encode(link).length;
  let degraded = false;

  // QR 容量降級：超過上限時只打包主要人物
  if (byteLength > MAX_QR_BYTES) {
    link = buildSyncLink({ data, primaryOnly: true });
    token = buildSyncToken({ data, primaryOnly: true });
    byteLength = new TextEncoder().encode(link).length;
    degraded = true;
  }

  return { link, token, degraded, byteLength };
}

/**
 * 建立並顯示同步 Modal
 * @param {object} [options]
 * @returns {HTMLElement|null}
 */
export function openSyncModal(options = {}) {
  // 移除既有 Modal
  document.getElementById(SYNC_MODAL_ID)?.remove();

  const { link, degraded, byteLength } = makeSyncLink();

  const overlay = document.createElement('div');
  overlay.className = 'sync-modal-overlay';
  overlay.id = SYNC_MODAL_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'sync-modal-title');

  const qrSvg = generateQrSvg(link, { size: 240 })
    || '<div class="sync-qr-fallback">QR 碼產生失敗，請改用下方「一鍵複製同步連結」</div>';

  overlay.innerHTML = `
    <div class="sync-modal">
      <div class="sync-modal-header">
        <h2 class="sync-modal-title" id="sync-modal-title">${icon('smartphone', 18)} 同步到手機</h2>
        <button type="button" class="sync-modal-close" id="sync-modal-close" aria-label="關閉同步視窗">✕</button>
      </div>

      <div class="sync-modal-body">
        <section class="sync-section sync-section-qr">
          <div class="sync-section-title">① 手機相機直掃</div>
          <p class="sync-section-desc">開啟手機相機，掃描下方 QR 碼即可自動帶入命盤（3 秒完成）。</p>
          <div class="sync-qr-wrap" id="sync-qr-wrap">${qrSvg}</div>
          ${degraded ? `<div class="sync-degrade-note">${icon('zap', 13)} 人物較多，QR 碼已精簡為主要人物。完整資料請用「匯出完整 JSON」或下方連結。</div>` : ''}
        </section>

        <section class="sync-section sync-section-link">
          <div class="sync-section-title">② 一鍵複製同步連結</div>
          <p class="sync-section-desc">貼到 LINE / AirDrop 給自己，用手機點開即自動同步。</p>
          <div class="sync-link-box">
            <input type="text" class="sync-link-input" id="sync-link-input" readonly
                   value="${escapeAttr(link)}" aria-label="同步連結" />
            <button type="button" class="btn-secondary sync-copy-btn" id="sync-copy-btn">
              ${icon('copy', 15)} 複製
            </button>
          </div>
          <div class="sync-link-meta">連結長度 ${byteLength} bytes ・ 資料完全編碼於網址 # 片段中</div>
        </section>

        <div class="sync-assurance">
          ${icon('check', 14)}
          <span>資料僅存在你的裝置與連結片段中，<strong>不經伺服器</strong>、不會出現在任何網站日誌。</span>
        </div>
      </div>

      <div class="sync-modal-footer">
        <button type="button" class="btn-ghost" id="sync-modal-cancel">關閉</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // ===== 事件綁定 =====
  const closeBtn = overlay.querySelector('#sync-modal-close');
  const cancelBtn = overlay.querySelector('#sync-modal-cancel');
  const copyBtn = overlay.querySelector('#sync-copy-btn');
  const linkInput = overlay.querySelector('#sync-link-input');

  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKeydown);
  };

  const onKeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  closeBtn?.addEventListener('click', close);
  cancelBtn?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener('keydown', onKeydown);

  copyBtn?.addEventListener('click', async () => {
    try {
      const ok = await copyToClipboard(link);
      if (ok) {
        toast('同步連結已複製，貼給手機點開即可同步', 'success');
        copyBtn.innerHTML = `${icon('check', 15)} 已複製`;
        setTimeout(() => {
          if (copyBtn.isConnected) copyBtn.innerHTML = `${icon('copy', 15)} 複製`;
        }, 2200);
      } else {
        // 降級：自動全選讓使用者手動複製
        linkInput?.focus();
        linkInput?.select();
        toast('無法自動複製，已為你選取連結，請手動複製', 'warn');
      }
    } catch {
      linkInput?.focus();
      linkInput?.select();
      toast('無法自動複製，已為你選取連結，請手動複製', 'warn');
    }
  });

  // 焦點管理：焦點移入 Modal
  setTimeout(() => closeBtn?.focus(), 0);

  return overlay;
}

/**
 * 關閉同步 Modal
 */
export function closeSyncModal() {
  document.getElementById(SYNC_MODAL_ID)?.remove();
}

/**
 * 啟動時偵測 #sync= 連結並自動套用
 * @returns {object} 偵測結果
 */
export function handleSyncLinkOnStartup() {
  if (!hasSyncHash()) return { applied: false };

  const result = detectAndApplySync({ mode: 'merge' });

  if (result.applied) {
    const star = result.mingStar ? `${result.mingStar}坐命` : '你的命盤';
    toast(`已同步你的命盤：${star}`, 'success', 4200);
    refreshAfterSync();
    return result;
  }

  if (result.needsConfirm) {
    showSyncConfirmDialog(result.payload);
    return result;
  }

  if (result.error) {
    toast(result.error, 'error', 4200);
  }
  return result;
}

/**
 * 本機已有命盤時的防呆確認對話框
 * @param {object} payload
 */
function showSyncConfirmDialog(payload) {
  const star = payload?.userBirthData?.mingStar || payload?.profiles?.[0]?.mingStar || '未排盤';
  const count = payload?.profiles?.length || 0;

  const overlay = document.createElement('div');
  overlay.className = 'sync-modal-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  overlay.innerHTML = `
    <div class="sync-modal sync-modal-confirm">
      <div class="sync-modal-header">
        <h2 class="sync-modal-title">${icon('zap', 18)} 偵測到同步連結</h2>
      </div>
      <div class="sync-modal-body">
        <p class="sync-confirm-text">
          這份同步連結包含 <strong>${escapeHtml(String(star))}</strong> 與 <strong>${count}</strong> 位人物的命盤資料。
        </p>
        <p class="sync-confirm-text sync-confirm-text-muted">
          本機已有自己的命盤與問事紀錄。你要「合併同步」嗎？
          合併會帶入對方的命盤與人物，<strong>保留你本機的問事紀錄</strong>，絕不無聲覆蓋。
        </p>
        <div class="sync-confirm-actions">
          <button type="button" class="btn-primary" id="sync-confirm-merge">${icon('check', 15)} 合併同步</button>
          <button type="button" class="btn-ghost" id="sync-confirm-cancel">取消</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const finish = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKeydown);
  };

  const onKeydown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); finish(); }
  };
  document.addEventListener('keydown', onKeydown);

  overlay.querySelector('#sync-confirm-merge')?.addEventListener('click', () => {
    const { applySyncPayload } = syncModuleRef;
    const res = applySyncPayload(payload, 'replace');
    finish();
    if (res.ok) {
      const s = res.mingStar ? `${res.mingStar}坐命` : '你的命盤';
      toast(`已合併同步你的命盤：${s}`, 'success', 4200);
      refreshAfterSync();
    } else {
      toast(res.error || '同步失敗，請稍後再試', 'error');
    }
    clearSyncHash();
  });

  overlay.querySelector('#sync-confirm-cancel')?.addEventListener('click', () => {
    finish();
    clearSyncHash();
    toast('已取消同步，本機資料未變動', 'info');
  });

  setTimeout(() => overlay.querySelector('#sync-confirm-merge')?.focus(), 0);
}

// 避免循環依賴：延遲載入 applySyncPayload
import * as syncModuleRef from './sync.js';

/**
 * 同步完成後刷新全站 UI（今日能量卡、人物抽屜、紫微面板）
 */
export function refreshAfterSync() {
  clearSyncHash();
  // 觸發人物面板重新渲染（若抽屜開著）
  window.dispatchEvent(new CustomEvent('personaChanged', { detail: { profileId: null } }));
  window.dispatchEvent(new CustomEvent('syncApplied'));
}

/**
 * HTML 跳脫
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 屬性值跳脫
 * @param {string} str
 * @returns {string}
 */
function escapeAttr(str) {
  return escapeHtml(str);
}

export { parseSyncPayload };
