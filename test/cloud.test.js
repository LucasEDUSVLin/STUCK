import test from "node:test";
import assert from "node:assert/strict";
import { readCloud, updateCloud } from "../src/cloud.js";
import { saveColor, saveImport } from "../src/merchandise.js";
import { fakeCloud } from "./support/fake-cloud.js";

test("concurrent devices preserve independent imports and color changes", async () => {
  const client = fakeCloud();
  const importBR = (number) => (storage) => saveImport(storage, { headers: ["TN"], rows: [[number]] }, 0);
  await Promise.all([
    updateCloud(client, "user-a", importBR("BR1")),
    updateCloud(client, "user-a", importBR("BR2")),
  ]);
  await Promise.all([
    updateCloud(client, "user-a", (storage) => saveColor(storage, "BR1", "red")),
    updateCloud(client, "user-a", (storage) => saveColor(storage, "BR2", "blue")),
  ]);
  const records = await readCloud(client, "user-a");
  assert.deepEqual(records.map(({ trackingNumber, color }) => [trackingNumber, color]), [["BR1", "red"], ["BR2", "blue"]]);
  assert.deepEqual(await readCloud(client, "user-b"), []);
});

test("invalid cloud records are not accepted", async () => {
  const client = fakeCloud();
  client.rows.set("broken", { revision: 1, records: [{ trackingNumber: "BR1" }] });
  await assert.rejects(readCloud(client, "broken"), /inválidos/);
});
