/**
 * 極細線向量圖示模組（基於 lucide 精選樹搖導入）
 * 統一取代系統 Emoji，維持 1.35px 線條重量與 currentColor 適配
 */

import {
  Volume2,
  VolumeX,
  Copy,
  Image,
  Zap,
  Sparkles,
  Sun,
  Flower2,
  Crown,
  Brain,
  User,
  Check,
  Calendar,
  RefreshCw,
  PenLine,
  Trash2,
  ThumbsUp,
  ThumbsDown,
  Smartphone
} from 'lucide';

const ICON_NODES = {
  volumeOn: Volume2,
  volumeOff: VolumeX,
  copy: Copy,
  image: Image,
  zap: Zap,
  sparkles: Sparkles,
  sun: Sun,
  flower: Flower2,
  crown: Crown,
  brain: Brain,
  user: User,
  check: Check,
  calendar: Calendar,
  refresh: RefreshCw,
  pen: PenLine,
  trash: Trash2,
  thumbsUp: ThumbsUp,
  thumbsDown: ThumbsDown,
  smartphone: Smartphone
};

function serializeAttr(attrs) {
  return Object.entries(attrs || {})
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)
    .join(' ');
}

/**
 * 產生極細線向量 SVG 字串
 * @param {keyof ICON_NODES} name
 * @param {number} [size=16]
 * @returns {string}
 */
export function icon(name, size = 16) {
  const nodes = ICON_NODES[name];
  if (!Array.isArray(nodes)) return '';

  const children = nodes
    .map(([tag, attrs]) => `<${tag} ${serializeAttr(attrs)} />`)
    .join('');

  return `<svg class="ui-icon ui-icon-${name}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</svg>`;
}

export { ICON_NODES };
