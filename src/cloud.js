import { loadMerchandise } from "./merchandise.js";
import { visibleEntries } from "./analysis.js";

const KEY = "stuck-merchandise-v1";

function memoryStorage(records) {
  let value = JSON.stringify(records);
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
    records: () => loadMerchandise({ getItem: () => value }),
  };
}

async function readRow(client, userId) {
  const { data, error } = await client.from("stuck_histories")
    .select("revision, records").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`Não foi possível carregar o histórico na nuvem: ${error.message}`);
  if (data) loadMerchandise({ getItem: () => JSON.stringify(data.records) });
  return data;
}

export async function readCloud(client, userId) {
  const row = await readRow(client, userId);
  return row ? row.records : [];
}

export async function updateCloud(client, userId, operation) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = await readRow(client, userId);
    const storage = memoryStorage(row?.records ?? []);
    const result = operation(storage);
    if (result === null) return null;
    const records = storage.records();
    if (!row) {
      const { error } = await client.from("stuck_histories")
        .insert({ user_id: userId, revision: 1, records });
      if (!error) return result;
      if (error.code === "23505") continue;
      throw new Error(`Não foi possível salvar o histórico na nuvem: ${error.message}`);
    }
    const { data, error } = await client.from("stuck_histories")
      .update({ records, revision: row.revision + 1 })
      .eq("user_id", userId).eq("revision", row.revision).select("revision").maybeSingle();
    if (error) throw new Error(`Não foi possível salvar o histórico na nuvem: ${error.message}`);
    if (data) return result;
  }
  throw new Error("O histórico foi alterado em outro dispositivo. Tente novamente.");
}

export function mergeLocalRecords(storage, localRecords) {
  const cloudRecords = loadMerchandise(storage);
  const known = new Set(cloudRecords.map((record) => record.trackingNumber));
  const missing = localRecords.filter((record) => !known.has(record.trackingNumber)).map((record) => {
    const entries = visibleEntries(record);
    return { ...record, headers: entries.map(([header]) => header), values: entries.map(([, value]) => value) };
  });
  const merged = [...cloudRecords, ...missing];
  storage.setItem(KEY, JSON.stringify(merged));
  return merged;
}
