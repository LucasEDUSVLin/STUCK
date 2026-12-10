import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { initializeStorage, updateStorage } from "../src/storage.js";
import { saveColor, saveImport } from "../src/merchandise.js";

function localStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}

test("migrates existing merchandise and treatment BRs once without deleting the original", async () => {
  const idb = new IDBFactory();
  const old = localStorage();
  saveImport(old, { headers: ["TN"], rows: [["BR1"]] }, 0);
  saveColor(old, "BR1", "green");
  const original = old.getItem("stuck-merchandise-v1");
  old.setItem("stuck-treatment-history-v1", JSON.stringify([{
    trackingNumber: "BR2", status: "Pendente",
    entries: [{ timestamp: "2026-01-01T00:00:00Z", previousStatus: null, status: "Pendente", note: "" }],
  }]));
  const first = await initializeStorage(idb, old);
  assert.deepEqual(first.records.map((r) => r.trackingNumber), ["BR1", "BR2"]);
  assert.equal(first.records[0].color, "green");
  assert.equal(old.getItem("stuck-merchandise-v1"), original);
  await updateStorage(first.db, (store) => saveColor(store, "BR1", "red"));
  const second = await initializeStorage(idb, old);
  assert.equal(second.records[0].color, "red");
  first.db.close();
  second.db.close();
});

test("migration failure retains the original, allows retry, and failed updates preserve stored records", async () => {
  const idb = new IDBFactory();
  const old = localStorage({ "stuck-merchandise-v1": "not-json" });
  await assert.rejects(initializeStorage(idb, old), /inválidos/);
  assert.equal(old.getItem("stuck-merchandise-v1"), "not-json");
  old.setItem("stuck-merchandise-v1", "[]");
  const { db } = await initializeStorage(idb, old);
  await updateStorage(db, (store) => saveImport(store, { headers: ["TN"], rows: [["BR1"]] }, 0));
  await assert.rejects(updateStorage(db, () => { throw new Error("failed"); }), /failed/);
  const again = await initializeStorage(idb, old);
  assert.equal(again.records[0].trackingNumber, "BR1");
  db.close();
  again.db.close();
});

test("stores history larger than the localStorage quota", async () => {
  const idb = new IDBFactory();
  const { db } = await initializeStorage(idb, localStorage());
  const rows = Array.from({ length: 3000 }, (_, i) => [`BR${i}`, "x".repeat(2000)]);
  await updateStorage(db, (store) => saveImport(store, { headers: ["TN", "Nota"], rows }, 0));
  const again = await initializeStorage(idb, localStorage());
  assert.equal(again.records.length, 3000);
  assert.equal(again.records[2999].values[1].length, 2000);
  db.close();
  again.db.close();
});
