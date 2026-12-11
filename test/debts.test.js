import test from "node:test";
import assert from "node:assert/strict";
import { amountInCents, correctDebt, DEBT_KEY, debtPercentage, debtPeriods, formatCents, loadDebts, periodFor, registerDebts, removeDebt } from "../src/debts.js";
import { readCloud, updateCloud } from "../src/cloud.js";
import { fakeCloud } from "./support/fake-cloud.js";
import { IDBFactory } from "fake-indexeddb";
import { initializeStorage, updateStorage } from "../src/storage.js";

function storage() {
  const entries = new Map();
  return { getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) };
}
function merchandise(trackingNumber, value) {
  return { trackingNumber, headers: ["TN", "Valor", "Cidade", "Entegador"], values: [trackingNumber, value, "Cidade", "Ana"] };
}

test("registers valid selected BRs once, preserving the original value and date through corrections", () => {
  const store = storage();
  const first = registerDebts(store, [merchandise("BR1", "1.009,90"), merchandise("BR2", ""), merchandise("BR3", "0")], "base", "2026-02-15");
  assert.equal(first.added, 1);
  assert.deepEqual(first.invalid, ["BR2", "BR3"]);
  assert.equal(first.debts[0].cents, 100990);
  const repeat = registerDebts(store, [merchandise("BR1", "20,00")], "courier", "2026-02-16");
  assert.deepEqual(repeat.existing, ["BR1"]);
  assert.equal(repeat.debts[0].cents, 100990);
  const corrected = correctDebt(store, "BR1", "courier", "12,34");
  assert.equal(corrected[0].date, "2026-02-15");
  assert.equal(corrected[0].cents, 1234);
  assert.throws(() => correctDebt(store, "BR1", "base", "0"), /maior que zero/);
  assert.equal(loadDebts(store)[0].cents, 1234);
  assert.deepEqual(removeDebt(store, "BR1"), []);
  assert.throws(() => removeDebt(store, "BR1"), /não encontrado/);
});

test("uses calendar half-months and rejects invalid amounts and dates", () => {
  assert.equal(periodFor("2026-02-15"), "2026-02-1");
  assert.equal(periodFor("2026-02-16"), "2026-02-2");
  assert.equal(periodFor("2026-02-28"), "2026-02-2");
  assert.throws(() => periodFor("2026-02-29"), /inválida/);
  assert.equal(amountInCents("R$ 10,05"), 1005);
  assert.equal(amountInCents("90.071.992.547.409,91"), Number.MAX_SAFE_INTEGER);
  for (const value of ["", "inválido", "-1", "0", "10,123", "10,000", "90.071.992.547.409,92"]) assert.equal(amountInCents(value), null);
  assert.equal(formatCents(1005n), "R$\u00a010,05");
  assert.equal(formatCents(900719925474099300n), "R$\u00a09.007.199.254.740.993,00");
  assert.throws(() => loadDebts({ getItem: () => "[{}]" }), /inválidos/);
});

test("compares six consecutive half-months with exact totals and rounded percentages", () => {
  const entries = [
    { date: "2026-01-03", type: "base", cents: 1001 },
    { date: "2026-01-14", type: "courier", cents: 500 },
    { date: "2025-12-20", type: "base", cents: 250 },
    { date: "2025-10-10", type: "base", cents: 200 },
    { date: "2026-01-16", type: "base", cents: 900 },
  ];
  assert.deepEqual(debtPeriods(entries, "2026-01-1"), [
    { period: "2026-01-1", base: 1001n, courier: 500n, count: 2 },
    { period: "2025-12-2", base: 250n, courier: 0n, count: 1 },
    { period: "2025-12-1", base: 0n, courier: 0n, count: 0 },
    { period: "2025-11-2", base: 0n, courier: 0n, count: 0 },
    { period: "2025-11-1", base: 0n, courier: 0n, count: 0 },
    { period: "2025-10-2", base: 0n, courier: 0n, count: 0 },
  ]);
  assert.equal(debtPercentage(1001n, 1501n), 66.7);
  assert.equal(debtPercentage(0n, 0n), 0);
  assert.equal(debtPercentage(900719925474099300n, 900719925474099300n), 100);
});

test("keeps local debts separate and preserves data on failed operations", async () => {
  const initialized = await initializeStorage(new IDBFactory(), storage());
  const { db } = initialized;
  await updateStorage(db, (s) => registerDebts(s, [merchandise("BR1", "10")], "base", "2026-12-01"), DEBT_KEY);
  assert.equal((await updateStorage(db, loadDebts, DEBT_KEY))[0].trackingNumber, "BR1");
  await assert.rejects(updateStorage(db, (s) => correctDebt(s, "BR1", "base", "0"), DEBT_KEY), /maior que zero/);
  assert.equal((await updateStorage(db, loadDebts, DEBT_KEY))[0].cents, 1000);
  db.close();
});

test("keeps cloud debts private per user and merges concurrent registrations", async () => {
  const client = fakeCloud();
  await Promise.all([
    updateCloud(client, "user-a", (s) => registerDebts(s, [merchandise("BR1", "10")], "base", "2026-12-15"), "debt"),
    updateCloud(client, "user-a", (s) => registerDebts(s, [merchandise("BR2", "20")], "courier", "2026-12-16"), "debt"),
  ]);
  assert.deepEqual((await readCloud(client, "user-a", "debt")).map((d) => d.trackingNumber), ["BR1", "BR2"]);
  assert.deepEqual(await readCloud(client, "user-b", "debt"), []);
  assert.deepEqual(await readCloud(client, "user-a"), []);
});
