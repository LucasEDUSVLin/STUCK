import test from "node:test";
import assert from "node:assert/strict";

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

  setAttribute() {}

  scrollIntoView() {}
}

test("replacing files recalculates the result and ignores outdated reads", async () => {
  const elements = new Map();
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
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const rowValues = (index = 0) => element("table-body").children[0].children[index].children.slice(3).map((cell) => cell.textContent);

    select("analyst-file", file("TN,Status\nBR1,OnHold\n"));
    select("spx-file", file("SLS Tracking Number,Status\nBR1,Delivering\n"));
    element("analyze-button").dispatch("click");
    await settle();
    assert.deepEqual(rowValues(), ["Encontrada no SPX", "BR1", "OnHold", "BR1", "Delivering"]);

    select("spx-file", file("SLS Tracking Number,Status\nBR1,Delivered\n"));
    await settle();
    assert.deepEqual(rowValues(), ["Encontrada no SPX", "BR1", "OnHold", "BR1", "Delivered"]);

    select("analyst-file", file("TN,Status\nBR2,Lost\n"));
    await settle();
    assert.deepEqual(rowValues(1), ["Não encontrada no SPX", "BR2", "Lost", "", ""]);

    select("spx-file", file("wrong,Status\nBR2,Delivered\n"));
    await settle();
    assert.match(element("message").textContent, /SLS Tracking Number/);
    assert.deepEqual(rowValues(1), ["Não encontrada no SPX", "BR2", "Lost", "", ""]);
    select("spx-file", file("SLS Tracking Number,Status\nBR2,Delivered\n"));
    await settle();
    assert.deepEqual(rowValues(1), ["Encontrada no SPX", "BR2", "Lost", "BR2", "Delivered"]);

    let finishOldRead;
    select("spx-file", { text: () => new Promise((resolve) => { finishOldRead = resolve; }) });
    select("spx-file", file("SLS Tracking Number,Status\nBR2,Newest\n"));
    await settle();
    finishOldRead("SLS Tracking Number,Status\nBR2,Outdated\n");
    await settle();
    assert.equal(rowValues(1)[4], "Newest");

    let finishClearedRead;
    select("spx-file", { text: () => new Promise((resolve) => { finishClearedRead = resolve; }) });
    element("clear-button").dispatch("click");
    finishClearedRead("SLS Tracking Number,Status\nBR2,Outdated\n");
    await settle();
    assert.equal(rowValues(1)[4], "Newest");
    assert.equal(element("message").textContent, "Arquivos removidos. O histórico permanece salvo.");
  } finally {
    delete globalThis.document;
    delete globalThis.window;
  }
});
