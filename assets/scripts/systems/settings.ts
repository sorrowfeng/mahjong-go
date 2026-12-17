import { isRecord, readRecord, removeRecord, saveRecord } from './storage';

export const SETTINGS_KEY = 'mahjong-settings-v1';
export const THEMES = [
  { id: 'default', name: '木韵' },
  { id: 'dark', name: '暗夜' },
  { id: 'fresh', name: '清新' },
  { id: 'sunset', name: '暮色' },
] as const;
export type ThemeId = typeof THEMES[number]['id'];
export const DEFAULT_THEME_ID = 'default';
export const ANIM_SPEEDS = [0.5, 1, 2];

export interface Settings {
  theme: ThemeId;
  soundVolume: number;
  bgmVolume: number;
  animSpeed: number;
  colorBlind: boolean;
  leftHanded: boolean;
}

export const DEFAULTS: Readonly<Settings> = Object.freeze({
  theme: DEFAULT_THEME_ID,
  soundVolume: 0.42,
  bgmVolume: 0.18,
  animSpeed: 1,
  colorBlind: false,
  leftHanded: false,
});

export function isValidTheme(id: unknown): id is ThemeId {
  return THEMES.some(theme => theme.id === id);
}

function volume(value: unknown, fallback: number) {
  if (typeof value !== 'number' && typeof value !== 'string') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function normalizeSettings(raw: unknown): Settings {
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

export function saveSettings(settings: Partial<Settings>) {
  return saveRecord(SETTINGS_KEY, normalizeSettings(settings));
}

export function resetSettings(): Settings {
  removeRecord(SETTINGS_KEY);
  return { ...DEFAULTS };
}

// 由调用方传入 Cocos 视图和音频的应用逻辑，设置模块本身不引用场景对象。
export function applySettings(settings: Partial<Settings>, apply?: (s: Settings) => void) {
  const normalized = normalizeSettings(settings);
  apply?.(normalized);
  return normalized;
}
