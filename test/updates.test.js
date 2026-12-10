import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.files = [];
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.dataset = {};
    this.classList = { toggle() {} };
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  dispatch(type) {
    this.listeners[type]();
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  get options() {
    return this.children;
  }

  setAttribute() {}

  scrollIntoView() {}

  showModal() { this.open = true; }
}

test("replacing files recalculates the result and ignores outdated reads", async () => {
  const elements = new Map();
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let copied = "";
  let clipboardError = false;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    clipboard: { writeText: async (text) => {
      if (clipboardError) throw new Error("Permissão negada");
      copied = text;
    } },
  } });
  globalThis.document = {
    documentElement: { dataset: {} },
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, new Element());
      return elements.get(selector);
    },
    createElement: () => new Element(),
    createDocumentFragment: () => new Element(),
  };
  const saved = new Map();
  globalThis.window = {
    indexedDB: new IDBFactory(),
    localStorage: {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value),
    },
  };
  try {
    await import("../src/app.js");
    const element = (id) => elements.get(`#${id}`);
    const select = (id, file) => {
      element(id).files = [file];
      element(id).dispatch("change");
    };
    const file = (text) => ({ text: async () => text });
    const waitFor = async (predicate) => {
      for (let i = 0; i < 200; i += 1) {
        if (predicate()) return;
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
      assert.fail("Timed out waiting for the update");
    };
    const rowValues = (index = 0) => element("table-body").children[0]?.children[index]?.children.map((cell) =>
      cell.children.length ? cell.children.map((child) => child.textContent).join("") : cell.textContent
    );
    const trackingNumber = (index = 0) => element("table-body").children[0]?.children[index]?.children[1]?.children[0]?.textContent;

    select("analyst-file", file("TN,Status\nBR1,OnHold\nBR2,Lost\n"));
    await waitFor(() => !element("copy-brs-button").disabled);
    element("copy-brs-button").dispatch("click");
    await waitFor(() => copied === "BR1\nBR2");
    assert.match(element("copy-brs-message").textContent, /2 BRs copiadas/);
    clipboardError = true;
    element("copy-brs-button").dispatch("click");
    await waitFor(() => element("copy-brs-message").textContent.includes("Permissão negada"));
    clipboardError = false;
    select("analyst-file", file("Outro\nBR3\n"));
    await waitFor(() => element("copy-brs-message").textContent.includes('coluna obrigatória "TN"'));
    assert.equal(element("copy-brs-button").disabled, true);
    let finishOldPreview;
    select("analyst-file", { text: () => new Promise((resolve) => { finishOldPreview = resolve; }) });
    select("analyst-file", file("TN,Status\nBR1,OnHold\n"));
    await waitFor(() => !element("copy-brs-button").disabled);
    finishOldPreview("TN\nOLD\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    element("copy-brs-button").dispatch("click");
    await waitFor(() => copied === "BR1");
    select("spx-file", file("SLS Tracking Number,Status\nBR1,Delivering\n"));
    await waitFor(() => !element("analyze-button").disabled);
    element("analyze-button").dispatch("click");
    await waitFor(() => rowValues()?.[10] === "Delivering");
    assert.equal(trackingNumber(), "BR1");
    assert.equal(rowValues()[6], "OnHold");
    assert.equal(rowValues()[10], "Delivering");
    element("table-body").children[0].children[0].children.at(-1).children[0].dispatch("click");
    assert.equal(element("merchandise-dialog").open, true);
    assert.equal(element("detail-title").textContent, "Mercadoria BR1");
    assert.deepEqual(
      element("detail-fields").children[0].children.map((item) => item.children.map((child) => child.textContent)),
      [["Resultado da conciliação", "Encontrada no SPX"], ["TN", "BR1"], ["Status", "OnHold"], ["SPX: SLS Tracking Number", "BR1"], ["SPX: Status", "Delivering"]]
    );

    select("spx-file", file("SLS Tracking Number,Status\nBR1,Delivered\n"));
    await waitFor(() => rowValues()?.[10] === "Delivered");
    assert.equal(rowValues()[10], "Delivered");

    select("analyst-file", file("TN,Status\nBR2,Lost\n"));
    await waitFor(() => trackingNumber(1) === "BR2");
    assert.equal(rowValues(1)[6], "Lost");
    assert.equal(rowValues(1)[10], "Não informado");
    element("table-body").children[0].children[1].children.at(-1).children[0].dispatch("click");
    assert.equal(element("detail-fields").children[0].children[4].children[1].textContent, "Não informado");

    select("spx-file", file("wrong,Status\nBR2,Delivered\n"));
    await waitFor(() => element("message").textContent.includes("SLS Tracking Number"));
    assert.match(element("message").textContent, /SLS Tracking Number/);
    assert.equal(rowValues(1)[6], "Lost");
    assert.equal(rowValues(1)[10], "Não informado");
    select("spx-file", file("SLS Tracking Number,Status\nBR2,Delivered\n"));
    await waitFor(() => rowValues(1)?.[10] === "Delivered");
    assert.equal(rowValues(1)[10], "Delivered");

    let finishOldRead;
    select("spx-file", { text: () => new Promise((resolve) => { finishOldRead = resolve; }) });
    select("spx-file", file("SLS Tracking Number,Status\nBR2,Newest\n"));
    await waitFor(() => rowValues(1)?.[10] === "Newest");
    finishOldRead("SLS Tracking Number,Status\nBR2,Outdated\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(rowValues(1)[10], "Newest");

    let finishClearedRead;
    select("spx-file", { text: () => new Promise((resolve) => { finishClearedRead = resolve; }) });
    element("clear-button").dispatch("click");
    assert.equal(element("copy-brs-button").disabled, true);
    assert.match(element("copy-brs-message").textContent, /Selecione a prévia/);
    finishClearedRead("SLS Tracking Number,Status\nBR2,Outdated\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(rowValues(1)[10], "Newest");
    assert.equal(element("message").textContent, "Arquivos removidos. O histórico permanece salvo.");

    const trackingNumbers = Array.from({ length: 101 }, (_, index) => `BR${index + 100}`);
    select("analyst-file", file(`TN,Status\n${trackingNumbers.map((tn) => `${tn},OnHold`).join("\n")}\n`));
    select("spx-file", file(`SLS Tracking Number,Status\n${trackingNumbers.map((tn) => `${tn},Delivered`).join("\n")}\n`));
    element("analyze-button").dispatch("click");
    await waitFor(() => element("page-info").textContent.includes("103 mercadorias"));
    assert.equal(element("table-body").children[0].children.length, 100);
    element("next-page").dispatch("click");
    assert.match(element("page-info").textContent, /Página 2 de 2/);
    assert.equal(element("table-body").children[0].children.length, 3);
  } finally {
    delete globalThis.document;
    delete globalThis.window;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
  }
});
