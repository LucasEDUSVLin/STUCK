import test from "node:test";
import assert from "node:assert/strict";
import { includeLegacy, loadMerchandise, merchandiseFingerprint, saveColor, saveImport, summarizeImport, tableData } from "../src/merchandise.js";

function storage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test("keeps latest data by BR, earlier merchandise, and individual colors", () => {
  const store = storage();
  const headers = ["TN", "Status"];
  saveImport(store, { headers, rows: [["BR1", "OnHold"], ["BR2", "Lost"]] }, 0);
  saveColor(store, "BR1", "green");
  saveImport(store, { headers, rows: [["br1", "Delivered"], ["BR3", "OnHold"]] }, 0);
  const saved = loadMerchandise(store);
  assert.deepEqual(saved.map((record) => record.trackingNumber), ["BR1", "BR2", "BR3"]);
  assert.equal(saved[0].color, "green");
  assert.deepEqual(saved[0].values, ["br1", "Delivered"]);
  assert.deepEqual(saved[1].values, ["BR2", "Lost"]);
  saveColor(store, "BR1", "");
  assert.equal(loadMerchandise(store)[0].color, "");
  assert.throws(() => saveColor(store, "BR2", "invalid"), /Cor inválida/);
});

test("imports old tracking numbers without overwriting existing merchandise", () => {
  const store = storage();
  saveImport(store, { headers: ["TN", "Status"], rows: [["BR1", "Delivered"]] }, 0);
  const old = [{ trackingNumber: "BR1", entries: [{ timestamp: "2026-01-01T00:00:00.000Z" }] }, { trackingNumber: "BR2", entries: [{ timestamp: "2026-01-01T00:00:00.000Z" }] }];
  const records = includeLegacy(store, old);
  assert.deepEqual(tableData(records), { headers: ["TN", "Status"], rows: [["BR1", "Delivered"], ["BR2", ""]] });
});

test("never overwrites corrupt history and propagates save errors", () => {
  const broken = { getItem: () => "{", setItem: () => assert.fail("must not overwrite") };
  assert.throws(() => saveImport(broken, { headers: ["TN"], rows: [["BR1"]] }, 0), /inválidos/);
  const full = { getItem: () => null, setItem: () => { throw new Error("storage full"); } };
  assert.throws(() => saveImport(full, { headers: ["TN"], rows: [["BR1"]] }, 0), /storage full/);
  const malformedVersion = storage();
  malformedVersion.setItem("stuck-merchandise-v1", JSON.stringify([{
    trackingNumber: "BR1", color: "", headers: ["TN"], values: ["BR1"],
    updatedAt: "2026-01-01T00:00:00.000Z", versions: [{ headers: ["TN"], values: [] }],
  }]));
  assert.throws(() => loadMerchandise(malformedVersion), /inválidos/);
});

test("preserves previous SPX fields when a BR is missing and retains every changed version", () => {
  const store = storage();
  const headers = ["Resultado da conciliação", "TN", "SPX: Status", "SPX: Current Station"];
  saveImport(store, { headers, rows: [["Encontrada no SPX", "BR1", "OnHold", "A"]] }, 1);
  saveImport(store, { headers, rows: [["Não encontrada no SPX", "BR1", "", ""]] }, 1);
  let record = loadMerchandise(store)[0];
  assert.deepEqual(record.values, ["Não encontrada no SPX", "BR1", "OnHold", "A"]);
  assert.deepEqual(record.versions[0].values, ["Encontrada no SPX", "BR1", "OnHold", "A"]);
  saveImport(store, { headers, rows: [["Encontrada no SPX", "BR1", "Delivered", "B"]] }, 1);
  record = loadMerchandise(store)[0];
  assert.equal(record.versions.length, 2);
  assert.equal(record.versions[1].values[0], "Não encontrada no SPX");
  assert.equal(record.values[2], "Delivered");
  assert.equal(record.spxUpdatedAt, record.updatedAt);
});

