import { loadMerchandise } from "./merchandise.js?v=11";
import { loadDebts } from "./debts.js";

function memoryStorage(records, validate) {
  let value = JSON.stringify(records);
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; },
    records: () => validate({ getItem: () => value }),
  };
}

async function readRow(client, userId, table, validate) {
  const { data, error } = await client.from(table)
    .select("revision, records").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`Não foi possível carregar ${table === "stuck_debts" ? "os débitos" : "o histórico"} na nuvem: ${error.message}`);
  if (data) validate({ getItem: () => JSON.stringify(data.records) });
  return data;
}

export async function readCloud(client, userId, kind = "history") {
  const table = kind === "debt" ? "stuck_debts" : "stuck_histories";
  const row = await readRow(client, userId, table, kind === "debt" ? loadDebts : loadMerchandise);
  return row ? row.records : [];
}

export async function updateCloud(client, userId, operation, kind = "history") {
  const table = kind === "debt" ? "stuck_debts" : "stuck_histories";
  const validate = kind === "debt" ? loadDebts : loadMerchandise;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = await readRow(client, userId, table, validate);
    const storage = memoryStorage(row?.records ?? [], validate);
    const result = operation(storage);
    if (result === null) return null;
    const records = storage.records();
    if (!row) {
      const { error } = await client.from(table)
        .insert({ user_id: userId, revision: 1, records });
      if (!error) return result;
      if (error.code === "23505") continue;
      throw new Error(`Não foi possível salvar ${kind === "debt" ? "os débitos" : "o histórico"} na nuvem: ${error.message}`);
    }
    const { data, error } = await client.from(table)
      .update({ records, revision: row.revision + 1 })
      .eq("user_id", userId).eq("revision", row.revision).select("revision").maybeSingle();
    if (error) throw new Error(`Não foi possível salvar ${kind === "debt" ? "os débitos" : "o histórico"} na nuvem: ${error.message}`);
    if (data) return result;
  }
  throw new Error("O histórico foi alterado em outro dispositivo. Tente novamente.");
}
