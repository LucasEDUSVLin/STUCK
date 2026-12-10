import { parseCSV, reconcile, serializeCSV } from "./core.js";
import { addTrackingNumbers, loadHistory, TREATMENT_STATUSES, updateTreatment } from "./history.js";

const analystInput = document.querySelector("#analyst-file");
const spxInput = document.querySelector("#spx-file");
const analyzeButton = document.querySelector("#analyze-button");
const clearButton = document.querySelector("#clear-button");
const downloadButton = document.querySelector("#download-button");
const message = document.querySelector("#message");
const results = document.querySelector("#results");
const summary = document.querySelector("#summary");
const tableHead = document.querySelector("#table-head");
const tableBody = document.querySelector("#table-body");
const searchInput = document.querySelector("#search");
const historySearch = document.querySelector("#history-search");
const historyFilter = document.querySelector("#history-filter");
const historyMessage = document.querySelector("#history-message");
const historyList = document.querySelector("#history-list");

let reconciliation;
let analysisStarted = false;
let analysisVersion = 0;
let historyRecords = [];

function historyError(error) {
  const detail = error instanceof Error ? error.message : String(error);
  historyMessage.textContent = `Não foi possível acessar ou salvar o histórico neste navegador: ${detail}`;
  historyMessage.classList.toggle("error", true);
}

function showHistoryMessage(text) {
  historyMessage.textContent = text;
  historyMessage.classList.toggle("error", false);
}

function renderHistory(openTrackingNumber) {
  const query = historySearch.value.trim().toLocaleUpperCase("pt-BR");
  const records = historyRecords.filter((record) =>
    record.trackingNumber.includes(query) && (!historyFilter.value || record.status === historyFilter.value)
  );
  const fragment = document.createDocumentFragment();

  for (const record of records) {
    const card = document.createElement("details");
    card.className = "history-card";
    card.open = record.trackingNumber === openTrackingNumber;
    const heading = document.createElement("summary");
    heading.textContent = `${record.trackingNumber} — ${record.status}`;
    const content = document.createElement("div");
    content.className = "history-content";
    const form = document.createElement("form");
    form.className = "treatment-form";
    const statusLabel = document.createElement("label");
    statusLabel.textContent = "Situação do tratamento";
    const status = document.createElement("select");
    for (const value of TREATMENT_STATUSES) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      status.append(option);
    }
    status.value = record.status;
    statusLabel.append(status);
    const noteLabel = document.createElement("label");
    noteLabel.textContent = "Nova observação (opcional)";
    const note = document.createElement("textarea");
    note.placeholder = "Ex.: aguardando retorno do responsável";
    noteLabel.append(note);
    const saveButton = document.createElement("button");
    saveButton.className = "button button-primary";
    saveButton.type = "submit";
    saveButton.textContent = "Salvar acompanhamento";
    const formMessage = document.createElement("p");
    formMessage.className = "message";
    formMessage.setAttribute("role", "status");
    formMessage.setAttribute("aria-live", "polite");
    form.append(statusLabel, noteLabel, saveButton, formMessage);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        historyRecords = updateTreatment(window.localStorage, record.trackingNumber, status.value, note.value);
        showHistoryMessage("Acompanhamento salvo neste navegador.");
        renderHistory(record.trackingNumber);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        formMessage.textContent = `Não foi possível salvar: ${detail}`;
        formMessage.classList.toggle("error", true);
      }
    });

    const entriesTitle = document.createElement("h3");
    entriesTitle.textContent = "Alterações e observações";
    const entries = document.createElement("ol");
    entries.className = "history-entries";
    for (const entry of [...record.entries].reverse()) {
      const item = document.createElement("li");
      const when = new Date(entry.timestamp).toLocaleString("pt-BR");
      const action = entry.previousStatus === null
        ? `Adicionada à prévia como ${entry.status}`
        : entry.previousStatus === entry.status
          ? `Observação em ${entry.status}`
          : `${entry.previousStatus} → ${entry.status}`;
      item.textContent = `${when} — ${action}${entry.note ? `\n${entry.note}` : ""}`;
      entries.append(item);
    }
    content.append(form, entriesTitle, entries);
    card.append(heading, content);
    fragment.append(card);
  }
  if (records.length === 0) {
    const empty = document.createElement("p");
    empty.className = "table-note";
    empty.textContent = historyRecords.length
      ? "Nenhuma BR corresponde aos filtros."
      : "Nenhuma BR registrada. Cruze os arquivos para iniciar o acompanhamento.";
    fragment.append(empty);
  }
  historyList.replaceChildren(fragment);
}

function updateAnalyzeButton() {
  analyzeButton.disabled = !analystInput.files.length || !spxInput.files.length;
}

function setMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
}

function addSummaryCard(label, value) {
  const card = document.createElement("div");
  card.className = "summary-card";
  const cardLabel = document.createElement("span");
  cardLabel.className = "summary-label";
  cardLabel.textContent = label;
  const cardValue = document.createElement("span");
  cardValue.className = "summary-value";
  cardValue.textContent = value;
  card.append(cardLabel, cardValue);
  summary.append(card);
}

