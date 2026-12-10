import test from "node:test";
import assert from "node:assert/strict";
import { displayValue, filterRecords, formatCurrency, getField, summarize } from "../src/analysis.js";

const records = [
  {
    trackingNumber: "BR1", color: "red", updatedAt: "2026-12-01T00:00:00Z",
    headers: ["Operação", "Cidade", "Entegador", "Status", "Dias parados", "Valor", "Avaria", "SPX: Status", "SPX: Current Station", "Resultado da conciliação"],
    values: ["XPT", "Serrinha", "Ana", "OnHold", "10", "1.009,90", "Sim", "Hub_Received", "Station 1", "Encontrada no SPX"],
  },
  {
    trackingNumber: "BR2", color: "", updatedAt: "2026-12-02T00:00:00Z",
    headers: ["Operação", "Cidade", "Entegador", "Status", "Dias parados", "Valor", "Avaria", "SPX: Status", "SPX: Current Station", "Resultado da conciliação"],
    values: ["XPT", "null", "Bia", "Delivering", "4", "20.50", "Não", "OnHold", "Station 2", "Encontrada no SPX"],
  },
];

test("filters real shipment fields, missing values, numeric ranges and sorts", () => {
  assert.equal(getField(records[0], "courier"), "Ana");
  assert.equal(getField(records[0], "spxStatus"), "Hub_Received");
  assert.deepEqual(
    filterRecords(records, { city: "Serrinha", minDays: "7", maxDays: "", sort: "days" }).map((r) => r.trackingNumber),
    ["BR1"],
  );
  assert.deepEqual(
    filterRecords(records, { city: "__missing__", spxStatus: "OnHold", sort: "tracking" }).map((r) => r.trackingNumber),
    ["BR2"],
  );
  assert.deepEqual(filterRecords(records, { sort: "value" }).map((r) => r.trackingNumber), ["BR1", "BR2"]);
  assert.deepEqual(
    filterRecords(records, { sort: "days", selectedOnly: true, selected: new Set(["BR2"]) }).map((r) => r.trackingNumber),
    ["BR2"],
  );
  assert.equal(displayValue("null"), "Não informado");
});

test("calculates useful analysis metrics using Brazilian currency formats", () => {
  assert.equal(formatCurrency("1.009,90"), "R$ 1.009,90");
  assert.deepEqual(summarize(records), {
    count: 2,
    totalValue: "R$ 1.030,40",
    averageDays: "7",
    overSevenDays: 1,
    damaged: 1,
    matchedSPX: 2,
  });
});

test("missing days and values are not counted as zero", () => {
  const rec = (days, value) => ({ trackingNumber: "BR", color: "", updatedAt: "", headers: ["Dias parados", "Valor"], values: [days, value] });
  const result = summarize([rec("10", "50,00"), rec("null", "")]);
  assert.equal(result.averageDays, "10");
  assert.equal(result.overSevenDays, 1);
  assert.equal(filterRecords([rec("10", ""), rec("", "")], { minDays: "0" }).length, 1);
});
