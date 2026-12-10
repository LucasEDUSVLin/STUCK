import test from "node:test";
import assert from "node:assert/strict";
import { addTrackingNumbers, loadHistory, updateTreatment } from "../src/history.js";

function createStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test("keeps status and chronological notes when files are replaced", () => {
  const storage = createStorage();
  addTrackingNumbers(storage, [" br1 ", "BR2"]);
  updateTreatment(storage, "BR1", "Em tratamento", "Contato iniciado");
  updateTreatment(storage, "BR1", "Aguardando resposta", "Aguardando retorno");
  updateTreatment(storage, "BR1", "Resolvida", "Retorno recebido");
  addTrackingNumbers(storage, ["br1", "BR3"]);

  const records = loadHistory(storage);
  assert.deepEqual(records.map((record) => record.trackingNumber), ["BR1", "BR2", "BR3"]);
  assert.equal(records[0].status, "Resolvida");
  assert.deepEqual(records[0].entries.map((entry) => entry.status), [
    "Pendente", "Em tratamento", "Aguardando resposta", "Resolvida",
  ]);
  assert.deepEqual(records[0].entries.map((entry) => entry.note), [
    "", "Contato iniciado", "Aguardando retorno", "Retorno recebido",
  ]);
  assert.equal(records[1].status, "Pendente");
});

test("allows a note without a status change, but rejects an empty update", () => {
  const storage = createStorage();
  addTrackingNumbers(storage, ["BR1"]);
  updateTreatment(storage, "BR1", "Pendente", "Outra tentativa");
  assert.equal(loadHistory(storage)[0].entries[1].note, "Outra tentativa");
  assert.throws(() => updateTreatment(storage, "BR1", "Pendente", "  "), /Altere a situação/);
  assert.throws(() => updateTreatment(storage, "BR1", "Inválida", "nota"), /inválida/);
  assert.equal(loadHistory(storage)[0].entries.length, 2);
});

test("does not overwrite damaged history or pretend storage failures succeeded", () => {
  const broken = { getItem: () => "{", setItem: () => assert.fail("must not overwrite") };
  assert.throws(() => addTrackingNumbers(broken, ["BR1"]), /histórico salvo está inválido/);
  const full = { getItem: () => null, setItem: () => { throw new Error("storage full"); } };
  assert.throws(() => addTrackingNumbers(full, ["BR1"]), /storage full/);
});