test("keeps historical colors and compares records without relying on JSON object order", () => {
  const store = storage();
  saveImport(store, { headers: ["TN"], rows: [["BR1"]] }, 0);
  saveColor(store, "BR1", "red");
  saveColor(store, "BR1", "red");
  const [record] = loadMerchandise(store);
  assert.equal(record.versions.length, 1);
  assert.equal(record.versions[0].color, "");
  assert.equal(record.color, "red");
  assert.ok(record.versions[0].changedAt);
  assert.equal(merchandiseFingerprint([{ a: 1, b: { c: 2, d: 3 } }]), merchandiseFingerprint([{ b: { d: 3, c: 2 }, a: 1 }]));
});

test("retains tracked SPX fields when a BR is missing and drops untracked columns", () => {
  const store = storage();
  const original = ["Resultado da conciliação", "TN", "SPX: Status", "SPX: Current Station", "SPX: Customer Phone"];
  saveImport(store, { headers: original, rows: [["Encontrada no SPX", "BR1", "OnHold", "Hub A", "555-0101"]] }, 1);
  const first = loadMerchandise(store)[0];
  const newer = ["Resultado da conciliação", "TN", "SPX: Status", "SPX: Current Station", "SPX: Customer Phone"];
  saveImport(store, { headers: newer, rows: [["Não encontrada no SPX", "BR1", "", "", ""]] }, 1);
  const record = loadMerchandise(store)[0];
  assert.deepEqual(record.headers, ["Resultado da conciliação", "TN", "SPX: Status", "SPX: Current Station"]);
  assert.deepEqual(record.values, ["Não encontrada no SPX", "BR1", "OnHold", "Hub A"]);
  assert.equal(JSON.stringify(record).includes("555-0101"), false);
  assert.equal(record.spxUpdatedAt, first.spxUpdatedAt);
});

test("does not copy legacy untracked SPX data into new history versions", () => {
  const store = storage();
  saveImport(store, {
    headers: ["Resultado da conciliação", "TN", "SPX: Status"],
    rows: [["Encontrada no SPX", "BR1", "OnHold"]],
  }, 1);
  const [legacy] = loadMerchandise(store);
  legacy.headers.push("SPX: Customer Phone");
  legacy.values.push("555-0101");
  store.setItem("stuck-merchandise-v1", JSON.stringify([legacy]));

  saveImport(store, {
    headers: ["Resultado da conciliação", "TN", "SPX: Status", "SPX: Customer Phone"],
    rows: [["Encontrada no SPX", "BR1", "Delivered", "555-0101"]],
  }, 1);
  const [saved] = loadMerchandise(store);
  assert.deepEqual(saved.headers, ["Resultado da conciliação", "TN", "SPX: Status"]);
  assert.equal(JSON.stringify(saved).includes("555-0101"), false);
  assert.deepEqual(saved.versions[0].headers, ["Resultado da conciliação", "TN", "SPX: Status"]);
});

test("preserves SPX values when column capitalization changes between exports", () => {
  const store = storage();
  saveImport(store, { headers: ["Resultado da conciliação", "TN", "SPX: Status"], rows: [["Encontrada no SPX", "BR1", "OnHold"]] }, 1);
  saveImport(store, { headers: ["Resultado da conciliação", "TN", "SPX: status"], rows: [["Não encontrada no SPX", "BR1", ""]] }, 1);
  assert.deepEqual(loadMerchandise(store)[0].values, ["Não encontrada no SPX", "BR1", "OnHold"]);
});

test("summarizes imports and marks only BRs introduced in the latest import", () => {
  const store = storage();
  const first = { headers: ["TN"], rows: [["BR1"], ["BR2"]] };
  saveImport(store, first, 0);
  const next = { headers: ["TN"], rows: [["br1"], ["BR3"]] };
  assert.deepEqual(summarizeImport(loadMerchandise(store), next, 0), { added: 1, existing: 1, absent: 1 });
  const saved = saveImport(store, next, 0);
  assert.deepEqual(saved.map(({ trackingNumber, isNew }) => [trackingNumber, isNew]), [
    ["BR1", false], ["BR2", false], ["BR3", true],
  ]);
});
