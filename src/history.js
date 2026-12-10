export const TREATMENT_STATUSES = [
  "Pendente",
  "Em tratamento",
  "Aguardando resposta",
  "Resolvida",
];

const STORAGE_KEY = "stuck-treatment-history-v1";

function isValidEntry(entry) {
  return entry && typeof entry.timestamp === "string" &&
    !Number.isNaN(Date.parse(entry.timestamp)) &&
    TREATMENT_STATUSES.includes(entry.status) &&
    typeof entry.note === "string" &&
    (entry.previousStatus === null || TREATMENT_STATUSES.includes(entry.previousStatus));
}

export function loadHistory(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return [];

  let records;
  try {
    records = JSON.parse(raw);
  } catch {
    throw new Error("O histórico salvo está inválido. Os dados não foram alterados.");
  }
  if (!Array.isArray(records) || records.some((record) =>
    !record || typeof record.trackingNumber !== "string" || !record.trackingNumber.trim() ||
    !TREATMENT_STATUSES.includes(record.status) ||
    !Array.isArray(record.entries) || record.entries.length === 0 ||
    !record.entries.every(isValidEntry) ||
    record.entries.at(-1).status !== record.status
  ) || new Set(records.map((record) => record.trackingNumber)).size !== records.length) {
    throw new Error("O histórico salvo está inválido. Os dados não foram alterados.");
  }
  return records;
}

export function addTrackingNumbers(storage, trackingNumbers) {
  const records = loadHistory(storage);
  const known = new Set(records.map((record) => record.trackingNumber));
  const timestamp = new Date().toISOString();
  let added = false;
  for (const value of trackingNumbers) {
    const trackingNumber = value.trim().toLocaleUpperCase("pt-BR");
    if (!trackingNumber) throw new Error("Não é possível registrar uma BR vazia.");
    if (!known.has(trackingNumber)) {
      records.push({
        trackingNumber,
        status: "Pendente",
        entries: [{ timestamp, previousStatus: null, status: "Pendente", note: "" }],
      });
      known.add(trackingNumber);
      added = true;
    }
  }
  if (added) storage.setItem(STORAGE_KEY, JSON.stringify(records));
  return records;
}

export function updateTreatment(storage, trackingNumber, status, note) {
  if (!TREATMENT_STATUSES.includes(status)) throw new Error("Situação de tratamento inválida.");
  const records = loadHistory(storage);
  const record = records.find((item) => item.trackingNumber === trackingNumber);
  if (!record) throw new Error("Esta BR não foi encontrada no histórico. Atualize a página e tente novamente.");
  const cleanNote = note.trim();
  if (record.status === status && !cleanNote) {
    throw new Error("Altere a situação ou escreva uma observação antes de salvar.");
  }
  record.entries.push({
    timestamp: new Date().toISOString(),
    previousStatus: record.status,
    status,
    note: cleanNote,
  });
  record.status = status;
  storage.setItem(STORAGE_KEY, JSON.stringify(records));
  return records;
}
