/**
 * UI 基礎設施 v1.0
 * 統一黑金 Toast 通知系統 + 支援 Esc/Enter/Backdrop 的自訂 Modal
 * 全面取代原生 alert / prompt / confirm
 */

// ===== 樣式注入（延遲載入，避免阻塞首屏）=====
const STYLE_ID = 'suanming-ui-styles';

const UI_STYLES = `
.ui-toast-stack {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9000;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(92vw, 420px);
  pointer-events: none;
}
.ui-toast {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 16px;
  background: #111110;
  border: 1px solid #2a2825;
  border-left: 3px solid #c9a84c;
  border-radius: 8px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.48);
  color: #f0ede6;
  font-family: 'PingFang TC', 'Noto Sans TC', system-ui, sans-serif;
  font-size: 0.875rem;
  line-height: 1.6;
  opacity: 0;
  transform: translateY(-12px);
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.ui-toast.show { opacity: 1; transform: translateY(0); }
.ui-toast.success { border-left-color: #4a9465; }
.ui-toast.error { border-left-color: #c95454; }
.ui-toast.info { border-left-color: #c9a84c; }
.ui-toast.warn { border-left-color: #c9853a; }
.ui-toast-icon { flex-shrink: 0; font-size: 1rem; line-height: 1.5; }
.ui-toast-content { flex: 1; min-width: 0; word-break: break-word; }
.ui-toast-close {
  flex-shrink: 0;
  background: none;
  border: none;
  color: #9c968c;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
  padding: 2px 4px;
  min-width: 24px;
  min-height: 24px;
  border-radius: 4px;
}
.ui-toast-close:hover { color: #f0ede6; }
.ui-toast-close:focus-visible { outline: 2px solid #c9a84c; outline-offset: 2px; }

.ui-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 8000;
  background: rgba(0,0,0,0.72);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  opacity: 0;
  transition: opacity 0.2s ease;
}
.ui-modal-backdrop.open { opacity: 1; }
.ui-modal {
  position: relative;
  width: 100%;
  max-width: 420px;
  max-height: 86vh;
  overflow-y: auto;
  background: #111110;
  border: 1px solid #c9a84c40;
  border-radius: 12px;
  padding: 24px;
  box-shadow: 0 4px 24px rgba(0,0,0,0.48);
  transform: translateY(16px) scale(0.98);
  transition: transform 0.22s ease;
}
.ui-modal-backdrop.open .ui-modal { transform: translateY(0) scale(1); }
.ui-modal-title {
  font-family: 'Noto Serif TC', Georgia, serif;
  font-size: 1.125rem;
  color: #c9a84c;
  margin-bottom: 8px;
  letter-spacing: 0.08em;
}
.ui-modal-desc {
  font-size: 0.8125rem;
  color: #9c968c;
  line-height: 1.65;
  margin-bottom: 16px;
}
.ui-modal-body { margin-bottom: 16px; }
.ui-modal-label {
  display: block;
  font-size: 0.8125rem;
  color: #9c968c;
  margin-bottom: 6px;
}
.ui-modal-textarea, .ui-modal-input {
  width: 100%;
  background: #181715;
  border: 1px solid #2a2825;
  border-radius: 8px;
  color: #f0ede6;
  font-family: 'PingFang TC', 'Noto Sans TC', system-ui, sans-serif;
  /* 16px：iOS Safari 對 < 16px 的輸入框會在聚焦時強制放大整頁 */
  font-size: 1rem;
  line-height: 1.65;
  padding: 10px 14px;
  resize: vertical;
  min-height: 44px;
  outline: none;
  transition: border-color 0.2s, box-shadow 0.2s;
}
.ui-modal-textarea { min-height: 104px; }
.ui-modal-textarea:focus, .ui-modal-input:focus {
  border-color: #c9a84c60;
  box-shadow: 0 0 0 3px #c9a84c20;
}
.ui-modal-textarea:focus-visible, .ui-modal-input:focus-visible { outline: 2px solid #c9a84c; outline-offset: 2px; }
.ui-modal-footer {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  flex-wrap: wrap;
}
.ui-modal-btn {
  min-height: 44px;
  padding: 10px 20px;
  border-radius: 8px;
  font-family: 'PingFang TC', 'Noto Sans TC', system-ui, sans-serif;
  font-size: 0.875rem;
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
}
.ui-modal-btn:focus-visible { outline: 2px solid #c9a84c; outline-offset: 2px; }
.ui-modal-btn:active { transform: scale(0.98); }
.ui-modal-btn.primary { background: #c9a84c; color: #0a0908; font-weight: 500; }
.ui-modal-btn.primary:hover { background: #d4b65a; }
.ui-modal-btn.secondary { background: transparent; color: #c9a84c; border-color: #c9a84c40; }
.ui-modal-btn.secondary:hover { background: #c9a84c20; color: #c9a84c; }
.ui-modal-btn.danger { background: transparent; color: #c95454; border-color: #c9545460; }
.ui-modal-btn.danger:hover { background: #c9545420; color: #c95454; }
.ui-modal-error {
  font-size: 0.8125rem;
  color: #c95454;
  margin-bottom: 12px;
  display: none;
}
.ui-modal-error.show { display: block; }
`;

