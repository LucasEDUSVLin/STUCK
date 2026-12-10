import { parseCSV, reconcile, serializeCSV } from "./core.js";
import { loadHistory } from "./history.js";
import { COLORS, saveColor, saveImport, tableData } from "./merchandise.js";
import { initializeStorage, updateStorage } from "./storage.js";

const $ = (selector) => document.querySelector(selector);
const analystInput = $("#analyst-file");
const spxInput = $("#spx-file");
const analyzeButton = $("#analyze-button");
const clearButton = $("#clear-button");
const downloadButton = $("#download-button");
const message = $("#message");
const historyMessage = $("#history-message");
const summary = $("#summary");
const tableHead = $("#table-head");
const tableBody = $("#table-body");
const searchInput = $("#search");
const selectionInfo = $("#selection-info");
const themeButton = $("#theme-button");
const previousPage = $("#previous-page");
const nextPage = $("#next-page");
const pageInfo = $("#page-info");
const merchandiseDialog = $("#merchandise-dialog");
const detailTitle = $("#detail-title");
const detailFields = $("#detail-fields");
const selected = new Set();
const PAGE_SIZE = 100;
let records = [];
let database;
let currentPage = 0;
let analysisStarted = false;
let analysisVersion = 0;
let latestSummary;

function showDetails(record) {
  detailTitle.textContent = `Mercadoria ${record.trackingNumber}`;
  const fragment = document.createDocumentFragment();
  record.headers.forEach((header, index) => {
    const item = document.createElement("div");
    const label = document.createElement("dt");
    const value = document.createElement("dd");
    label.textContent = header;
    value.textContent = record.values[index].trim() ? record.values[index] : "Não informado";
    item.append(label, value);
    fragment.append(item);
  });
  detailFields.replaceChildren(fragment);
  merchandiseDialog.showModal();
}

function setMessage(element, text, isError = false) {
  element.textContent = text;
  element.classList.toggle("error", isError);
}

function updateAnalyzeButton() {
  analyzeButton.disabled = !database || !analystInput.files.length || !spxInput.files.length;
}

function card(label, value) {
  const element = document.createElement("div");
  element.className = "summary-card";
  const name = document.createElement("span");
  name.className = "summary-label";
  name.textContent = label;
  const number = document.createElement("strong");
  number.className = "summary-value";
  number.textContent = String(value);
  element.append(name, number);
  return element;
}

function renderSummary() {
  summary.replaceChildren(
    card("Mercadorias no histórico", records.length),
    card("Encontradas na última importação", latestSummary ? latestSummary.matched : "—"),
    card("Sem correspondência no SPX", latestSummary ? latestSummary.missing : "—"),
    card("Marcadas com cor", records.filter((record) => record.color).length),
  );
}

