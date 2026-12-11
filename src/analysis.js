function key(value) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]/g, "");
}

const FIELD_HEADERS = {
  city: ["cidade"],
  courier: ["entregador", "entegador"],
  spxStatus: ["spxstatus"],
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

const BASE_HEADERS = ["tn", "cidade", "entregador", "entegador", "valor", "avaria"];

export function isBaseHeader(header) {
  return BASE_HEADERS.includes(key(header));
}

export function isVisibleHeader(header) {
  return header === "Resultado da conciliação" || header.startsWith("SPX: ") || isBaseHeader(header);
}

export function trimBase(base) {
  const headers = base.headers.filter(isBaseHeader);
  return {
    headers,
    rows: base.rows.map((row) => Object.fromEntries(headers.map((header) => [header, row[header]]))),
  };
}

export function visibleEntries(record) {
  return record.headers.map((header, index) => [header, record.values[index]]).filter(([header]) => isVisibleHeader(header));
}

const DAY_MS = 86400000;

function parseSpxDate(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4})(?: (\d{2}):(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const [, day, month, year, hour = "0", minute = "0"] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  return date.getFullYear() === Number(year) && date.getMonth() === Number(month) - 1 &&
    date.getDate() === Number(day) && date.getHours() === Number(hour) &&
    date.getMinutes() === Number(minute) ? date : null;
}

export function stationDays(record, now = new Date()) {
  const date = parseSpxDate(getField(record, "currentStationReceived"));
  return date && date <= now ? Math.floor((now - date) / DAY_MS) : null;
}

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
  const cleaned = value.trim().replace(/^R\$\s*/i, "");
  const pattern = cleaned.includes(",")
    ? /^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d+$/
    : /^-?\d+(?:\.\d+)?$/;
  if (!pattern.test(cleaned)) return null;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const result = Number(normalized);
  return Number.isFinite(result) ? result : null;
}

export function formatCurrency(value) {
  const number = numericValue(value);
  return number === null ? displayValue(value) : number.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function filterRecords(records, filters) {
  const filtered = records.filter((record) => {
    const searchable = [record.trackingNumber, ...visibleEntries(record).map(([, value]) => value)].join(" ").toLocaleLowerCase("pt-BR");
    if (filters.query && !searchable.includes(filters.query.trim().toLocaleLowerCase("pt-BR"))) return false;
    for (const field of ["city", "courier", "spxStatus", "currentStation", "damage"]) {
      if (filters[field] === "__missing__") {
        if (displayValue(getField(record, field)) !== "Não informado") return false;
      } else if (filters[field] && getField(record, field) !== filters[field]) return false;
    }
    if (filters.color && record.color !== filters.color) return false;
    if (filters.selectedOnly && !filters.selected?.has(record.trackingNumber)) return false;
    const days = stationDays(record, filters.now);
    if (filters.minDays != null && filters.minDays !== "" && (days === null || days < Number(filters.minDays))) return false;
    if (filters.maxDays != null && filters.maxDays !== "" && (days === null || days > Number(filters.maxDays))) return false;
    return true;
  });

  const sorters = {
    days: (a, b) => (stationDays(b, filters.now) ?? -Infinity) - (stationDays(a, filters.now) ?? -Infinity) || 0,
    value: (a, b) => (numericValue(getField(b, "value")) ?? -Infinity) - (numericValue(getField(a, "value")) ?? -Infinity) || 0,
    updated: (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    tracking: (a, b) => a.trackingNumber.localeCompare(b.trackingNumber, "pt-BR"),
  };
  return filtered.sort(sorters[filters.sort] || sorters.days);
}

export function summarize(records, now = new Date()) {
  const values = records.map((record) => numericValue(getField(record, "value"))).filter((value) => value !== null);
  const totalValue = values.reduce((sum, value) => sum + value, 0);
  const days = records.map((record) => stationDays(record, now)).filter((value) => value !== null);
  const damaged = records.filter((record) => {
    const value = getField(record, "damage").trim().toLocaleLowerCase("pt-BR");
    return !["", "não", "nao", "n", "no", "false", "0", "null"].includes(value);
  }).length;
  return {
    count: records.length,
    totalValue: records.length && !values.length ? "Não informado" :
      `${totalValue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}${values.length < records.length ? " (parcial)" : ""}`,
    averageDays: days.length
      ? (days.reduce((sum, value) => sum + value, 0) / days.length).toLocaleString("pt-BR", { maximumFractionDigits: 1 })
      : "Não informado",
    overSevenDays: days.filter((value) => value >= 7).length,
    damaged,
    matchedSPX: records.filter((record) => getField(record, "reconciliation") === "Encontrada no SPX").length,
  };
}
