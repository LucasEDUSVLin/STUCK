import test from "node:test";
import assert from "node:assert/strict";
import { displayValue, filterRecords, formatCurrency, getField, stationDays, summarize, trimBase, visibleEntries } from "../src/analysis.js";

const now = new Date(2026, 11, 10, 12, 0);
const headers = ["Resultado da conciliação", "TN", "Cidade", "Entegador", "Valor", "Avaria", "Status", "SPX: Status", "SPX: Current Station", "SPX: Current Station Received Time"];
const records = [
  {
    trackingNumber: "BR1", color: "red", updatedAt: "2026-12-01T00:00:00Z", headers,
    values: ["Encontrada no SPX", "BR1", "Serrinha", "Ana", "1.009,90", "Sim", "Antigo", "Hub_Received", "Station 1", "01-12-2026 10:00"],
  },
  {
    trackingNumber: "BR2", color: "", updatedAt: "2026-12-02T00:00:00Z", headers,
    values: ["Encontrada no SPX", "BR2", "null", "Bia", "20.50", "Não", "Antigo", "OnHold", "Station 2", "08-12-2026 10:00"],
  },
];

test("keeps only BR, Cidade, Entregador, Valor and Avaria from the Base", () => {
  const base = { headers: ["Operação", "Cidade", "Entegador", "TN", "Status", "Dias parados", "Valor", "Palavra Chave", "Avaria"], rows: [{ "Operação": "X", Cidade: "A", Entegador: "B", TN: "BR1", Status: "S", "Dias parados": "9", Valor: "1", "Palavra Chave": "k", Avaria: "Não" }] };
  assert.deepEqual(trimBase(base), { headers: ["Cidade", "Entegador", "TN", "Valor", "Avaria"], rows: [{ Cidade: "A", Entegador: "B", TN: "BR1", Valor: "1", Avaria: "Não" }] });
  assert.deepEqual(visibleEntries(records[0]).map(([header]) => header), headers.filter((header) => header !== "Status"));
});

test("does not display untracked SPX columns from older imports", () => {
  const record = {
    headers: ["TN", "SPX: Status", "SPX: Customer Phone"],
    values: ["BR1", "OnHold", "555-0101"],
  };
  assert.deepEqual(visibleEntries(record), [["TN", "BR1"], ["SPX: Status", "OnHold"]]);
});

test("filters real shipment fields, missing values, numeric ranges and sorts", () => {
  assert.equal(getField(records[0], "courier"), "Ana");
  assert.equal(getField(records[0], "spxStatus"), "Hub_Received");
  assert.deepEqual(
    filterRecords(records, { city: "Serrinha", minDays: "7", maxDays: "", sort: "days", now }).map((r) => r.trackingNumber),
    ["BR1"],
  );
  assert.deepEqual(
    filterRecords(records, { city: "__missing__", spxStatus: "OnHold", currentStation: "Station 2", sort: "tracking", now }).map((r) => r.trackingNumber),
    ["BR2"],
  );
  assert.deepEqual(filterRecords(records, { sort: "value", now }).map((r) => r.trackingNumber), ["BR1", "BR2"]);
  assert.deepEqual(
    filterRecords(records, { sort: "days", selectedOnly: true, selected: new Set(["BR2"]), now }).map((r) => r.trackingNumber),
    ["BR2"],
  );
  assert.deepEqual(filterRecords(records, { query: "antigo", now }), []);
  assert.equal(displayValue("null"), "Não informado");
});

test("calculates days in the current station from the SPX and ignores missing dates", () => {
  assert.equal(stationDays(records[0], now), 9);
  assert.equal(stationDays(records[1], now), 2);
  const pending = { ...records[0], values: records[0].values.map((value, i) => (i === 9 ? "Pending" : value)) };
  assert.equal(stationDays(pending, now), null);
  assert.equal(filterRecords([pending], { minDays: "0", now }).length, 0);
  assert.equal(summarize([pending], now).averageDays, "Não informado");
});

test("calculates useful analysis metrics using Brazilian currency formats", () => {
  assert.equal(formatCurrency("1.009,90"), "R$\u00a01.009,90");
  assert.deepEqual(summarize(records, now), {
    count: 2,
    totalValue: "R$\u00a01.030,40",
    averageDays: "5,5",
    overSevenDays: 1,
    damaged: 1,
    matchedSPX: 2,
  });
});

test("does not turn invalid, missing or partial monetary values into a complete total", () => {
  const withValue = (value) => ({ ...records[0], values: records[0].values.map((item, index) => index === 4 ? value : item) });
  assert.equal(formatCurrency("valor 12"), "valor 12");
  assert.equal(formatCurrency("null"), "Não informado");
  assert.equal(formatCurrency("R$ 1.009,90"), "R$\u00a01.009,90");
  assert.equal(summarize([withValue("inválido")], now).totalValue, "Não informado");
  assert.equal(summarize([withValue("10,50"), withValue("")], now).totalValue, "R$\u00a010,50 (parcial)");
  assert.equal(summarize([withValue("0")], now).totalValue, "R$\u00a00,00");
});

test("does not calculate days from invalid or future SPX timestamps", () => {
  const withDate = (date) => ({ ...records[0], values: records[0].values.map((item, index) => index === 9 ? date : item) });
  for (const date of ["31-02-2026 10:00", "01-12-2026 25:00", "01-12-2026 10:60", "11-12-2026 10:00"]) {
    assert.equal(stationDays(withDate(date), now), null, date);
  }
  assert.equal(stationDays(withDate("10-12-2026 11:00"), now), 0);
});

test("keeps fields and sorting correct across different column orders and missing values", () => {
  const first = {
    trackingNumber: "BR1", color: "", updatedAt: "2026-01-01T00:00:00Z",
    headers: ["Cidade", "Valor", "SPX: Current Station Received Time", "Entregador", "Entegador"],
    values: ["Cidade A", "30,00", "01-12-2026 10:00", "Primeiro", "Segundo"],
  };
  const second = {
    trackingNumber: "BR2", color: "", updatedAt: "2026-01-02T00:00:00Z",
    headers: ["Valor", "Cidade", "SPX: Current Station Received Time"],
    values: ["100,00", "Cidade B", "08-12-2026 10:00"],
  };
  const missing = { ...second, trackingNumber: "BR3", values: ["", "Cidade B", "inválida"] };
  assert.equal(getField(first, "courier"), "Primeiro");
  assert.equal(getField(second, "city"), "Cidade B");
  assert.deepEqual(filterRecords([missing, second, first], { sort: "days", now }).map((r) => r.trackingNumber), ["BR1", "BR2", "BR3"]);
  assert.deepEqual(filterRecords([missing, second, first], { sort: "value", now }).map((r) => r.trackingNumber), ["BR2", "BR1", "BR3"]);
  assert.deepEqual(filterRecords([missing, second, first], { city: "Cidade B", query: "br2", now }).map((r) => r.trackingNumber), ["BR2"]);
});
