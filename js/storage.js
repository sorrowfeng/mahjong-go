// 本地存储适配。桌面端由 sys.localStorage 注入，Web 默认使用 localStorage。
// undefined 表示尚未注入（浏览器默认使用 localStorage）；null 表示显式禁用存储。
let storage;

export function setStorage(adapter) {
  storage = adapter;
}

function backend() {
  if (storage !== undefined) return storage;
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function readRecord(key) {
  try {
    const raw = backend()?.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function saveRecord(key, data) {
  try {
    backend()?.setItem(key, JSON.stringify(data));
  } catch { /* 存储不可写时保留内存中的状态 */ }
  return data;
}

export function removeRecord(key) {
  try {
    backend()?.removeItem(key);
  } catch { /* 存储不可写 */ }
}
