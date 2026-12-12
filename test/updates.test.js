import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { fakeCloud } from "./support/fake-cloud.js";
import { updateCloud } from "../src/cloud.js";
import { saveColor } from "../src/merchandise.js";

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.files = [];
    this._value = "";
    this.hidden = false;
    this.disabled = false;
    this.textContent = "";
    this.dataset = {};
    this.style = {};
    this.classList = { toggle() {} };
  }

  get value() { return this._value; }
  set value(value) {
    this._value = value;
    if (value === "") this.files = [];
  }

  addEventListener(type, handler) {
    this.listeners[type] = handler;
  }

  dispatch(type) {
    return this.listeners[type]({ preventDefault() {} });
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  querySelector(selector) {
    return this.children.find((child) => selector === `.${child.className}`) ?? null;
  }

  get options() {
    return this.children;
  }

  setAttribute() {}
  removeAttribute() {}

  scrollIntoView() {}

  showModal() { this.open = true; }
  close() { this.open = false; }
}

test("replacing files recalculates the result and ignores outdated reads", async () => {
  const elements = new Map();
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => ({ close() {} });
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
    visibilityState: "visible",
    addEventListener() {},
    querySelector(selector) {
      if (!elements.has(selector)) {
        const element = new Element();
        if (selector === "#spx-file" || selector === "#analyst-file") element.disabled = true;
        if (["#analysis-spinner", "#dashboard", "#dashboard-header", "#account-active", "#account-local"].includes(selector)) element.hidden = true;
        elements.set(selector, element);
      }
      return elements.get(selector);
    },
    createElement: () => new Element(),
    createElementNS: () => new Element(),
    createDocumentFragment: () => new Element(),
  };
  const saved = new Map();
  const sessionValues = new Map([["stuck-local-mode", "1"]]);
  let hourlyCheck;
  globalThis.window = {
    indexedDB: new IDBFactory(),
    sessionStorage: {
      getItem: (key) => sessionValues.get(key) ?? null,
      removeItem: (key) => sessionValues.delete(key),
    },
    location: { replace() {} },
    setInterval(callback, delay) {
      assert.equal(delay, 60 * 60 * 1000);
      hourlyCheck = callback;
    },
    localStorage: {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value),
    },
  };
  let app;
  let authListener;
  try {
    const { supabase } = await import("../src/client.js");
    supabase.auth.getSession = async () => ({ data: { session: null }, error: null });
    supabase.auth.onAuthStateChange = (listener) => { authListener = listener; };
    app = await import("../src/app.js");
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
    const confirmImport = async () => {
      await waitFor(() => !element("import-preview").hidden);
      return element("confirm-import").dispatch("click");
    };
    const rowValues = (index = 0) => element("table-body").children[0]?.children[index]?.children.map((cell) =>
      cell.children.length ? cell.children.map((child) => child.textContent).join("") : cell.textContent
    );
    const trackingNumber = (index = 0) => element("table-body").children[0]?.children[index]?.children[1]?.children[0]?.textContent;

    await waitFor(() => !element("analyst-file").disabled);
    assert.equal(element("spx-file").disabled, true);
    select("analyst-file", file("TN,Status\nBR1,OnHold\nBR2,Lost\n"));
    await waitFor(() => !element("copy-brs-button").disabled);
    assert.equal(element("spx-file").disabled, false);
    element("copy-brs-button").dispatch("click");
    await waitFor(() => copied === "BR1\nBR2");
    assert.match(element("copy-brs-message").textContent, /2 BRs copiadas/);
    assert.equal(element("notification").hidden, false);
    assert.equal(element("notification-message").textContent, "2 BRs copiadas.");
    element("notification-dismiss").dispatch("click");
    assert.equal(element("notification").hidden, true);
    clipboardError = true;
    element("copy-brs-button").dispatch("click");
    await waitFor(() => element("copy-brs-message").textContent.includes("Permissão negada"));
    assert.match(element("notification-message").textContent, /Não foi possível copiar.*Permissão negada/);
    clipboardError = false;
    select("analyst-file", file("Outro\nBR3\n"));
    await waitFor(() => element("copy-brs-message").textContent.includes('coluna obrigatória "TN"'));
    assert.equal(element("copy-brs-button").disabled, true);
    assert.equal(element("spx-file").disabled, true);
    let finishOldPreview;
    select("analyst-file", { text: () => new Promise((resolve) => { finishOldPreview = resolve; }) });
    select("analyst-file", file("TN,Status\nBR1,OnHold\n"));
    await waitFor(() => !element("copy-brs-button").disabled);
    finishOldPreview("TN\nOLD\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    element("copy-brs-button").dispatch("click");
    await waitFor(() => copied === "BR1");
    let finishFirstSpx;
    select("spx-file", { text: () => new Promise((resolve) => { finishFirstSpx = resolve; }) });
    assert.equal(element("analysis-spinner").hidden, false);
    await waitFor(() => finishFirstSpx);
    finishFirstSpx("SLS Tracking Number,Status\nBR1,Delivering\n");
    await waitFor(() => !element("import-preview").hidden);
    assert.equal(element("import-added").textContent, "1");
    assert.equal(element("import-existing").textContent, "0");
    assert.equal(element("import-absent").textContent, "0");
    assert.equal(element("import-missing").textContent, "0");
    assert.equal(trackingNumber(), undefined);
    document.querySelector("#imports").open = true;
    await confirmImport();
    assert.equal(element("imports").open, false);
    await waitFor(() => rowValues()?.[5] === "Delivering");
    assert.equal(element("analysis-spinner").hidden, true);
    assert.match(element("notification-message").textContent, /Cruzamento concluído: 1 de 1/);
    assert.equal(trackingNumber(), "BR1");
    assert.equal(rowValues()[5], "Delivering");
    element("table-body").children[0].children[0].children.at(-1).children[0].dispatch("click");
    assert.equal(element("merchandise-dialog").open, true);
    assert.equal(element("detail-title").textContent, "Mercadoria BR1");
    assert.deepEqual(
      element("detail-fields").children[0].children.map((item) => item.children.map((child) => child.textContent)),
      [["Resultado da conciliação", "Encontrada no SPX"], ["TN", "BR1"], ["SPX: SLS Tracking Number", "BR1"], ["SPX: Status", "Delivering"]]
    );

    select("spx-file", file("SLS Tracking Number,Status\nBR1,Delivered\n"));
    await waitFor(() => !element("import-preview").hidden);
    assert.equal(element("import-added").textContent, "0");
    assert.equal(element("import-existing").textContent, "1");
    assert.equal(element("import-absent").textContent, "0");
    assert.equal(element("import-missing").textContent, "0");
    await confirmImport();
    await waitFor(() => rowValues()?.[5] === "Delivered");
    assert.equal(rowValues()[5], "Delivered");
    element("table-body").children[0].children[0].children.at(-1).children[0].dispatch("click");
    assert.match(element("detail-history").children[0].children[1].children[0].children[1].textContent, /Delivering → Delivered/);

    select("analyst-file", file("TN,Status\nBR2,Lost\n"));
    await waitFor(() => !element("spx-file").disabled);
    assert.equal(element("spx-file").files.length, 0);
    select("spx-file", file("SLS Tracking Number,Status\nBR1,Delivered\n"));
    await waitFor(() => !element("import-preview").hidden);
    assert.equal(element("import-added").textContent, "1");
    assert.equal(element("import-existing").textContent, "0");
    assert.equal(element("import-absent").textContent, "1");
    assert.equal(element("import-missing").textContent, "1");
    await confirmImport();
    await waitFor(() => trackingNumber(1) === "BR2");
    assert.equal(rowValues(1)[5], "Não informado");
    element("table-body").children[0].children[1].children.at(-1).children[0].dispatch("click");
    assert.equal(element("detail-fields").children[0].children[3].children[1].textContent, "Não informado");

    select("spx-file", file("wrong,Status\nBR2,Delivered\n"));
    await waitFor(() => element("message").textContent.includes("SLS Tracking Number"));
    assert.equal(element("analysis-spinner").hidden, true);
    assert.match(element("message").textContent, /SLS Tracking Number/);
    assert.match(element("notification-message").textContent, /Não foi possível atualizar/);
    assert.match(element("account-message").textContent, /não teve o salvamento confirmado/);
    assert.equal(rowValues(1)[5], "Não informado");
    select("spx-file", file("SLS Tracking Number,Status\nBR2,Delivered\n"));
    await confirmImport();
    await waitFor(() => rowValues(1)?.[5] === "Delivered");
    assert.equal(rowValues(1)[5], "Delivered");

    let finishOldRead;
    select("spx-file", { text: () => new Promise((resolve) => { finishOldRead = resolve; }) });
    await waitFor(() => finishOldRead);
    select("spx-file", file("SLS Tracking Number,Status\nBR2,Newest\n"));
    await confirmImport();
    await waitFor(() => rowValues(1)?.[5] === "Newest");
    finishOldRead("SLS Tracking Number,Status\nBR2,Outdated\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(rowValues(1)[5], "Newest");

    let finishSuperseded;
    let finishCurrent;
    select("spx-file", { text: () => new Promise((resolve) => { finishSuperseded = resolve; }) });
    await waitFor(() => finishSuperseded);
    select("spx-file", { text: () => new Promise((resolve) => { finishCurrent = resolve; }) });
    await waitFor(() => finishCurrent);
    finishSuperseded("SLS Tracking Number,Status\nBR2,Outdated\n");
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(element("analysis-spinner").hidden, false);
    finishCurrent("SLS Tracking Number,Status\nBR2,Newest\n");
    await waitFor(() => element("analysis-spinner").hidden);

    select("spx-file", file("SLS Tracking Number,Status\nBR2,Newest\n"));
    await waitFor(() => element("analysis-spinner").hidden);
    select("analyst-file", file("Outro\nBR2\n"));
    await waitFor(() => element("copy-brs-message").textContent.includes('coluna obrigatória "TN"'));
    assert.equal(element("spx-file").disabled, true);
    assert.equal(rowValues(1)[5], "Newest");
    select("analyst-file", file("TN,Status\nBR2,Lost\n"));
    await waitFor(() => !element("spx-file").disabled && element("analysis-spinner").hidden);

    let finishClearedRead;
    select("spx-file", { text: () => new Promise((resolve) => { finishClearedRead = resolve; }) });
    await waitFor(() => finishClearedRead);
    element("clear-button").dispatch("click");
    assert.equal(element("copy-brs-button").disabled, true);
    assert.equal(element("spx-file").disabled, true);
    assert.equal(element("analysis-spinner").hidden, true);
    assert.match(element("copy-brs-message").textContent, /Selecione a Base/);
    finishClearedRead("SLS Tracking Number,Status\nBR2,Outdated\n");
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(rowValues(1)[5], "Newest");
    assert.equal(element("message").textContent, "Arquivos removidos. O histórico permanece salvo.");

    const trackingNumbers = Array.from({ length: 101 }, (_, index) => `BR${index + 100}`);
    select("analyst-file", file(`TN,Status\n${trackingNumbers.map((tn) => `${tn},OnHold`).join("\n")}\n`));
    await waitFor(() => !element("spx-file").disabled);
    select("spx-file", file(`SLS Tracking Number,Status\n${trackingNumbers.map((tn) => `${tn},Delivered`).join("\n")}\n`));
    await confirmImport();
    await waitFor(() => element("page-info").textContent.includes("103 mercadorias"));
    assert.equal(element("table-body").children[0].children.length, 100);
    element("next-page").dispatch("click");
    assert.match(element("page-info").textContent, /Página 2 de 2/);
    assert.equal(element("table-body").children[0].children.length, 3);

    const cloud = fakeCloud();
    app.supabase.from = cloud.from;
    app.supabase.storage = cloud.storage;
    app.supabase.auth.signOut = async () => { authListener("SIGNED_OUT", null); return { error: null }; };
    sessionValues.delete("stuck-local-mode");
    authListener("SIGNED_IN", { user: { id: "first@example.test", email: "first@example.test" } });
    await waitFor(() => !element("account-active").hidden && element("account-message").textContent.includes("confirmados"));
    assert.match(element("page-info").textContent, /0 mercadorias/);
    assert.equal(cloud.rows.size, 0);
    assert.equal(element("account-name").textContent, "first@example.test");
    app.supabase.auth.updateUser = async () => ({ data: null, error: new Error("falha ao salvar nome") });
    element("account-name-input").value = "Pessoa Teste";
    await element("account-name-form").dispatch("submit");
    assert.match(element("profile-message").textContent, /falha ao salvar nome/);
    assert.equal(element("account-name").textContent, "first@example.test");
    app.supabase.auth.updateUser = async ({ data }) => ({
      data: { user: { id: "first@example.test", email: "first@example.test", user_metadata: data } }, error: null,
    });
    element("account-name-input").value = "Pessoa Teste";
    await element("account-name-form").dispatch("submit");
    assert.equal(element("account-name").textContent, "Pessoa Teste");
    assert.equal(element("profile-message").textContent, "Nome salvo.");
    assert.equal(element("avatar-initial").textContent, "P");
    assert.match(element("account-avatar").style.backgroundColor, /^#/);
    const photo = (text) => new Blob([text], { type: "image/png" });
    element("avatar-file").files = [photo("first")];
    await element("avatar-file").dispatch("change");
    assert.equal(element("avatar-image").hidden, false);
    assert.equal(element("avatar-initial").hidden, true);
    assert.equal(await cloud.photos.get("first@example.test/avatar").text(), "first");
    const firstURL = element("avatar-image").src;
    cloud.failPhotoWrite = true;
    element("avatar-file").files = [photo("second")];
    await element("avatar-file").dispatch("change");
    assert.match(element("avatar-message").textContent, /falha ao salvar foto/);
    assert.equal(element("avatar-image").src, firstURL);
    assert.equal(await cloud.photos.get("first@example.test/avatar").text(), "first");
    cloud.failPhotoWrite = false;
    element("avatar-file").files = [photo("second")];
    await element("avatar-file").dispatch("change");
    assert.notEqual(element("avatar-image").src, firstURL);
    assert.equal(await cloud.photos.get("first@example.test/avatar").text(), "second");

    let releaseWrite;
    cloud.beforeWrite = () => new Promise((resolve) => { releaseWrite = resolve; });
    select("analyst-file", file("TN,Valor\nBR_CLOUD,10.50\n"));
    await waitFor(() => !element("spx-file").disabled);
    select("spx-file", file("SLS Tracking Number,Status\nBR_CLOUD,Delivered\n"));
    await waitFor(() => !element("import-preview").hidden);
    element("imports").open = true;
    element("confirm-import").dispatch("click");
    await waitFor(() => releaseWrite);
    assert.equal(element("imports").open, true);
    assert.match(element("account-message").textContent, /Salvando no banco/);
    assert.equal(element("account-signout").disabled, true);
    assert.equal(cloud.rows.size, 0);
    cloud.beforeWrite = null;
    releaseWrite();
    await waitFor(() => element("account-message").textContent.includes("confirmados") && cloud.rows.has("first@example.test"));
    assert.equal(element("account-signout").disabled, false);
    await waitFor(() => trackingNumber() === "BR_CLOUD");
    assert.equal(element("imports").open, false);
    assert.equal(cloud.rows.get("first@example.test").records.length, 1);
    assert.doesNotMatch(element("last-import").textContent, /não identificada/);
    let color = element("table-body").children[0].children[0].children[2].children[0];
    cloud.failWrites = true;
    color.value = "red";
    await color.dispatch("change");
    assert.match(element("account-message").textContent, /não teve o salvamento confirmado/);
    assert.equal(cloud.rows.get("first@example.test").records[0].color, "");
    hourlyCheck();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(element("account-message").textContent, /não teve o salvamento confirmado/);
    cloud.failWrites = false;
    color = element("table-body").children[0].children[0].children[2].children[0];
    color.value = "red";
    await color.dispatch("change");
    assert.equal(cloud.rows.get("first@example.test").records[0].color, "red");
    assert.match(element("account-message").textContent, /confirmados/);
    cloud.failReads = true;
    document.visibilityState = "hidden";
    hourlyCheck();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(element("account-message").textContent, /confirmados/);
    document.visibilityState = "visible";
    hourlyCheck();
    await waitFor(() => element("account-message").textContent.includes("falha de leitura"));
    cloud.failReads = false;
    hourlyCheck();
    await waitFor(() => element("account-message").textContent.includes("confirmados"));
    const checkbox = element("table-body").children[0].children[0].children[0].children[0];
    checkbox.checked = true;
    checkbox.dispatch("change");
    assert.equal(element("debt-open").disabled, false);
    element("debt-open").dispatch("click");
    assert.equal(element("debt-dialog").open, true);
    assert.match(element("debt-dialog-selection").textContent, /1 mercadoria/);
    assert.equal(element("debt-register").disabled, true);
    assert.equal(element("debt-preview").children[0].children[1].textContent, "R$\u00a010,50");
    await element("debt-register").dispatch("click");
    assert.equal(cloud.debtRows.size, 0);
    element("debt-type").value = "base";
    element("debt-confirm").checked = true;
    element("debt-confirm").dispatch("change");
    await element("debt-register").dispatch("click");
    assert.equal(cloud.debtRows.get("first@example.test").records[0].cents, 1050);
    assert.equal(cloud.debtRows.get("first@example.test").records[0].type, "base");
    assert.match(element("debt-action-message").textContent, /1 débito/);
    assert.equal(element("debt-register").disabled, true);
    element("debt-manage").open = true;
    element("debt-manage").dispatch("toggle");
    element("debt-search").value = "não encontrada";
    element("debt-search").dispatch("input");
    assert.match(element("debt-list").children[0].textContent, /Nenhum débito encontrado/);
    element("debt-search").value = "BR_CLOUD";
    element("debt-search").dispatch("input");
    assert.equal(element("debt-list").children[0].children[0].children[0].textContent, "BR_CLOUD");
    assert.equal(element("debt-list").children[0].children[2].children[0].textContent, "Débito Base");
    assert.equal(element("debt-list").children[0].children[2].children[1].textContent, "R$\u00a010,50");
    select("analyst-file", file("TN,Valor\nBR_CLOUD,50.00\n"));
    await waitFor(() => !element("spx-file").disabled);
    select("spx-file", file("SLS Tracking Number,Status\nBR_CLOUD,Delivered\n"));
    await confirmImport();
    await waitFor(() => cloud.rows.get("first@example.test").records[0].values.includes("50.00"));
    assert.equal(cloud.debtRows.get("first@example.test").records[0].cents, 1050);
    select("spx-file", file("SLS Tracking Number,Status\nBR_CLOUD,NewStatus\n"));
    await waitFor(() => !element("import-preview").hidden);
    element("imports").open = true;
    await updateCloud(cloud, "first@example.test", (storage) => saveColor(storage, "BR_CLOUD", "green"));
    await element("confirm-import").dispatch("click");
    assert.equal(element("imports").open, true);
    assert.match(element("message").textContent, /histórico mudou desde a prévia/);
    assert.equal(cloud.rows.get("first@example.test").records[0].color, "green");
    assert.ok(!cloud.rows.get("first@example.test").records[0].values.includes("NewStatus"));
    hourlyCheck();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.match(element("selection-info").textContent, /1 selecionada/);
    let releasePhoto;
    cloud.beforePhotoRead = () => new Promise((resolve) => { releasePhoto = resolve; });
    hourlyCheck();
    await waitFor(() => releasePhoto);
    cloud.beforePhotoRead = null;
    authListener("SIGNED_IN", { user: { id: "second@example.test", email: "second@example.test" } });
    await waitFor(() => element("account-name").textContent === "second@example.test" && element("account-message").textContent.includes("confirmados"));
    assert.equal(element("debt-dialog").open, false);
    assert.equal(element("debt-search").value, "");
    releasePhoto();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(element("avatar-image").hidden, true);
    assert.equal(element("avatar-initial").textContent, "S");
    assert.match(element("page-info").textContent, /0 mercadorias/);
    assert.match(element("last-import").textContent, /não identificada/);
    assert.equal(element("notification").hidden, true);
    assert.equal(cloud.rows.has("second@example.test"), false);
    assert.equal(cloud.debtRows.has("second@example.test"), false);
    await element("account-signout").dispatch("click");
    await waitFor(() => element("dashboard").hidden);
    assert.match(element("page-info").textContent, /0 mercadorias/);
  } finally {
    if (app) await app.supabase.auth.dispose();
    delete globalThis.document;
    delete globalThis.window;
    if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
    else delete globalThis.navigator;
    if (originalCreateImageBitmap) globalThis.createImageBitmap = originalCreateImageBitmap;
    else delete globalThis.createImageBitmap;
  }
});
