import { isTrackedSpxHeader } from "./analysis.js?v=6";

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
    typeof record.updatedAt === "string" && !Number.isNaN(Date.parse(record.updatedAt)) &&
    (record.isNew === undefined || typeof record.isNew === "boolean") &&
    (record.spxUpdatedAt === undefined || record.spxUpdatedAt === null ||
      (typeof record.spxUpdatedAt === "string" && !Number.isNaN(Date.parse(record.spxUpdatedAt)))) &&
    (record.versions === undefined || (Array.isArray(record.versions) && record.versions.every((version) =>
      version && Array.isArray(version.headers) && version.headers.every((value) => typeof value === "string") &&
      new Set(version.headers).size === version.headers.length &&
      Array.isArray(version.values) && version.values.length === version.headers.length &&
      version.values.every((value) => typeof value === "string") &&
      typeof version.updatedAt === "string" && !Number.isNaN(Date.parse(version.updatedAt)) &&
      (version.color === undefined || Object.hasOwn(COLORS, version.color)) &&
      (version.changedAt === undefined || (typeof version.changedAt === "string" && !Number.isNaN(Date.parse(version.changedAt))))
    )));
}

function snapshot(record, changedAt) {
  const indexes = record.headers
    .map((header, index) => ({ header, index }))
    .filter(({ header }) => !header.startsWith("SPX: ") || isTrackedSpxHeader(header));
  return {
    headers: indexes.map(({ header }) => header),
    values: indexes.map(({ index }) => record.values[index]),
    updatedAt: record.updatedAt,
    color: record.color,
    changedAt,
  };
}

function normalizedHeader(header) {
  return header.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]/g, "");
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
  const retainedColumns = reconciliation.headers
    .map((header, index) => ({ header, index }))
    .filter(({ header }) => !header.startsWith("SPX: ") || isTrackedSpxHeader(header));
  reconciliation = {
    ...reconciliation,
    headers: retainedColumns.map(({ header }) => header),
    rows: reconciliation.rows.map((row) => retainedColumns.map(({ index }) => row[index])),
  };
  const records = loadMerchandise(storage);
  for (const record of records) {
    record.isNew = false;
    record.versions ??= [];
  }
  const byTracking = new Map(records.map((record) => [record.trackingNumber, record]));
  const updatedAt = new Date().toISOString();
  const imported = new Set();
  for (const row of reconciliation.rows) {
    const trackingNumber = row[trackingIndex]?.trim().toLocaleUpperCase("pt-BR");
    if (!trackingNumber || imported.has(trackingNumber)) throw new Error("Os códigos BR da importação são inválidos ou repetidos.");
    imported.add(trackingNumber);
    const previous = byTracking.get(trackingNumber);
    let headers = reconciliation.headers;
    let values = row;
    if (previous && reconciliation.headers[0] === "Resultado da conciliação" &&
        row[0] === "Não encontrada no SPX") {
      const oldFields = previous.headers
        .map((header, index) => [header, previous.values[index]])
        .filter(([header]) => header.startsWith("SPX: ") && isTrackedSpxHeader(header));
      const oldValues = new Map(oldFields);
      const byNormalized = new Map();
      for (const [header, value] of oldFields) {
        const key = normalizedHeader(header);
        if (!byNormalized.has(key)) byNormalized.set(key, []);
        byNormalized.get(key).push(value);
      }
      const newHeaders = new Set(reconciliation.headers.map(normalizedHeader));
      headers = [...reconciliation.headers, ...oldFields.map(([header]) => header)
        .filter((header) => !newHeaders.has(normalizedHeader(header)) ||
          ((byNormalized.get(normalizedHeader(header))?.length ?? 0) > 1 && !reconciliation.headers.includes(header)))];
      values = headers.map((header, index) => {
        if (!header.startsWith("SPX: ")) return row[index];
        if (oldValues.has(header)) return oldValues.get(header);
        const possible = byNormalized.get(normalizedHeader(header)) ?? [];
        return possible.length === 1 ? possible[0] : "";
      });
    }
    const changed = previous && (JSON.stringify(previous.headers) !== JSON.stringify(headers) ||
      JSON.stringify(previous.values) !== JSON.stringify(values));
    const matched = reconciliation.headers[0] === "Resultado da conciliação" && row[0] === "Encontrada no SPX";
    const previousMatched = previous?.headers[0] === "Resultado da conciliação" &&
      previous.values[0] === "Encontrada no SPX";
    const record = {
      trackingNumber,
      color: previous?.color ?? "",
      headers,
      values,
      updatedAt,
      isNew: !previous,
      spxUpdatedAt: matched ? updatedAt : previous?.spxUpdatedAt ?? (previousMatched ? previous.updatedAt : null),
      versions: previous ? [...(previous.versions ?? []), ...(changed ? [snapshot(previous, updatedAt)] : [])] : [],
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

export function summarizeImport(records, reconciliation, trackingIndex) {
  const known = new Set(records.map((record) => record.trackingNumber));
  const incoming = new Set(reconciliation.rows.map((row) => row[trackingIndex].trim().toLocaleUpperCase("pt-BR")));
  const added = [...incoming].filter((trackingNumber) => !known.has(trackingNumber)).length;
  return { added, existing: incoming.size - added, absent: [...known].filter((trackingNumber) => !incoming.has(trackingNumber)).length };
}

export function merchandiseFingerprint(records) {
  return JSON.stringify(records, (_key, value) => {
    if (!value || Array.isArray(value) || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  });
}

export function saveColor(storage, trackingNumber, color) {
  if (!Object.hasOwn(COLORS, color)) throw new Error("Cor inválida.");
  const records = loadMerchandise(storage);
  for (const entry of records) entry.versions ??= [];
  const record = records.find((item) => item.trackingNumber === trackingNumber);
  if (!record) throw new Error("Mercadoria não encontrada no histórico.");
  if (record.color !== color) {
    record.versions = [...(record.versions ?? []), snapshot(record, new Date().toISOString())];
  }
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
