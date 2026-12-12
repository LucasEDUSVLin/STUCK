import { getField } from "./analysis.js?v=5";

export const DEBT_KEY = "stuck-debts-v1";
export const DEBT_TYPES = { base: "Débito Base", courier: "Débito Entregador" };

export function amountInCents(value) {
  const cleaned = value.trim().replace(/^R\$\s*/i, "");
  const pattern = cleaned.includes(",")
    ? /^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/
    : /^\d+(?:\.\d{1,2})?$/;
  if (!pattern.test(cleaned)) return null;
  const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
  const [whole, fraction = ""] = normalized.split(".");
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return cents > 0n && cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function periodFor(date) {
  if (!validDate(date)) throw new Error("Data do débito inválida.");
  return `${date.slice(0, 7)}-${Number(date.slice(8, 10)) <= 15 ? "1" : "2"}`;
}

export function periodLabel(period) {
  const [year, month, half] = period.split("-");
  return `${half === "1" ? "1ª" : "2ª"} quinzena de ${month}/${year}`;
}

export function formatCents(cents) {
  const amount = BigInt(cents);
  return `R$\u00a0${(amount / 100n).toLocaleString("pt-BR")},${String(amount % 100n).padStart(2, "0")}`;
}

export function dailyDebts(debts, period) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-([12])$/.exec(period);
  if (!match) throw new Error("Quinzena inválida.");
  const [, yearText, monthText, half] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lastDay = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  const first = half === "1" ? 1 : 16;
  const last = half === "1" ? 15 : lastDay;
  const days = Array.from({ length: last - first + 1 }, (_, index) => ({
    date: `${yearText}-${monthText}-${String(first + index).padStart(2, "0")}`,
    base: 0n,
    courier: 0n,
    total: 0n,
  }));
  for (const debt of debts) {
    if (periodFor(debt.date) !== period) continue;
    const entry = days[Number(debt.date.slice(8, 10)) - first];
    entry[debt.type] += BigInt(debt.cents);
    entry.total += BigInt(debt.cents);
  }
  const maximum = days.reduce((max, day) => day.total > max ? day.total : max, 0n);
  return { days, maximum, peaks: maximum > 0n ? days.filter((day) => day.total === maximum) : [] };
}

export function debtPeriods(debts, selectedPeriod) {
  const totals = new Map();
  for (const debt of debts) {
    const period = periodFor(debt.date);
    if (!totals.has(period)) totals.set(period, { base: 0n, courier: 0n, count: 0 });
    const total = totals.get(period);
    total[debt.type] += BigInt(debt.cents);
    total.count += 1;
  }
  let [year, month, half] = selectedPeriod.split("-").map(Number);
  const periods = [];
  for (let i = 0; i < 6; i += 1) {
    const period = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${half}`;
    periods.push({ period, ...(totals.get(period) ?? { base: 0n, courier: 0n, count: 0 }) });
    if (half === 2) half = 1;
    else {
      half = 2;
      month -= 1;
      if (month === 0) { year -= 1; month = 12; }
    }
  }
  return periods;
}

export function debtPercentage(value, total) {
  return total > 0n ? Number((value * 1000n + total / 2n) / total) / 10 : 0;
}

export function loadDebts(storage) {
  const raw = storage.getItem(DEBT_KEY);
  if (raw === null) return [];
  let debts;
  try { debts = JSON.parse(raw); } catch { throw new Error("Os débitos salvos estão inválidos. Os dados não foram alterados."); }
  if (!Array.isArray(debts) || debts.some((debt) =>
    !debt || typeof debt.trackingNumber !== "string" || !debt.trackingNumber.trim() ||
    !Object.hasOwn(DEBT_TYPES, debt.type) || !Number.isSafeInteger(debt.cents) || debt.cents <= 0 ||
    !validDate(debt.date) || typeof debt.city !== "string" || typeof debt.courier !== "string"
  ) || new Set(debts.map((debt) => debt.trackingNumber)).size !== debts.length) {
    throw new Error("Os débitos salvos estão inválidos. Os dados não foram alterados.");
  }
  return debts;
}

export function registerDebts(storage, records, type, date) {
  if (!Object.hasOwn(DEBT_TYPES, type) || !validDate(date)) throw new Error("Tipo ou data do débito inválido.");
  const debts = loadDebts(storage);
  const known = new Set(debts.map((debt) => debt.trackingNumber));
  const invalid = [];
  const existing = [];
  for (const record of records) {
    const trackingNumber = record.trackingNumber;
    if (known.has(trackingNumber)) { existing.push(trackingNumber); continue; }
    const cents = amountInCents(getField(record, "value"));
    if (cents === null) { invalid.push(trackingNumber); continue; }
    debts.push({ trackingNumber, type, cents, date, city: getField(record, "city"), courier: getField(record, "courier") });
    known.add(trackingNumber);
  }
  storage.setItem(DEBT_KEY, JSON.stringify(debts));
  return { debts, invalid, existing, added: records.length - invalid.length - existing.length };
}