/** 注入 UI 樣式（僅一次） */
function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = UI_STYLES;
  document.head.appendChild(style);
}

// ===== Toast 通知系統 =====
const TOAST_ICONS = {
  success: '✓',
  error: '✕',
  info: 'ℹ',
  warn: '!'
};

let toastStack = null;

function getToastStack() {
  if (toastStack && document.body.contains(toastStack)) return toastStack;
  toastStack = document.createElement('div');
  toastStack.className = 'ui-toast-stack';
  toastStack.setAttribute('role', 'status');
  toastStack.setAttribute('aria-live', 'polite');
  document.body.appendChild(toastStack);
  return toastStack;
}

/**
 * 顯示 Toast 通知
 * @param {string} message - 訊息內容
 * @param {'success'|'error'|'info'|'warn'} type - 類型
 * @param {number} duration - 顯示毫秒數（0 表示不自動關閉）
 */
function toast(message, type = 'info', duration = 3200) {
  if (!message) return null;
  ensureStyles();

  const stack = getToastStack();
  const el = document.createElement('div');
  el.className = `ui-toast ${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = 'ui-toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = TOAST_ICONS[type] || TOAST_ICONS.info;

  const content = document.createElement('div');
  content.className = 'ui-toast-content';
  content.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.className = 'ui-toast-close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '關閉通知');
  closeBtn.textContent = '✕';

  el.appendChild(icon);
  el.appendChild(content);
  el.appendChild(closeBtn);

  let timer = null;
  const dismiss = () => {
    if (timer) clearTimeout(timer);
    el.classList.remove('show');
    setTimeout(() => el.remove(), 260);
  };

  closeBtn.addEventListener('click', dismiss);
  stack.appendChild(el);

  // 強制觸發 reflow 以啟動 transition
  requestAnimationFrame(() => el.classList.add('show'));

  if (duration > 0) {
    timer = setTimeout(dismiss, duration);
  }

  return { dismiss, element: el };
}

// ===== 自訂 Modal 系統 =====
let activeModal = null;

/**
 * 開啟自訂 Modal
 * @param {Object} options
 * @param {string} options.title - 標題
 * @param {string} [options.description] - 說明文字
 * @param {string} [options.inputType] - 'textarea' | 'text'（提供輸入框）
 * @param {string} [options.inputValue] - 輸入框預設值
 * @param {string} [options.placeholder] - 輸入框提示
 * @param {string} [options.error] - 錯誤提示（會顯示在輸入框下方）
 * @param {string} [options.confirmText] - 確認按鈕文字
 * @param {string} [options.cancelText] - 取消按鈕文字
 * @param {'primary'|'danger'} [options.confirmVariant] - 確認按鈕樣式
 * @param {boolean} [options.showCancel] - 是否顯示取消按鈕
 * @returns {Promise<string|null>} 輸入值或 null（取消）
 */
function openModal(options = {}) {
  const {
    title = '',
    description = '',
    inputType = 'textarea',
    inputValue = '',
    placeholder = '',
    error = '',
    confirmText = '確認',
    cancelText = '取消',
    confirmVariant = 'primary',
    showCancel = true
  } = options;

  ensureStyles();

  // 同一時間只允許一個 Modal
  if (activeModal) {
    activeModal.close(null);
  }

  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'ui-modal-backdrop';

    const modal = document.createElement('div');
    modal.className = 'ui-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');

    const titleEl = document.createElement('h2');
    titleEl.className = 'ui-modal-title';
    titleEl.id = 'ui-modal-title';
    titleEl.textContent = title;
    modal.appendChild(titleEl);
    modal.setAttribute('aria-labelledby', 'ui-modal-title');

    if (description) {
      const descEl = document.createElement('p');
      descEl.className = 'ui-modal-desc';
      descEl.textContent = description;
      modal.appendChild(descEl);
    }

    let inputEl = null;
    const bodyEl = document.createElement('div');
    bodyEl.className = 'ui-modal-body';

    if (inputType) {
      const labelEl = document.createElement('label');
      labelEl.className = 'ui-modal-label';
      labelEl.textContent = options.inputLabel || '內容';
      labelEl.htmlFor = 'ui-modal-input';

      inputEl = document.createElement(inputType === 'text' ? 'input' : 'textarea');
      inputEl.className = inputType === 'text' ? 'ui-modal-input' : 'ui-modal-textarea';
      inputEl.id = 'ui-modal-input';
      inputEl.value = inputValue;
      if (placeholder) inputEl.placeholder = placeholder;
      if (inputType === 'text') inputEl.type = 'text';

      bodyEl.appendChild(labelEl);
      bodyEl.appendChild(inputEl);
    }

    const errorEl = document.createElement('div');
    errorEl.className = 'ui-modal-error';
    errorEl.setAttribute('role', 'alert');
    if (error) {
      errorEl.textContent = error;
      errorEl.classList.add('show');
    }
    bodyEl.appendChild(errorEl);
    modal.appendChild(bodyEl);

    const footer = document.createElement('div');
    footer.className = 'ui-modal-footer';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'ui-modal-btn secondary';
    cancelBtn.textContent = cancelText;

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = `ui-modal-btn ${confirmVariant === 'danger' ? 'danger' : 'primary'}`;
    confirmBtn.textContent = confirmText;

    if (showCancel) footer.appendChild(cancelBtn);
    footer.appendChild(confirmBtn);
    modal.appendChild(footer);

    backdrop.appendChild(modal);

    let settled = false;
    const close = (value) => {
      if (settled) return;
      settled = true;
      backdrop.classList.remove('open');
      document.removeEventListener('keydown', onKeyDown, true);
      if (activeModal && activeModal.backdrop === backdrop) activeModal = null;
      setTimeout(() => backdrop.remove(), 240);
      resolve(value);
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close(null);
      } else if (e.key === 'Enter') {
        // 輸入框內 Enter 不觸發（textarea 需 Cmd/Ctrl+Enter）
        if (inputEl && inputEl.tagName === 'TEXTAREA' && !(e.metaKey || e.ctrlKey)) return;
        e.preventDefault();
        e.stopPropagation();
        confirmBtn.click();
      }
    };

    const confirm = () => {
      const value = inputEl ? inputEl.value.trim() : '';
      if (options.validate) {
        const msg = options.validate(value);
        if (msg) {
          errorEl.textContent = msg;
          errorEl.classList.add('show');
          inputEl?.focus();
          return;
        }
      }
      close(value);
    };

    confirmBtn.addEventListener('click', confirm);
    cancelBtn.addEventListener('click', () => close(null));
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close(null);
    });
    document.addEventListener('keydown', onKeyDown, true);

    document.body.appendChild(backdrop);
    activeModal = { backdrop, close };

    requestAnimationFrame(() => backdrop.classList.add('open'));
    // 優先聚焦輸入框（自動帶入選取），否則聚焦確認鈕
    setTimeout(() => {
      if (inputEl) {
        inputEl.focus();
        if (inputEl.value) inputEl.setSelectionRange(inputEl.value.length, inputEl.value.length);
      } else {
        confirmBtn.focus();
      }
    }, 60);
  });
}

/**
 * 確認對話框（取代原生 confirm）
 * @returns {Promise<boolean>}
 */
async function confirmDialog(options = {}) {
  const result = await openModal({
    title: options.title || '確認操作',
    description: options.description || '此操作無法復原，確定要繼續嗎？',
    inputType: null,
    confirmText: options.confirmText || '確定',
    cancelText: options.cancelText || '取消',
    confirmVariant: options.confirmVariant || 'danger',
    showCancel: true
  });
  return result !== null;
}

/**
 * 輸入對話框（取代原生 prompt）
 * @returns {Promise<string|null>}
 */
async function promptDialog(options = {}) {
  return openModal({
    title: options.title || '請輸入',
    description: options.description || '',
    inputType: options.inputType || 'textarea',
    inputValue: options.inputValue || '',
    placeholder: options.placeholder || '',
    inputLabel: options.inputLabel || '內容',
    confirmText: options.confirmText || '儲存',
    cancelText: options.cancelText || '取消',
    validate: options.validate
  });
}

/**
 * 確認後執行危險操作，統一錯誤回饋
 * @param {Object} options confirmDialog 選項
 * @param {Function} action 確認後要執行的動作（可拋錯）
 */
async function confirmThen(options, action) {
  const ok = await confirmDialog(options);
  if (!ok) return false;
  try {
    await action();
    return true;
  } catch (err) {
    console.error(err);
    toast(options.errorMessage || '操作失敗，請稍後再試', 'error');
    return false;
  }
}

// ===== 文字複製（Clipboard API + 降級）=====
/**
 * 複製文字到剪貼簿
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyToClipboard(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 降級處理
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * 同步將 PNG dataUrl 轉為 Blob（避免 iOS Safari 非同步 fetch 與大字串 download 失效）
 * @param {string} dataUrl
 * @returns {Blob|null}
 */
function dataUrlToBlob(dataUrl) {
  try {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) return null;
    const header = dataUrl.slice(5, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mime = header.split(';')[0] || 'image/png';
    const isBase64 = header.includes(';base64');
    const raw = isBase64 ? atob(body) : decodeURIComponent(body);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) {
      bytes[i] = raw.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

/**
 * 分享圖卡預覽視窗（適配 iPhone / Android / IG 內建瀏覽器存圖與 9:16 限動分享）
 * @param {string} dataUrl PNG data URL
 * @param {string} filename 下載檔名
 */
function showShareCardModal(dataUrl, filename = 'hexagram.png') {
  if (!dataUrl || typeof document === 'undefined') return;
  ensureStyles();

  document.getElementById('share-preview-modal')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'share-preview-modal';
  overlay.className = 'share-preview-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', '分享圖卡預覽');

  overlay.innerHTML = `
    <div class="share-preview-sheet">
      <div class="share-preview-header">
        <span class="share-preview-title">IG 限動圖卡已生成（9:16）</span>
        <button type="button" class="share-preview-close" aria-label="關閉">✕</button>
      </div>
      <div class="share-preview-hint">手機點「<strong>系統分享 → 儲存影像</strong>」或<strong>長按圖片</strong>即可存進相簿</div>
      <div class="share-preview-img-wrap">
        <img class="share-preview-img" alt="分享圖卡" />
      </div>
      <div class="share-preview-actions">
        <button type="button" class="btn-primary share-preview-native hidden">系統分享</button>
        <a class="btn-secondary share-preview-download">下載圖檔</a>
        <button type="button" class="btn-secondary share-preview-done">關閉</button>
      </div>
    </div>
  `;

  const img = overlay.querySelector('.share-preview-img');
  img.src = dataUrl;

  const blob = dataUrlToBlob(dataUrl);
  const canObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  const blobUrl = (blob && canObjectUrl) ? URL.createObjectURL(blob) : null;

  const dl = overlay.querySelector('.share-preview-download');
  dl.href = blobUrl || dataUrl;
  dl.download = filename;

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    if (blobUrl && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(blobUrl); } catch { /* 忽略 */ }
    }
    overlay.remove();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') close();
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  overlay.querySelector('.share-preview-close')?.addEventListener('click', close);
  overlay.querySelector('.share-preview-done')?.addEventListener('click', close);
  document.addEventListener('keydown', onKeyDown);

  // 偵測瀏覽器環境：IG / LINE 等內建瀏覽器會攔截 <a download>
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
  const isInAppWebView = /Instagram|FBAN|FBAV|Line\//i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  // 同步判斷 Web Share Level 2（檔案分享），避免 iOS 延遲隱藏導致按鈕漏出
  const nativeBtn = overlay.querySelector('.share-preview-native');
  let canShareFile = false;
  let shareFile = null;
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    try {
      shareFile = new File([blob], filename, { type: 'image/png' });
      canShareFile = !navigator.canShare || navigator.canShare({ files: [shareFile] });
    } catch {
      canShareFile = false;
    }
  }

  if (nativeBtn && canShareFile && shareFile) {
    nativeBtn.classList.remove('hidden');
    nativeBtn.addEventListener('click', async () => {
      try {
        await navigator.share({ files: [shareFile], title: '玄機決策所' });
      } catch (err) {
        if (err?.name !== 'AbortError') {
          toast('請直接長按上方圖片儲存至相簿', 'info');
        }
      }
    });
  }

  // 下載圖檔點擊兜底：避免 iOS WebView／IG 內建瀏覽器點擊後靜默無反應
  dl.addEventListener('click', (e) => {
    if (isInAppWebView) {
      e.preventDefault();
      toast('IG / LINE 內建瀏覽器不支援直接下載，請長按上方圖片存至照片（或點右下用 Safari 開啟）', 'info', 4500);
      return;
    }
    if (isIOS && canShareFile && shareFile) {
      e.preventDefault();
      navigator.share({ files: [shareFile], title: '玄機決策所' }).catch((err) => {
        if (err?.name !== 'AbortError') {
          toast('請長按上方圖片「儲存至照片」即可', 'info');
        }
      });
      return;
    }
    if (isIOS) {
      toast('若沒跳出儲存選單，長按上方圖片即可存進照片', 'info');
    } else {
      toast('已開始下載圖檔', 'success');
    }
  });

  document.body.appendChild(overlay);
}

export {
  toast,
  openModal,
  confirmDialog,
  promptDialog,
  confirmThen,
  copyToClipboard,
  dataUrlToBlob,
  showShareCardModal,
  ensureStyles
};
