import { readRecord, removeRecord, saveRecord, setStorage } from '../assets/scripts/systems/storage';
import { useMemoryStorage } from './memoryStorage';

describe('系统存储适配器', () => {
  test('可以切换存储实例，各实例的存档互不影响', () => {
    const first = useMemoryStorage();
    saveRecord('play', { mode: 'daily' });
    useMemoryStorage();
    expect(readRecord('play')).toEqual({});
    setStorage(first);
    expect(readRecord('play')).toEqual({ mode: 'daily' });
    removeRecord('play');
    expect(readRecord('play')).toEqual({});
  });

  test.each(['[]', 'null', '"string"', 'false', '1', '{'])('拒绝非记录存档 %s', raw => {
    useMemoryStorage().setItem('play', raw);
    expect(readRecord('play')).toEqual({});
  });

  test('未初始化和设备无法读写存储时仍可继续游戏', () => {
    const fail = () => { throw new Error('storage unavailable'); };
    for (const adapter of [null, { getItem: fail, setItem: fail, removeItem: fail }]) {
      setStorage(adapter);
      const entry = { mode: 'classic' };
      expect(saveRecord('play', entry)).toBe(entry);
      expect(readRecord('play')).toEqual({});
      expect(() => removeRecord('play')).not.toThrow();
    }
  });
});
