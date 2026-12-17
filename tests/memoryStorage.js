import { setStorage } from '../assets/scripts/systems/storage';

export function useMemoryStorage() {
  const values = new Map();
  const storage = {
    clear: () => values.clear(),
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); },
  };
  setStorage(storage);
  return storage;
}
