// 设置数据层。界面/音频副作用由 app 的 applySettings 调用完成。
import { isRecord, readRecord, removeRecord, saveRecord } from './storage.js';

export const SETTINGS_KEY = 'mahjong-settings-v1';
export const THEMES = [
  { id: 'default', name: '青玉' },
  { id: 'dark', name: '暗夜' },
  { id: 'fresh', name: '清新' },
  { id: 'sunset', name: '暮色' },
];
export const DEFAULT_THEME_ID = 'default';
export const ANIM_SPEEDS = [0.5, 1, 2];

export const DEFAULTS = Object.freeze({
  theme: DEFAULT_THEME_ID,
  soundVolume: 0.42,
  bgmVolume: 0.18,
  animSpeed: 1,
  colorBlind: false,
  leftHanded: false,
});

export function isValidTheme(id) {
  return THEMES.some(theme => theme.id === id);
}

function volume(value, fallback) {
  if (typeof value !== 'number' && typeof value !== 'string') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function normalizeSettings(raw) {
  const src = isRecord(raw) ? raw : {};
  const speed = typeof src.animSpeed === 'string' ? Number(src.animSpeed) : src.animSpeed;
  return {
    theme: isValidTheme(src.theme) ? src.theme : DEFAULTS.theme,
    soundVolume: volume(src.soundVolume, DEFAULTS.soundVolume),
    bgmVolume: volume(src.bgmVolume, DEFAULTS.bgmVolume),
    animSpeed: typeof speed === 'number' && ANIM_SPEEDS.includes(speed) ? speed : DEFAULTS.animSpeed,
    colorBlind: typeof src.colorBlind === 'boolean' ? src.colorBlind : DEFAULTS.colorBlind,
    leftHanded: typeof src.leftHanded === 'boolean' ? src.leftHanded : DEFAULTS.leftHanded,
  };
}

export function loadSettings() {
  return normalizeSettings(readRecord(SETTINGS_KEY));
}

export function saveSettings(settings) {
  return saveRecord(SETTINGS_KEY, normalizeSettings(settings));
}

export function resetSettings() {
  removeRecord(SETTINGS_KEY);
  return { ...DEFAULTS };
}

// 由调用方传入界面和音频的应用逻辑，设置模块本身不引用场景对象。
export function applySettings(settings, apply) {
  const normalized = normalizeSettings(settings);
  apply?.(normalized);
  return normalized;
}
