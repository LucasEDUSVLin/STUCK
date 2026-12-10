import test from "node:test";
import assert from "node:assert/strict";
import { includeLegacy, loadMerchandise, saveColor, saveImport, tableData } from "../src/merchandise.js";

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
});
