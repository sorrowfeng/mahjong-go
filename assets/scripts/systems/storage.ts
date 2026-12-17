// 启动时注入 sys.localStorage。无可用存储时仍可游玩，读取退回各模块默认值。
export interface GameStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

let storage: GameStorage | null = null;

export function setStorage(adapter: GameStorage | null) {
  storage = adapter;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function readRecord(key: string): Record<string, unknown> {
  try {
    const raw = storage?.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveRecord<T extends object>(key: string, data: T): T {
  try {
    storage?.setItem(key, JSON.stringify(data));
  } catch { /* 存储不可写时保留内存中的状态 */ }
  return data;
}

export function removeRecord(key: string) {
  try {
    storage?.removeItem(key);
  } catch { /* 存储不可写 */ }
}
