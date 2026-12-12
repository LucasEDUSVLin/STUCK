import { loadHistory } from "./history.js";
import { includeLegacy, loadMerchandise } from "./merchandise.js?v=11";

const KEY = "stuck-merchandise-v1";

function openDatabase(indexedDB) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("stuck-history", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("data");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Feche outras abas do STUCK e tente novamente."));
    request.onsuccess = () => resolve(request.result);
  });
}

function memoryStorage(raw) {
  let value = raw;
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
  };
}

function transact(db, operation, key = KEY) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("data", "readwrite");
    const store = transaction.objectStore("data");
    const request = store.get(key);
    let result;
    let failure;
    request.onsuccess = () => {
      try {
        result = operation(request.result, store);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(failure || transaction.error || new Error("A operação foi cancelada."));
    transaction.onerror = () => {};
  });
}

export async function initializeStorage(indexedDB, localStorage) {
  const db = await openDatabase(indexedDB);
  try {
    const records = await transact(db, (raw, store) => {
      if (raw !== undefined) return loadMerchandise(memoryStorage(raw));
      const memory = memoryStorage(localStorage.getItem(KEY));
      const legacy = loadHistory(localStorage);
      const migrated = includeLegacy(memory, legacy);
      store.put(JSON.stringify(migrated), KEY);
      return migrated;
    });
    return { db, records };
  } catch (error) {
    db.close();
    throw error;
  }
}

export function updateStorage(db, operation, key = KEY) {
  return transact(db, (raw, store) => {
    if (raw === undefined && key === KEY) throw new Error("Histórico não inicializado.");
    const memory = memoryStorage(raw ?? null);
    const result = operation(memory);
    const value = memory.getItem(key);
    if (value !== null) store.put(value, key);
    return result;
  }, key);
}
