import { useMemoryStorage } from './memoryStorage';
const {
  SETTINGS_KEY, DEFAULTS, ANIM_SPEEDS, THEMES, isValidTheme,
  normalizeSettings, loadSettings, saveSettings, resetSettings, applySettings,
} = require('../assets/scripts/systems/settings');

const storage = useMemoryStorage();

function setStored(raw) {
  storage.setItem(SETTINGS_KEY, raw);
}

describe('settings.normalizeSettings', () => {
  test('非法输入回退全部默认值', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULTS);
    expect(normalizeSettings('garbage')).toEqual(DEFAULTS);
    expect(normalizeSettings(undefined)).toEqual(DEFAULTS);
  });

  test('仅接受合法主题/音量/速度/布尔值，其余回退默认', () => {
    const s = normalizeSettings({
      theme: 'dark',
      soundVolume: 0.8,
      bgmVolume: 0.2,
      animSpeed: 2,
      colorBlind: true,
      leftHanded: true,
    });
    expect(s).toMatchObject({
      theme: 'dark', soundVolume: 0.8, bgmVolume: 0.2,
      animSpeed: 2, colorBlind: true, leftHanded: true,
    });

    // 非法值回退
    const bad = normalizeSettings({
      theme: 'nonexistent', soundVolume: 7, bgmVolume: -3,
      animSpeed: 3, colorBlind: 'yes', leftHanded: 1,
    });
    expect(bad).toMatchObject({
      theme: DEFAULTS.theme, soundVolume: 1, bgmVolume: 0,
      animSpeed: DEFAULTS.animSpeed, colorBlind: false, leftHanded: false,
    });
  });

  test('音量钳制到 [0,1]，动画速度限白名单', () => {
    expect(normalizeSettings({ soundVolume: 1.5 }).soundVolume).toBe(1);
    expect(normalizeSettings({ soundVolume: -1 }).soundVolume).toBe(0);
    expect(ANIM_SPEEDS).toEqual([0.5, 1, 2]);
  });
});

describe('settings.load/save/reset', () => {
  beforeEach(() => storage.clear());

  test('无存档返回默认', () => {
    expect(loadSettings()).toEqual(DEFAULTS);
  });

  test('损坏存档返回默认', () => {
    setStored('{{{ not json');
    expect(loadSettings()).toEqual(DEFAULTS);
  });

  test('save 规范化后持久化并回读', () => {
    const saved = saveSettings({ theme: 'fresh', soundVolume: 0.9, animSpeed: 0.5, leftHanded: true });
    expect(saved.theme).toBe('fresh');
    expect(loadSettings()).toMatchObject({ theme: 'fresh', animSpeed: 0.5, leftHanded: true });
  });

  test('reset 清空存档并返回默认', () => {
    saveSettings({ theme: 'dark' });
    expect(resetSettings()).toEqual(DEFAULTS);
    expect(loadSettings()).toEqual(DEFAULTS);
  });
});

describe('settings.applySettings', () => {
  test('四套主题可用，非法主题回退到默认主题', () => {
    expect(THEMES.map(t => t.id)).toEqual(['default', 'dark', 'fresh', 'sunset']);
    expect(THEMES.every(t => t.name && isValidTheme(t.id))).toBe(true);
    expect(isValidTheme('unknown')).toBe(false);
    expect(applySettings({ theme: 'unknown' }).theme).toBe(DEFAULTS.theme);
  });

  test('向视图与音频回调传递规范化后的设置', () => {
    const apply = jest.fn();
    const settings = applySettings({
      theme: 'dark', soundVolume: 2, bgmVolume: 0.33, animSpeed: 2, colorBlind: true, leftHanded: true,
    }, apply);
    expect(apply).toHaveBeenCalledWith({
      theme: 'dark', soundVolume: 1, bgmVolume: 0.33, animSpeed: 2, colorBlind: true, leftHanded: true,
    });
    expect(apply).toHaveBeenCalledWith(settings);
  });
});
