/**
 * 儀式音效模組 v1.0
 *
 * 設計原則：
 * 1. 純 Web Audio API 合成，零外部音檔（離線可用、無網路請求）
 * 2. 音效對應卦象語意（銅錢聲、爻位聲、印章聲等）
 * 3. 使用者互動後才初始化 AudioContext（符合瀏覽器自動播放政策）
 * 4. 提供靜音開關與偏好持久化
 */

const STORAGE_KEY = 'suanming_sound_pref';

let audioCtx = null;
let masterGain = null;
let enabled = readPref();

/** 讀取音效偏好 */
function readPref() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

/** 儲存音效偏好 */
function savePref(value) {
  enabled = !!value;
  try {
    localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // 忽略儲存失敗（隱私模式）
  }
}

/**
 * 初始化 AudioContext（需在使用者互動後呼叫）
 * @returns {AudioContext|null}
 */
function ensureContext() {
  if (!enabled) return null;
  if (audioCtx) {
    if (audioCtx.state === 'suspended') {
      // 恢復播放失敗不影響主流程（瀏覽器可能仍未獲得使用者手勢）
      audioCtx.resume().catch((err) => {
        console.warn('[sound] 無法恢復 AudioContext：', err);
      });
    }
    return audioCtx;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.18;
    masterGain.connect(audioCtx.destination);
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * 播放單一音符
 * @param {number} freq 頻率（Hz）
 * @param {number} startOffset 起始延遲（秒）
 * @param {number} duration 持續時間（秒）
 * @param {OscillatorType} type 波形
 * @param {number} volume 音量（0-1）
 */
function playNote(freq, startOffset = 0, duration = 0.2, type = 'sine', volume = 0.6) {
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  // 淡入淡出，避免爆音
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(masterGain);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * 播放噪音（用於銅錢、金屬敲擊聲）
 * @param {number} startOffset
 * @param {number} duration
 * @param {number} volume
 * @param {number} [filterFreq] 帶通中心頻率
 */
function playNoise(startOffset = 0, duration = 0.12, volume = 0.4, filterFreq = 2400) {
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  const now = ctx.currentTime + startOffset;
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.floor(sampleRate * duration);

  const buffer = ctx.createBuffer(1, frameCount, sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    // 指數衰減的隨機噪音
    channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frameCount, 3);
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  filter.Q.value = 1.2;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(masterGain);
  source.start(now);
}

/**
 * 音效清單
 */
const SOUNDS = {
  /** 銅錢落桌（三枚） */
  coin() {
    playNoise(0, 0.09, 0.5, 2800);
    playNoise(0.045, 0.08, 0.4, 3200);
    playNote(1750, 0.01, 0.07, 'triangle', 0.25);
  },

  /** 爻位落定（起卦完成一爻） */
  yao(index = 0) {
    // 五音階遞進（宮商角徵羽），讓 6 爻形成音階
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
    const freq = scale[index % scale.length];
    playNote(freq, 0, 0.42, 'sine', 0.5);
    playNote(freq * 2, 0.01, 0.24, 'sine', 0.16);
  },

  /** 起卦儀式完成 */
  complete() {
    playNote(523.25, 0, 0.6, 'sine', 0.5);
    playNote(659.25, 0.12, 0.6, 'sine', 0.45);
    playNote(783.99, 0.24, 0.8, 'sine', 0.4);
    playNote(1046.5, 0.36, 1.0, 'sine', 0.3);
  },

  /** 印章落下（命盤排定） */
  stamp() {
    playNoise(0, 0.14, 0.55, 700);
    playNote(98, 0, 0.24, 'sine', 0.6);
  },

  /** 輕點回饋（成功） */
  tick() {
    playNote(880, 0, 0.08, 'sine', 0.3);
  },

  /** 錯誤提示 */
  error() {
    playNote(220, 0, 0.16, 'sawtooth', 0.22);
    playNote(180, 0.1, 0.2, 'sawtooth', 0.18);
  },

  /** 頁面切換 */
  transition() {
    playNote(659.25, 0, 0.14, 'sine', 0.2);
  },

  /** 卡片抽籤 */
  card() {
    playNoise(0, 0.2, 0.22, 5000);
    playNote(1046.5, 0.06, 0.3, 'sine', 0.35);
  }
};

/**
 * 播放指定音效
 * @param {keyof typeof SOUNDS} name
 * @param {number} [arg]
 */
function play(name, arg) {
  if (!enabled) return;
  const fn = SOUNDS[name];
  if (typeof fn === 'function') {
    try {
      fn(arg);
    } catch (e) {
      console.warn('音效播放失敗:', e);
    }
  }
}

/** 取得目前音效開關狀態 */
function isEnabled() {
  return enabled;
}

/**
 * 取得目前靜音狀態（與 isEnabled 互為鏡像，供 UI 語意化使用）
 * @returns {boolean}
 */
function isMuted() {
  return !enabled;
}

/** 切換音效開關 */
function toggle() {
  savePref(!enabled);
  if (enabled) {
    ensureContext();
    play('tick');
  }
  return enabled;
}

/** 設定音效開關 */
function setEnabled(value) {
  savePref(value);
  if (enabled) ensureContext();
  return enabled;
}

/**
 * 設定靜音狀態
 * @param {boolean} value true=靜音，false=恢復音效
 * @returns {boolean} 目前的靜音狀態
 */
function setMuted(value) {
  const willMute = !!value;
  savePref(!willMute);
  if (!willMute) {
    ensureContext();
    play('tick');
  }
  return willMute;
}

/**
 * 在第一次使用者互動時解鎖 AudioContext
 * （瀏覽器自動播放政策要求）
 */
function unlockOnFirstInteraction() {
  const handler = () => {
    ensureContext();
    document.removeEventListener('pointerdown', handler);
    document.removeEventListener('keydown', handler);
  };
  document.addEventListener('pointerdown', handler, { once: true });
  document.addEventListener('keydown', handler, { once: true });
}

export {
  play,
  isEnabled,
  isMuted,
  toggle,
  setEnabled,
  setMuted,
  unlockOnFirstInteraction,
  SOUNDS
};