function renderTable() {
  const query = searchInput.value.trim().toLocaleLowerCase("pt-BR");
  const filtered = records.filter((record) =>
    record.trackingNumber.toLocaleLowerCase("pt-BR").includes(query) ||
    record.values.some((value) => value.toLocaleLowerCase("pt-BR").includes(query))
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const { headers, rows } = tableData(visible.length ? visible : records.slice(0, 1));
  const headerRow = document.createElement("tr");
  const selectCell = document.createElement("th");
  selectCell.className = "sticky-select";
  const selectAll = document.createElement("input");
  selectAll.type = "checkbox";
  selectAll.setAttribute("aria-label", "Selecionar todas as mercadorias desta página");
  selectAll.disabled = visible.length === 0;
  const selectedVisible = visible.filter((record) => selected.has(record.trackingNumber)).length;
  selectAll.checked = visible.length > 0 && selectedVisible === visible.length;
  selectAll.indeterminate = selectedVisible > 0 && selectedVisible < visible.length;
  selectAll.addEventListener("change", () => {
    for (const record of visible) {
      if (selectAll.checked) selected.add(record.trackingNumber);
      else selected.delete(record.trackingNumber);
    }
    renderTable();
  });
  selectCell.append(selectAll);
  headerRow.append(selectCell);
  for (const name of ["BR", "Cor", "Atualizada em", ...headers]) {
    const cell = document.createElement("th");
    if (name === "BR") cell.className = "sticky-br";
    cell.scope = "col";
    cell.textContent = name;
    headerRow.append(cell);
  }
  tableHead.replaceChildren(headerRow);
  const fragment = document.createDocumentFragment();
  const visibleRows = visible.length ? rows : [];
  visible.forEach((record, index) => {
    const row = document.createElement("tr");
    row.dataset.color = record.color;
    const checkboxCell = document.createElement("td");
    checkboxCell.className = "sticky-select";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selected.has(record.trackingNumber);
    checkbox.setAttribute("aria-label", `Selecionar ${record.trackingNumber}`);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selected.add(record.trackingNumber);
      else selected.delete(record.trackingNumber);
      renderTable();
    });
    checkboxCell.append(checkbox);
    row.append(checkboxCell);

    const trackingCell = document.createElement("td");
    trackingCell.className = "sticky-br";
    const trackingLabel = document.createElement("span");
    trackingLabel.className = "tracking-label";
    trackingLabel.textContent = record.trackingNumber;
    const detailButton = document.createElement("button");
    detailButton.type = "button";
    detailButton.className = "detail-button";
    detailButton.setAttribute("aria-label", `Ver todos os detalhes de ${record.trackingNumber}`);
    detailButton.textContent = "ⓘ Detalhes";
    detailButton.addEventListener("click", () => showDetails(record));
    trackingCell.append(trackingLabel, detailButton);
    row.append(trackingCell);
    const colorCell = document.createElement("td");
    const color = document.createElement("select");
    color.className = "color-select";
    color.setAttribute("aria-label", `Cor de ${record.trackingNumber}`);
    for (const [value, label] of Object.entries(COLORS)) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      color.append(option);
    }
    color.value = record.color;
    color.addEventListener("change", async () => {
      color.disabled = true;
      try {
        records = await updateStorage(database, (storage) => saveColor(storage, record.trackingNumber, color.value));
        setMessage(historyMessage, "Cor salva neste navegador.");
        renderSummary();
        renderTable();
      } catch (error) {
        color.value = record.color;
        setMessage(historyMessage, `Não foi possível salvar a cor: ${error.message}`, true);
      } finally {
        color.disabled = false;
      }
    });
    colorCell.append(color);
    row.append(colorCell);
    for (const value of [new Date(record.updatedAt).toLocaleString("pt-BR"), ...visibleRows[index]]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      cell.title = value;
      row.append(cell);
    }
    fragment.append(row);
  });
  if (!visible.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = headers.length + 4;
    cell.className = "empty";
    cell.textContent = records.length ? "Nenhuma mercadoria corresponde à busca." : "Nenhuma mercadoria no histórico. Importe os arquivos para começar.";
    row.append(cell);
    fragment.append(row);
  }
  tableBody.replaceChildren(fragment);
  selectionInfo.textContent = `${selected.size} selecionada${selected.size === 1 ? "" : "s"}`;
  pageInfo.textContent = `Página ${currentPage + 1} de ${pageCount} · ${filtered.length} mercadorias`;
  previousPage.disabled = currentPage === 0;
  nextPage.disabled = currentPage >= pageCount - 1;
  downloadButton.disabled = records.length === 0;
}

