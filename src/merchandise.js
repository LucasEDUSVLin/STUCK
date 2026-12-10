const STORAGE_KEY = "stuck-merchandise-v1";

export const COLORS = {
  "": "Sem cor",
  orange: "Laranja",
  yellow: "Amarelo",
  green: "Verde",
  blue: "Azul",
  purple: "Roxo",
  red: "Vermelho",
};

function validRecord(record) {
  return record && typeof record.trackingNumber === "string" && record.trackingNumber.trim() &&
    typeof record.color === "string" && Object.hasOwn(COLORS, record.color) &&
    Array.isArray(record.headers) && record.headers.every((value) => typeof value === "string") &&
    new Set(record.headers).size === record.headers.length &&
    Array.isArray(record.values) && record.values.length === record.headers.length &&
    record.values.every((value) => typeof value === "string") &&
    typeof record.updatedAt === "string" && !Number.isNaN(Date.parse(record.updatedAt));
}

export function loadMerchandise(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  let records;
  try {
    records = JSON.parse(raw);
  } catch {
    throw new Error("Os dados do histórico estão inválidos e não foram alterados.");
  }
  if (!Array.isArray(records) || !records.every(validRecord) ||
      new Set(records.map((record) => record.trackingNumber)).size !== records.length) {
    throw new Error("Os dados do histórico estão inválidos e não foram alterados.");
  }
  return records;
}

export function saveImport(storage, reconciliation, trackingIndex) {
  const records = loadMerchandise(storage);
  const byTracking = new Map(records.map((record) => [record.trackingNumber, record]));
  const updatedAt = new Date().toISOString();
  const imported = new Set();
  for (const row of reconciliation.rows) {
    const trackingNumber = row[trackingIndex]?.trim().toLocaleUpperCase("pt-BR");
    if (!trackingNumber || imported.has(trackingNumber)) throw new Error("Os códigos BR da importação são inválidos ou repetidos.");
    imported.add(trackingNumber);
    const previous = byTracking.get(trackingNumber);
    const record = {
      trackingNumber,
      color: previous?.color ?? "",
      headers: reconciliation.headers,
      values: row,
      updatedAt,
    };
    if (!validRecord(record)) throw new Error("As colunas ou dados da importação são inválidos ou repetidos.");
    if (previous) {
      records[records.indexOf(previous)] = record;
    } else {
      records.push(record);
    }
    byTracking.set(trackingNumber, record);
  }
  storage.setItem(STORAGE_KEY, JSON.stringify(records));
  return records;
}

export function saveColor(storage, trackingNumber, color) {
  if (!Object.hasOwn(COLORS, color)) throw new Error("Cor inválida.");
  const records = loadMerchandise(storage);
  const record = records.find((item) => item.trackingNumber === trackingNumber);
  if (!record) throw new Error("Mercadoria não encontrada no histórico.");
  record.color = color;
  storage.setItem(STORAGE_KEY, JSON.stringify(records));
  return records;
}

export function includeLegacy(storage, legacyRecords) {
  const records = loadMerchandise(storage);
  const known = new Set(records.map((record) => record.trackingNumber));
  let added = false;
  for (const legacy of legacyRecords) {
    const trackingNumber = legacy.trackingNumber.trim().toLocaleUpperCase("pt-BR");
    if (!known.has(trackingNumber)) {
      records.push({
        trackingNumber,
        color: "",
        headers: ["TN"],
        values: [trackingNumber],
        updatedAt: legacy.entries.at(-1).timestamp,
      });
      known.add(trackingNumber);
      added = true;
    }
  }
  if (added) storage.setItem(STORAGE_KEY, JSON.stringify(records));
  return records;
}

export function tableData(records) {
  const headers = [...new Set(records.flatMap((record) => record.headers))];
  return {
    headers,
    rows: records.map((record) => {
      const cells = new Map(record.headers.map((header, index) => [header, record.values[index]]));
      return headers.map((header) => cells.get(header) ?? "");
    }),
  };
}
