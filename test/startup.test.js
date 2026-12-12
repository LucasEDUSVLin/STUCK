import test from "node:test";
import assert from "node:assert/strict";
import { fakeCloud } from "./support/fake-cloud.js";

class Element {
  constructor() {
    this.children = [];
    this.files = [];
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.dataset = {};
    this.style = {};
    this.classList = { toggle() {} };
  }
  addEventListener() {}
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  querySelector(selector) { return this.children.find((child) => selector === `.${child.className}`) ?? null; }
  get options() { return this.children; }
  setAttribute() {}
  removeAttribute() {}
}

test("session routing and cloud startup do not wait for local database", async () => {
  let elements;
  let destination;
  const setupPage = () => {
    elements = new Map();
    globalThis.document = {
      documentElement: { dataset: {} },
      addEventListener() {},
      querySelector(selector) {
        if (!elements.has(selector)) {
          const element = new Element();
          if (selector === "#dashboard" || selector === "#dashboard-header") element.hidden = true;
          elements.set(selector, element);
        }
        return elements.get(selector);
      },
      createElement: () => new Element(),
      createElementNS: () => new Element(),
      createDocumentFragment: () => new Element(),
    };
    globalThis.window = {
      indexedDB: { open: () => ({}) },
      localStorage: { getItem: () => null, setItem() {} },
      setInterval() {},
      sessionStorage: { getItem: () => null, removeItem() {} },
      location: { replace: (value) => { destination = value; } },
    };
  };
  const waitFor = async (condition) => {
    for (let i = 0; i < 100; i += 1) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.fail("Timed out waiting for startup");
  };
  let client;
  try {
    setupPage();
    client = await import("../src/client.js");
    client.supabase.auth.onAuthStateChange = () => {};
    client.supabase.auth.getSession = async () => ({ data: { session: null }, error: null });
    await import("../src/app.js?startup=logged-out");
    await waitFor(() => destination);
    assert.equal(destination, "./login.html");
    assert.equal(document.querySelector("#dashboard").hidden, true);

    setupPage();
    const cloud = fakeCloud();
    client.supabase.from = cloud.from;
    client.supabase.storage = cloud.storage;
    client.supabase.auth.getSession = async () => ({
      data: { session: { user: { id: "user", email: "user@example.test" } } }, error: null,
    });
    await import("../src/app.js?startup=cloud");
    await waitFor(() => elements.get("#account-message").textContent?.includes("confirmados"));
    assert.equal(elements.get("#dashboard").hidden, false);
    assert.equal(elements.get("#analyst-file").disabled, false);
  } finally {
    if (client) await client.supabase.auth.dispose();
    delete globalThis.window;
    delete globalThis.document;
  }
});