async function analyzeFiles() {
  const version = ++analysisVersion;
  const analystFile = analystInput.files[0];
  const spxFile = spxInput.files[0];
  if (!analystFile || !spxFile) return;
  analysisStarted = true;
  analyzeButton.disabled = true;
  setMessage(message, "Lendo e cruzando os arquivos...");
  try {
    const [analystText, spxText] = await Promise.all([analystFile.text(), spxFile.text()]);
    if (version !== analysisVersion) return;
    const preview = parseCSV(analystText, "Prévia do analista");
    const spx = parseCSV(spxText, "Exportação do SPX");
    const result = reconcile(preview, spx);
    const trackingIndex = 1 + preview.headers.findIndex((header) => header.toLocaleLowerCase("pt-BR") === "tn");
    const saved = await updateStorage(database, (storage) => {
      if (version !== analysisVersion) return null;
      return saveImport(storage, result, trackingIndex);
    });
    if (version !== analysisVersion || !saved) return;
    records = saved;
    latestSummary = result.summary;
    renderSummary();
    renderTable();
    setMessage(historyMessage, "Histórico atualizado e salvo neste navegador.");
    setMessage(message, `${result.summary.matched} de ${result.summary.previewCount} BRs da prévia encontradas no SPX. Nenhum status foi filtrado.`);
  } catch (error) {
    if (version !== analysisVersion) return;
    setMessage(message, `Não foi possível atualizar o histórico: ${error.message}`, true);
  } finally {
    if (version === analysisVersion) updateAnalyzeButton();
  }
}

function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCSV() {
  const { headers, rows } = tableData(records);
  download(
    `\uFEFF${serializeCSV(["Cor da marcação", "Atualizada em", ...headers], rows.map((row, index) => [
      COLORS[records[index].color], records[index].updatedAt, ...row,
    ]))}`,
    "STUCK_historico.csv", "text/csv;charset=utf-8",
  );
}

function clearFiles() {
  analysisVersion += 1;
  analysisStarted = false;
  analystInput.value = "";
  spxInput.value = "";
  setMessage(message, "Arquivos removidos. O histórico permanece salvo.");
  updateAnalyzeButton();
}

function handleFileChange() {
  if (analysisStarted && analystInput.files.length && spxInput.files.length) {
    analyzeFiles();
  } else {
    analysisVersion += 1;
    updateAnalyzeButton();
    setMessage(message, "Escolha os dois arquivos para começar.");
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  themeButton.textContent = dark ? "☀  Modo claro" : "☾  Modo escuro";
  themeButton.setAttribute("aria-label", dark ? "Ativar tema claro" : "Ativar tema escuro");
}

themeButton.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try {
    window.localStorage.setItem("stuck-theme", next);
  } catch (error) {
    setMessage(historyMessage, `Não foi possível salvar o tema: ${error.message}`, true);
  }
});
analystInput.addEventListener("change", handleFileChange);
spxInput.addEventListener("change", handleFileChange);
analyzeButton.addEventListener("click", analyzeFiles);
clearButton.addEventListener("click", clearFiles);
downloadButton.addEventListener("click", downloadCSV);
searchInput.addEventListener("input", () => { currentPage = 0; renderTable(); });
previousPage.addEventListener("click", () => { currentPage -= 1; renderTable(); });
nextPage.addEventListener("click", () => { currentPage += 1; renderTable(); });
$("#legacy-download").addEventListener("click", () => {
  try {
    const legacy = window.localStorage.getItem("stuck-treatment-history-v1");
    if (legacy === null) throw new Error("Os registros anteriores não foram encontrados.");
    download(legacy, "STUCK_tratamentos_anteriores.json", "application/json;charset=utf-8");
  } catch (error) {
    setMessage(historyMessage, `Não foi possível baixar os registros anteriores: ${error.message}`, true);
  }
});

async function initialize() {
  try {
    const storedTheme = window.localStorage.getItem("stuck-theme");
    applyTheme(storedTheme === "dark" ? "dark" : "light");
    const initialized = await initializeStorage(window.indexedDB, window.localStorage);
    database = initialized.db;
    records = initialized.records;
    try {
      $("#legacy-notice").hidden = loadHistory(window.localStorage).length === 0;
    } catch (error) {
      setMessage(historyMessage, `Não foi possível ler os registros antigos de tratamento: ${error.message}`, true);
    }
  } catch (error) {
    setMessage(historyMessage, `Não foi possível carregar o histórico: ${error.message}`, true);
  }
  updateAnalyzeButton();
  renderSummary();
  renderTable();
}
initialize();