function renderSummary(data) {
  summary.replaceChildren();
  addSummaryCard("Na prévia", data.previewCount);
  addSummaryCard("No SPX", data.spxCount);
  addSummaryCard("Encontradas", data.matched);
  addSummaryCard("Sem correspondência", data.missing + data.spxOnly);
}

function renderTable(data, query = "") {
  const headerRow = document.createElement("tr");
  for (const header of data.headers) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = header;
    headerRow.append(cell);
  }
  tableHead.replaceChildren(headerRow);

  const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
  const visibleRows = normalizedQuery
    ? data.rows.filter((row) =>
        row.some((value) => String(value).toLocaleLowerCase("pt-BR").includes(normalizedQuery))
      )
    : data.rows;
  const fragment = document.createDocumentFragment();

  for (const row of visibleRows) {
    const tableRow = document.createElement("tr");
    for (const value of row) {
      const cell = document.createElement("td");
      cell.textContent = value;
      tableRow.append(cell);
    }
    fragment.append(tableRow);
  }

  if (visibleRows.length === 0) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = data.headers.length;
    cell.textContent = "Nenhuma mercadoria corresponde à busca.";
    row.append(cell);
    fragment.append(row);
  }
  tableBody.replaceChildren(fragment);
}

async function analyzeFiles({ scrollToResults = false } = {}) {
  const version = ++analysisVersion;
  const analystFile = analystInput.files[0];
  const spxFile = spxInput.files[0];
  if (!analystFile || !spxFile) {
    return;
  }
  analysisStarted = true;
  reconciliation = undefined;
  results.hidden = true;
  analyzeButton.disabled = true;
  setMessage("Lendo e cruzando os arquivos...");

  try {
    const [analystText, spxText] = await Promise.all([
      analystFile.text(),
      spxFile.text(),
    ]);
    if (version !== analysisVersion) {
      return;
    }
    const preview = parseCSV(analystText, "Prévia do analista");
    const spx = parseCSV(spxText, "Exportação do SPX");
    reconciliation = reconcile(preview, spx);
    try {
      const tnHeader = preview.headers.find((header) => header.toLocaleLowerCase("pt-BR") === "tn");
      historyRecords = addTrackingNumbers(window.localStorage, preview.rows.map((row) => row[tnHeader]));
      showHistoryMessage("Histórico disponível neste navegador.");
      renderHistory();
    } catch (error) {
      historyError(error);
    }
    renderSummary(reconciliation.summary);
    renderTable(reconciliation);
    results.hidden = false;
    searchInput.value = "";
    setMessage(
      `${reconciliation.summary.matched} de ${reconciliation.summary.previewCount} mercadorias da prévia encontradas no SPX. Nenhum Status foi filtrado.`
    );
    if (scrollToResults) {
      results.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (error) {
    if (version !== analysisVersion) {
      return;
    }
    reconciliation = undefined;
    results.hidden = true;
    setMessage(error instanceof Error ? error.message : "Não foi possível processar os arquivos.", true);
  } finally {
    if (version === analysisVersion) {
      updateAnalyzeButton();
    }
  }
}

function downloadCSV() {
  if (!reconciliation) {
    return;
  }
  const csv = `\uFEFF${serializeCSV(reconciliation.headers, reconciliation.rows)}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "STUCK_conciliacao.csv";
  link.click();
  URL.revokeObjectURL(url);
}

function clearFiles() {
  analysisVersion += 1;
  analysisStarted = false;
  analystInput.value = "";
  spxInput.value = "";
  searchInput.value = "";
  reconciliation = undefined;
  results.hidden = true;
  summary.replaceChildren();
  tableHead.replaceChildren();
  tableBody.replaceChildren();
  setMessage("Escolha os dois arquivos para começar.");
  updateAnalyzeButton();
}

function handleFileChange() {
  if (analysisStarted && analystInput.files.length && spxInput.files.length) {
    analyzeFiles();
  } else {
    analysisVersion += 1;
    reconciliation = undefined;
    results.hidden = true;
    updateAnalyzeButton();
    setMessage("Escolha os dois arquivos para começar.");
  }
}

analystInput.addEventListener("change", handleFileChange);
spxInput.addEventListener("change", handleFileChange);
analyzeButton.addEventListener("click", () => analyzeFiles({ scrollToResults: true }));
clearButton.addEventListener("click", clearFiles);
downloadButton.addEventListener("click", downloadCSV);
searchInput.addEventListener("input", () => {
  if (reconciliation) {
    renderTable(reconciliation, searchInput.value);
  }
});
historySearch.addEventListener("input", () => renderHistory());
historyFilter.addEventListener("change", () => renderHistory());

try {
  historyRecords = loadHistory(window.localStorage);
  renderHistory();
} catch (error) {
  historyError(error);
}
