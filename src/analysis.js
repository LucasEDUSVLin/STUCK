function key(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]/g, "");
}

const FIELD_HEADERS = {
  operation: ["operacao"],
  city: ["cidade"],
  courier: ["entregador", "entegador"],
  analystStatus: ["status"],
  spxStatus: ["spxstatus"],
  stoppedDays: ["diasparados"],
  value: ["valor"],
  damage: ["avaria", "spxdamagedtag"],
  currentStation: ["spxcurrentstation"],
  holdReason: ["spxonholdreason"],
  currentStationReceived: ["spxcurrentstationreceivedtime"],
  holdCount: ["spxtotalofholdtimes"],
  attempts: ["spxdeliveryattempts"],
  reconciliation: ["resultadodaconciliacao"],
  orderSN: ["spxshopeeordersn"],
  receivedTime: ["spxreceivedtime"],
  slaTarget: ["spxslatargetdate"],
  timeToSla: ["spxtimetosla"],
  returnDestination: ["spxreturndestination"],
  pickupStation: ["spxpickupstation"],
};

function columnIndex(record, field) {
  const candidates = FIELD_HEADERS[field] || [];
  return record.headers.findIndex((header) => candidates.includes(key(header)));
}

export function getField(record, field) {
  const index = columnIndex(record, field);
  return index < 0 ? "" : record.values[index] ?? "";
}

export function displayValue(value) {
  return !value.trim() || value.trim().toLocaleLowerCase("pt-BR") === "null"
    ? "Não informado"
    : value.trim();
}

export function uniqueValues(records, field) {
  return [...new Set(records.map((record) => getField(record, field)).filter((value) =>
    value.trim() && value.trim().toLocaleLowerCase("pt-BR") !== "null"
  ))]
    .sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" }));
}

function numericValue(value) {
  const cleaned = value.trim().replace(/[^\d,.-]/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const result = Number(normalized);
  return Number.isFinite(result) ? result : null;
}

export function formatCurrency(value) {
  return (numericValue(value) ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function filterRecords(records, filters) {
  const filtered = records.filter((record) => {
    const searchable = [record.trackingNumber, ...record.values].join(" ").toLocaleLowerCase("pt-BR");
    if (filters.query && !searchable.includes(filters.query.trim().toLocaleLowerCase("pt-BR"))) return false;
    for (const field of ["operation", "city", "courier", "analystStatus", "spxStatus", "damage"]) {
      if (filters[field] === "__missing__") {
        if (displayValue(getField(record, field)) !== "Não informado") return false;
      } else if (filters[field] && getField(record, field) !== filters[field]) return false;
    }
    if (filters.color && record.color !== filters.color) return false;
    if (filters.selectedOnly && !filters.selected?.has(record.trackingNumber)) return false;
    const days = numericValue(getField(record, "stoppedDays"));
    if (filters.minDays != null && filters.minDays !== "" && (days === null || days < Number(filters.minDays))) return false;
    if (filters.maxDays != null && filters.maxDays !== "" && (days === null || days > Number(filters.maxDays))) return false;
    return true;
  });

  const sorters = {
    days: (a, b) => (numericValue(getField(b, "stoppedDays")) ?? -Infinity) - (numericValue(getField(a, "stoppedDays")) ?? -Infinity) || 0,
    value: (a, b) => (numericValue(getField(b, "value")) ?? -Infinity) - (numericValue(getField(a, "value")) ?? -Infinity) || 0,
    updated: (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    tracking: (a, b) => a.trackingNumber.localeCompare(b.trackingNumber, "pt-BR"),
  };
  return filtered.sort(sorters[filters.sort] || sorters.days);
}

export function summarize(records) {
  const totalValue = records.reduce((sum, record) => sum + (numericValue(getField(record, "value")) ?? 0), 0);
  const days = records.map((record) => numericValue(getField(record, "stoppedDays"))).filter((value) => value !== null);
  const damaged = records.filter((record) => {
    const value = getField(record, "damage").trim().toLocaleLowerCase("pt-BR");
    return !["", "não", "nao", "n", "no", "false", "0", "null"].includes(value);
  }).length;
  return {
    count: records.length,
    totalValue: totalValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
    averageDays: days.length
      ? (days.reduce((sum, value) => sum + value, 0) / days.length).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : "Não informado",
    overSevenDays: days.filter((value) => value >= 7).length,
    damaged,
    matchedSPX: records.filter((record) => getField(record, "reconciliation") === "Encontrada no SPX").length,
  };
}
