import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, previewTrackingNumbers, reconcile, serializeCSV } from "../src/core.js";

test("extracts validated TNs from the preview in order, preserving their contents", () => {
  const preview = parseCSV(' tn ;Status\n" br1 ";A\nBR2;B\n', "prévia");
  assert.deepEqual(previewTrackingNumbers(preview), ["br1", "BR2"]);
  assert.throws(() => previewTrackingNumbers(parseCSV("Outro\nBR1", "prévia")), /coluna obrigatória "TN"/);
  assert.throws(() => previewTrackingNumbers(parseCSV("TN,Status\n ,A", "prévia")), /está vazia/);
  assert.throws(() => previewTrackingNumbers(parseCSV("TN\nBR1\nbr1", "prévia")), /mais de uma vez/);
});

test("rejects malformed quotes instead of silently changing field values", () => {
  for (const text of ['TN,Nota\nBR1,ab"cd"ef\n', 'TN,Nota\nBR1,"ok"suffix\n', 'TN,Nota\nBR1,"ok""\n']) {
    assert.throws(() => parseCSV(text, "teste"), /aspas/);
  }
  assert.equal(parseCSV('TN,Nota\nBR1,"ab""cd"\n', "teste").rows[0].Nota, 'ab"cd');
});

test("parses quoted CSV fields, escaped quotes, and embedded newlines", () => {
  const parsed = parseCSV('TN,Observação\r\nBR1,"Caixa ""frágil"", revisar\ncom cuidado"\r\n', "teste");
  assert.equal(parsed.rows[0].TN, "BR1");
  assert.equal(parsed.rows[0].Observação, 'Caixa "frágil", revisar\ncom cuidado');
});

test("detects semicolon-delimited CSV", () => {
  const parsed = parseCSV("TN;Dias parados\r\nBR1;12\r\n", "teste");
  assert.deepEqual(parsed.headers, ["TN", "Dias parados"]);
  assert.equal(parsed.rows[0]["Dias parados"], "12");
});

test("joins by tracking number without filtering Status", () => {
  const preview = parseCSV(
    "TN,Status,Dias parados\r\nBR1,Delivering,3\r\nBR2,Lost,16\r\n",
    "prévia"
  );
  const spx = parseCSV(
    "SLS Tracking Number,Status,Current Station,Customer Phone,Internal Note\r\nBR1,Delivered,Hub A,555-0101,private\r\nBR3,OnHold,Hub B,555-0102,private\r\n",
    "SPX"
  );
  const result = reconcile(preview, spx);

  assert.deepEqual(result.summary, {
    previewCount: 2,
    spxCount: 2,
    matched: 1,
    missing: 1,
    spxOnly: 1,
  });
  assert.deepEqual(result.headers, [
    "Resultado da conciliação", "TN", "Status", "Dias parados", "SPX: Status", "SPX: Current Station",
  ]);
  assert.equal(result.rows[0][0], "Encontrada no SPX");
  assert.equal(result.rows[0][2], "Delivering");
  assert.equal(result.rows[0][4], "Delivered");
  assert.equal(result.rows[0][5], "Hub A");
  assert.equal(result.rows[1][0], "Não encontrada no SPX");
  assert.equal(result.rows[1][4], "");
  assert.equal(result.rows[1][5], "");
  assert.equal(JSON.stringify(result).includes("555-0101"), false);
  assert.equal(JSON.stringify(result).includes("private"), false);
});

test("reports duplicate tracking numbers instead of making an ambiguous match", () => {
  const preview = parseCSV("TN\r\nBR1\r\nBR1\r\n", "prévia");
  const spx = parseCSV("SLS Tracking Number\r\nBR1\r\n", "SPX");
  assert.throws(() => reconcile(preview, spx), /TN "BR1" aparece mais de uma vez/);
});

test("quotes values when exporting the consolidated CSV", () => {
  assert.equal(serializeCSV(["TN", "Nota"], [["BR1", 'com vírgula, e "aspas"']]), 'TN,Nota\r\nBR1,"com vírgula, e ""aspas"""');
});
