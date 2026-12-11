import { parseCSV, previewTrackingNumbers, reconcile } from "./core.js";
import { loadHistory } from "./history.js";
import { COLORS, loadMerchandise, saveColor, saveImport } from "./merchandise.js";
import { initializeStorage, updateStorage } from "./storage.js";
import { displayValue, filterRecords, formatCurrency, getField, stationDays, summarize, trimBase, uniqueValues, visibleEntries } from "./analysis.js?v=4";
import { readCloud, updateCloud } from "./cloud.js";
import { supabase, LOCAL_MODE_KEY } from "./client.js";
import { avatarFallback, readAvatar, saveAvatar } from "./avatar.js";

export { supabase } from "./client.js";

const $ = (selector) => document.querySelector(selector);
const analystInput = $("#analyst-file");
const spxInput = $("#spx-file");
const copyBRsButton = $("#copy-brs-button");
const copyBRsMessage = $("#copy-brs-message");
const clearButton = $("#clear-button");
const message = $("#message");
const analysisSpinner = $("#analysis-spinner");
const historyMessage = $("#history-message");
const summary = $("#summary");
const tableHead = $("#table-head");
const tableBody = $("#table-body");
const searchInput = $("#search");
const selectionInfo = $("#selection-info");
const themeButton = $("#theme-button");
const themeIcon = $("#theme-button .i");
const themeLabel = $("#theme-button .label");
const previousPage = $("#previous-page");
const nextPage = $("#next-page");
const pageInfo = $("#page-info");
const merchandiseDialog = $("#merchandise-dialog");
const detailTitle = $("#detail-title");
const detailFields = $("#detail-fields");
const accountActive = $("#account-active");
const accountLocal = $("#account-local");
const accountMessage = $("#account-message");
const lastImport = $("#last-import");
const accountSignout = $("#account-signout");
const accountName = $("#account-name");
const accountNameInput = $("#account-name-input");
const accountNameSave = $("#account-name-save");
const profileMessage = $("#profile-message");
const avatarFile = $("#avatar-file");
const avatarImage = $("#avatar-image");
const avatarInitial = $("#avatar-initial");
const avatarMessage = $("#avatar-message");
const notification = $("#notification");
const notificationMessage = $("#notification-message");
const notificationIcon = $("#notification > .i");
let notificationTimer;
const filterFields = ["city", "courier", "spxStatus", "currentStation", "damage", "color"];
const filterControls = Object.fromEntries(filterFields.map((field) => [field, $(`#filter-${field}`)]));
const minDaysFilter = $("#filter-minDays");
const maxDaysFilter = $("#filter-maxDays");
const sortFilter = $("#filter-sort");
const selectedFilter = $("#filter-selected");
const selected = new Set();
const PAGE_SIZE = 100;
let records = [];
let database;
let currentPage = 0;
let analysisVersion = 0;
let analysisWaiting = false;
let previewVersion = 0;
let previewBRs = [];
let cloudUser = null;
let cloudReady = false;
let storageEpoch = 0;
let dataVersion = 0;
let refreshSequence = 0;
let writeQueue = Promise.resolve();
let pendingWrites = 0;
const failedWrites = new Set();
let cloudReadError = "";
let avatarURL = null;
let avatarSequence = 0;
let avatarBusy = false;

function dismissNotification() {
  clearTimeout(notificationTimer);
  notification.hidden = true;
  notificationMessage.textContent = "";
}

function notify(text, isError = false) {
  clearTimeout(notificationTimer);
  notification.classList.toggle("error", isError);
  notificationIcon.className = `i i-${isError ? "alert" : "check"}`;
  notification.hidden = false;
  notificationMessage.textContent = text;
  notificationTimer = setTimeout(dismissNotification, isError ? 9000 : 5000);
}

$("#notification-dismiss").addEventListener("click", dismissNotification);

function renderSyncStatus() {
  accountSignout.disabled = pendingWrites > 0 || !analysisSpinner.hidden || avatarBusy;
  let text;
  let error = false;
  if (pendingWrites) {
    text = cloudUser ? "Salvando no banco de dados..." : "Salvando neste navegador...";
  } else if (!analysisSpinner.hidden) {
    text = "Processando atualização...";
  } else if (failedWrites.size) {
    text = "Uma alteração não teve o salvamento confirmado. Confira o aviso e tente novamente.";
    error = true;
  } else if (cloudReadError) {
    text = `Não foi possível verificar a nuvem: ${cloudReadError}`;
    error = true;
  } else if (cloudUser) {
    text = cloudReady ? "Dados confirmados no banco de dados" : "Carregando histórico da conta...";
  } else {
    text = database ? "Salvo somente neste navegador" : "Histórico local indisponível";
    error = !database;
  }
  accountMessage.textContent = text;
  accountMessage.dataset.state = error ? "error" : "normal";
}

function updateLastImport() {
  const times = records.filter((record) => record.headers.includes("Resultado da conciliação"))
    .map((record) => Date.parse(record.updatedAt)).filter(Number.isFinite);
  lastImport.textContent = times.length
    ? `Última atualização dos arquivos: ${new Date(times.reduce((latest, time) => Math.max(latest, time))).toLocaleString("pt-BR")}`
    : "Última atualização dos arquivos: não identificada";
}

function setAccountUser(user) {
  cloudUser = user;
  const name = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name.trim() : "";
  accountName.textContent = name || user.email || "Conta";
  accountNameInput.value = name;
  $("#account-email").textContent = user.email || "";
  const fallback = avatarFallback(user);
  avatarInitial.textContent = fallback.initial;
  $("#account-avatar").style.backgroundColor = fallback.color;
}

function showAvatar(blob) {
  const previous = avatarURL;
  avatarURL = blob ? URL.createObjectURL(blob) : null;
  avatarImage.hidden = !avatarURL;
  avatarInitial.hidden = !!avatarURL;
  if (avatarURL) avatarImage.src = avatarURL;
  else avatarImage.removeAttribute("src");
  if (previous) URL.revokeObjectURL(previous);
}

async function refreshAvatar() {
  if (!cloudUser || avatarBusy) return;
  const user = cloudUser;
  const epoch = storageEpoch;
  const sequence = ++avatarSequence;
  try {
    const blob = await readAvatar(supabase, user.id);
    if (epoch !== storageEpoch || sequence !== avatarSequence) return;
    showAvatar(blob);
    setMessage(avatarMessage, "");
  } catch (error) {
    if (epoch === storageEpoch && sequence === avatarSequence) setMessage(avatarMessage, error.message, true);
  }
}

avatarImage.addEventListener("error", () => {
  showAvatar(null);
  setMessage(avatarMessage, "Não foi possível exibir a foto salva. Tente enviar outra imagem.", true);
});

avatarFile.addEventListener("change", async () => {
  const file = avatarFile.files[0];
  if (!file || !cloudUser || avatarBusy) return;
  const user = cloudUser;
  const epoch = storageEpoch;
  ++avatarSequence;
  avatarBusy = true;
  avatarFile.disabled = true;
  renderSyncStatus();
  setMessage(avatarMessage, "Salvando foto...");
  try {
    await saveAvatar(supabase, user.id, file);
    if (epoch !== storageEpoch) return;
    showAvatar(file);
    setMessage(avatarMessage, "Foto salva na conta.");
    notify("Foto de perfil atualizada.");
  } catch (error) {
    if (epoch === storageEpoch) {
      setMessage(avatarMessage, error.message, true);
      notify(error.message, true);
    }
  } finally {
    if (epoch === storageEpoch) {
      avatarBusy = false;
      avatarFile.disabled = false;
      avatarFile.value = "";
      renderSyncStatus();
    }
  }
});

function saveRecords(operation, key) {
  const epoch = storageEpoch;
  const user = cloudUser;
  dataVersion += 1;
  pendingWrites += 1;
  renderSyncStatus();
  const write = writeQueue.then(async () => {
    if (epoch !== storageEpoch) return null;
    if (user) {
      if (!cloudReady) throw new Error("O histórico da conta ainda não foi carregado.");
      return updateCloud(supabase, user.id, operation);
    }
    return updateStorage(database, operation);
  });
  writeQueue = write.catch(() => {});
  return write.then((result) => {
    if (epoch !== storageEpoch) return null;
    if (result !== null) {
      failedWrites.delete(key);
      cloudReadError = "";
    }
    return result;
  }, (error) => {
    if (epoch === storageEpoch) failedWrites.add(key);
    throw error;
  }).finally(() => {
    if (epoch === storageEpoch) {
      pendingWrites -= 1;
      renderSyncStatus();
    }
  });
}

function displayRecords(nextRecords, resetSelection = false) {
  records = nextRecords;
  if (resetSelection) {
    selected.clear();
    currentPage = 0;
  } else {
    const available = new Set(records.map((record) => record.trackingNumber));
    for (const trackingNumber of selected) if (!available.has(trackingNumber)) selected.delete(trackingNumber);
  }
  updateFilterOptions();
  renderTable();
}

async function refreshCloud() {
  if (!cloudUser) return;
  const user = cloudUser;
  const epoch = storageEpoch;
  const sequence = ++refreshSequence;
  try {
    await writeQueue;
    if (epoch !== storageEpoch || sequence !== refreshSequence) return;
    const version = dataVersion;
    const nextRecords = await readCloud(supabase, user.id);
    if (epoch !== storageEpoch || version !== dataVersion || sequence !== refreshSequence) return;
    cloudReady = true;
    cloudReadError = "";
    displayRecords(nextRecords);
    renderSyncStatus();
    if (analysisWaiting && analystInput.files.length && spxInput.files.length && previewBRs.length && !spxInput.disabled) analyzeFiles();
  } catch (error) {
    if (epoch === storageEpoch && sequence === refreshSequence) {
      cloudReadError = error.message;
      renderSyncStatus();
    }
  }
}

async function activateCloud(user) {
  if (cloudUser?.id === user.id) return;
  dismissNotification();
  storageEpoch += 1;
  avatarSequence += 1;
  avatarBusy = false;
  avatarFile.disabled = false;
  avatarFile.value = "";
  showAvatar(null);
  setMessage(avatarMessage, "");
  pendingWrites = 0;
  failedWrites.clear();
  cloudReadError = "";
  setAccountUser(user);
  cloudReady = false;
  clearFiles();
  displayRecords([], true);
  setMessage(historyMessage, "");
  accountLocal.hidden = true;
  accountActive.hidden = false;
  accountActive.open = false;
  setMessage(profileMessage, "");
  renderSyncStatus();
  refreshAvatar();
  await refreshCloud();
}

async function activateLocal() {
  dismissNotification();
  const epoch = ++storageEpoch;
  avatarSequence += 1;
  avatarBusy = false;
  avatarFile.disabled = false;
  avatarFile.value = "";
  showAvatar(null);
  pendingWrites = 0;
  failedWrites.clear();
  cloudReadError = "";
  cloudUser = null;
  cloudReady = false;
  clearFiles();
  accountActive.hidden = true;
  accountLocal.hidden = false;
  displayRecords([], true);
  setMessage(historyMessage, "");
  const localRecords = database ? await updateStorage(database, loadMerchandise) : [];
  if (epoch !== storageEpoch) return;
  displayRecords(localRecords);
  renderSyncStatus();
}

accountSignout.addEventListener("click", async () => {
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
    window.sessionStorage.removeItem(LOCAL_MODE_KEY);
    window.location.replace("./login.html");
  } catch (error) {
    setMessage(profileMessage, `Não foi possível sair: ${error.message}`, true);
  }
});
$("#account-name-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = accountNameInput.value.trim();
  if (!cloudUser || !name) {
    setMessage(profileMessage, "Informe seu nome.", true);
    return;
  }
  const epoch = storageEpoch;
  const userId = cloudUser.id;
  accountNameSave.disabled = true;
  setMessage(profileMessage, "Salvando nome...");
  try {
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: name } });
    if (error) throw error;
    if (epoch !== storageEpoch) return;
    if (!data.user || data.user.id !== userId) throw new Error("A conta retornada não corresponde à conta atual.");
    setAccountUser(data.user);
    setMessage(profileMessage, "Nome salvo.");
  } catch (error) {
    if (epoch === storageEpoch) setMessage(profileMessage, `Não foi possível salvar o nome: ${error.message}`, true);
  } finally {
    accountNameSave.disabled = false;
  }
});

supabase.auth.onAuthStateChange((event, session) => {
  if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "USER_UPDATED") {
    setTimeout(() => {
      if (event === "SIGNED_OUT" && cloudUser) {
        dismissNotification();
        storageEpoch += 1;
        avatarSequence += 1;
        showAvatar(null);
        cloudUser = null;
        displayRecords([], true);
        $("#dashboard").hidden = true;
        $("#dashboard-header").hidden = true;
        $("#startup-message").hidden = false;
        window.location.replace("./login.html");
      } else if (event === "SIGNED_IN" && session?.user && cloudUser?.id !== session.user.id &&
          window.sessionStorage.getItem(LOCAL_MODE_KEY) !== "1") {
        activateCloud(session.user).catch((error) => {
          cloudReadError = error.message;
          renderSyncStatus();
        });
      } else if (event === "USER_UPDATED" && session?.user?.id === cloudUser?.id) {
        setAccountUser(session.user);
      }
    }, 0);
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && cloudUser) {
    refreshCloud();
    refreshAvatar();
  }
});
window.setInterval(() => {
  if (document.visibilityState === "visible" && cloudUser) {
    refreshCloud();
    refreshAvatar();
  }
}, 60 * 60 * 1000);

function setAnalyzing(isAnalyzing) {
  analysisSpinner.hidden = !isAnalyzing;
  renderSyncStatus();
}

async function readPreviewBRs() {
  const version = ++previewVersion;
  const file = analystInput.files[0];
  analysisVersion += 1;
  setAnalyzing(false);
  spxInput.disabled = true;
  previewBRs = [];
  copyBRsButton.disabled = true;
  if (!file) {
    setMessage(copyBRsMessage, "Selecione a Base para copiar as BRs, uma por linha.");
    setMessage(message, "Selecione a Base primeiro para liberar a importação do SPX.");
    return;
  }
  setMessage(copyBRsMessage, "Lendo as BRs da Base...");
  setMessage(message, "Validando a Base...");
  try {
    const text = await file.text();
    if (version !== previewVersion) return;
    const numbers = previewTrackingNumbers(parseCSV(text, "Base"));
    if (!numbers.length) throw new Error("A Base não contém mercadorias.");
    previewBRs = numbers;
    copyBRsButton.disabled = false;
    spxInput.disabled = false;
    setMessage(copyBRsMessage, `${numbers.length} BRs prontas para copiar, uma por linha.`);
    handleFileChange();
  } catch (error) {
    if (version !== previewVersion) return;
    setMessage(copyBRsMessage, `Não foi possível ler as BRs: ${error.message}`, true);
    setMessage(message, "Corrija a Base antes de importar o SPX.", true);
    notify(`Não foi possível ler a Base: ${error.message}`, true);
  }
}

async function copyPreviewBRs() {
  if (!previewBRs.length) return;
  const version = previewVersion;
  const count = previewBRs.length;
  try {
    if (!navigator.clipboard?.writeText) throw new Error("A área de transferência não está disponível neste navegador.");
    await navigator.clipboard.writeText(previewBRs.join("\n"));
    if (version === previewVersion) {
      setMessage(copyBRsMessage, `${count} BRs copiadas. Cole-as no SPX.`);
      notify(`${count} BR${count === 1 ? "" : "s"} copiada${count === 1 ? "" : "s"}.`);
    }
  } catch (error) {
    if (version === previewVersion) {
      setMessage(copyBRsMessage, `Não foi possível copiar as BRs: ${error.message}`, true);
      notify(`Não foi possível copiar as BRs: ${error.message}`, true);
    }
  }
}

function showDetails(record) {
  detailTitle.textContent = `Mercadoria ${record.trackingNumber}`;
  const fragment = document.createDocumentFragment();
  visibleEntries(record).forEach(([header, text]) => {
    const item = document.createElement("div");
    const label = document.createElement("dt");
    const value = document.createElement("dd");
    label.textContent = header;
    value.textContent = text.trim() ? text : "Não informado";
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

function card(label, value, icon) {
  const element = document.createElement("div");
  element.className = "summary-card";
  const badge = document.createElement("span");
  badge.className = "card-icon";
  badge.setAttribute("aria-hidden", "true");
  const glyph = document.createElement("span");
  glyph.className = `i i-${icon}`;
  badge.append(glyph);
  const name = document.createElement("span");
  name.className = "summary-label";
  name.textContent = label;
  const number = document.createElement("strong");
  number.className = "summary-value";
  number.textContent = String(value);
  element.append(badge, name, number);
  return element;
}

function renderSummary(filtered, now) {
  const analysis = summarize(filtered, now);
  summary.replaceChildren(
    card("Mercadorias filtradas", analysis.count, "package"),
    card("Valor total", analysis.totalValue, "dollar"),
    card("Média de dias na estação", analysis.averageDays, "clock"),
    card("Na estação há 7+ dias", analysis.overSevenDays, "alert"),
    card("Com avaria", analysis.damaged, "alert"),
    card("Encontradas no SPX", analysis.matchedSPX, "check"),
  );
}

function updateFilterOptions() {
  const fields = {
    city: "city",
    courier: "courier",
    spxStatus: "spxStatus",
    currentStation: "currentStation",
    damage: "damage",
  };
  for (const [controlName, recordField] of Object.entries(fields)) {
    const control = filterControls[controlName];
    const selectedValue = control.value;
    const placeholder = control.options[0]?.textContent || "Todos";
    control.replaceChildren();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = placeholder;
    control.append(all);
    for (const value of uniqueValues(records, recordField)) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = displayValue(value);
      control.append(option);
    }
    if (records.some((record) => displayValue(getField(record, recordField)) === "Não informado")) {
      const missing = document.createElement("option");
      missing.value = "__missing__";
      missing.textContent = "Não informado";
      control.append(missing);
    }
    control.value = [...control.options].some((option) => option.value === selectedValue) ? selectedValue : "";
  }
  const colorControl = filterControls.color;
  const selectedColor = colorControl.value;
  colorControl.replaceChildren();
  const allColors = document.createElement("option");
  allColors.value = "";
  allColors.textContent = "Todas";
  colorControl.append(allColors);
  for (const [value, label] of Object.entries(COLORS)) {
    if (!value) continue;
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    colorControl.append(option);
  }
  colorControl.value = [...colorControl.options].some((option) => option.value === selectedColor) ? selectedColor : "";
}

function currentFilters() {
  return {
    query: searchInput.value,
    minDays: minDaysFilter.value,
    maxDays: maxDaysFilter.value,
    sort: sortFilter.value,
    selectedOnly: selectedFilter.checked,
    selected,
    ...Object.fromEntries(filterFields.map((field) => [field, filterControls[field].value])),
  };
}

function renderTable() {
  updateLastImport();
  const now = new Date();
  const filtered = filterRecords(records, { ...currentFilters(), now });
  renderSummary(filtered, now);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  currentPage = Math.min(currentPage, pageCount - 1);
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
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
  const columns = [
    ["city", "Cidade"],
    ["courier", "Entregador"],
    ["spxStatus", "Status SPX"],
    ["stationDays", "Dias na estação"],
    ["value", "Valor"],
    ["damage", "Avaria"],
    ["holdReason", "Motivo / observação SPX"],
    ["currentStation", "Estação atual"],
    ["currentStationReceived", "Entrada na estação"],
    ["holdCount", "Vezes em espera"],
    ["attempts", "Tentativas de entrega"],
    ["orderSN", "Shopee Order SN"],
    ["receivedTime", "Recebido no SPX"],
    ["slaTarget", "Data-limite SLA"],
    ["timeToSla", "Tempo para SLA"],
    ["returnDestination", "Destino da devolução"],
    ["pickupStation", "Estação de coleta"],
  ];
  for (const name of ["BR", "Cor", ...columns.map(([, label]) => label), "Detalhes"]) {
    const cell = document.createElement("th");
    if (name === "BR") cell.className = "sticky-br";
    cell.scope = "col";
    cell.textContent = name;
    headerRow.append(cell);
  }
  tableHead.replaceChildren(headerRow);
  const fragment = document.createDocumentFragment();
  visible.forEach((record) => {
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
    detailButton.textContent = "Detalhes";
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
      const epoch = storageEpoch;
      try {
        const saved = await saveRecords((storage) => saveColor(storage, record.trackingNumber, color.value), `color:${record.trackingNumber}`);
        if (!saved) return;
        records = saved;
        setMessage(historyMessage, cloudUser ? "Cor salva na nuvem." : "Cor salva neste navegador.");
        notify("Cor salva.");
        renderTable();
      } catch (error) {
        if (epoch !== storageEpoch) return;
        color.value = record.color;
        setMessage(historyMessage, `Não foi possível salvar a cor: ${error.message}`, true);
        notify(`Não foi possível salvar a cor: ${error.message}`, true);
      } finally {
        color.disabled = false;
      }
    });
    colorCell.append(color);
    row.append(colorCell);
    for (const [field] of columns) {
      const cell = document.createElement("td");
      const days = field === "stationDays" ? stationDays(record, now) : null;
      const value = field === "stationDays"
        ? (days === null ? "Não informado" : String(days))
        : displayValue(getField(record, field));
      const text = field === "value" && value !== "Não informado" ? formatCurrency(value) : value;
      if (field === "spxStatus" && value !== "Não informado") {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = text;
        cell.append(chip);
      } else {
        cell.textContent = text;
      }
      if (field === "stationDays" || field === "value") cell.className = "numeric";
      cell.title = text;
      row.append(cell);
    }
    const detailsCell = document.createElement("td");
    const detailsButton = document.createElement("button");
    detailsButton.type = "button";
    detailsButton.className = "detail-button";
    detailsButton.textContent = "Ver todos";
    detailsButton.setAttribute("aria-label", `Ver todas as informações de ${record.trackingNumber}`);
    detailsButton.addEventListener("click", () => showDetails(record));
    detailsCell.append(detailsButton);
    row.append(detailsCell);
    fragment.append(row);
  });
  if (!visible.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = columns.length + 4;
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
  $("#reset-filters").disabled = !searchInput.value && filterFields.every((field) => !filterControls[field].value) &&
    !minDaysFilter.value && !maxDaysFilter.value && !selectedFilter.checked && sortFilter.value === "days";
}

async function analyzeFiles() {
  const version = ++analysisVersion;
  const analystFile = analystInput.files[0];
  const spxFile = spxInput.files[0];
  if (!analystFile || !spxFile || !previewBRs.length || spxInput.disabled) return;
  if (cloudUser ? !cloudReady : !database) {
    analysisWaiting = true;
    setMessage(message, "O histórico ainda não está disponível. Os arquivos serão cruzados assim que ele carregar.");
    return;
  }
  analysisWaiting = false;
  setAnalyzing(true);
  setMessage(message, "Lendo e cruzando os arquivos...");
  try {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (version !== analysisVersion) return;
    const [analystText, spxText] = await Promise.all([analystFile.text(), spxFile.text()]);
    if (version !== analysisVersion) return;
    const preview = trimBase(parseCSV(analystText, "Base"));
    const spx = parseCSV(spxText, "Exportação do SPX");
    const result = reconcile(preview, spx);
    const trackingIndex = 1 + preview.headers.findIndex((header) => header.toLocaleLowerCase("pt-BR") === "tn");
    const saved = await saveRecords((storage) => {
      if (version !== analysisVersion) return null;
      return saveImport(storage, result, trackingIndex);
    }, "import");
    if (version !== analysisVersion || !saved) return;
    records = saved;
    updateFilterOptions();
    currentPage = 0;
    renderTable();
    setMessage(historyMessage, cloudUser ? "Histórico atualizado e salvo na nuvem." : "Histórico atualizado e salvo neste navegador.");
    setMessage(message, `${result.summary.matched} de ${result.summary.previewCount} BRs da Base encontradas no SPX.`);
    notify(`Cruzamento concluído: ${result.summary.matched} de ${result.summary.previewCount} BRs encontradas no SPX.`);
  } catch (error) {
    if (version !== analysisVersion) return;
    failedWrites.add("import");
    setMessage(message, `Não foi possível atualizar o histórico: ${error.message}`, true);
    notify(`Não foi possível atualizar o histórico: ${error.message}`, true);
  } finally {
    if (version === analysisVersion) setAnalyzing(false);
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

function clearFiles() {
  analysisVersion += 1;
  analysisWaiting = false;
  setAnalyzing(false);
  analystInput.value = "";
  spxInput.value = "";
  spxInput.disabled = true;
  previewVersion += 1;
  previewBRs = [];
  copyBRsButton.disabled = true;
  setMessage(copyBRsMessage, "Selecione a Base para copiar as BRs, uma por linha.");
  setMessage(message, "Arquivos removidos. O histórico permanece salvo.");
}

function handleFileChange() {
  if (previewBRs.length && !spxInput.disabled && analystInput.files.length && spxInput.files.length) {
    analyzeFiles();
  } else {
    analysisVersion += 1;
    setAnalyzing(false);
    setMessage(message, analystInput.files.length || spxInput.files.length
      ? "Falta um arquivo: o cruzamento começa assim que a Base e o SPX estiverem selecionados."
      : "Selecione a Base primeiro para liberar a importação do SPX.");
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark";
  themeIcon.className = dark ? "i i-sun" : "i i-moon";
  themeLabel.textContent = dark ? "Modo claro" : "Modo escuro";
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
analystInput.addEventListener("change", readPreviewBRs);
spxInput.addEventListener("change", handleFileChange);
copyBRsButton.addEventListener("click", copyPreviewBRs);
clearButton.addEventListener("click", clearFiles);
searchInput.addEventListener("input", () => { currentPage = 0; renderTable(); });
for (const control of [...Object.values(filterControls), minDaysFilter, maxDaysFilter, sortFilter, selectedFilter]) {
  control.addEventListener("change", () => { currentPage = 0; renderTable(); });
}
$("#reset-filters").addEventListener("click", () => {
  searchInput.value = "";
  for (const control of Object.values(filterControls)) control.value = "";
  minDaysFilter.value = "";
  maxDaysFilter.value = "";
  sortFilter.value = "days";
  selectedFilter.checked = false;
  currentPage = 0;
  renderTable();
});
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
  let storedTheme;
  try {
    storedTheme = window.localStorage.getItem("stuck-theme");
  } catch (error) {
    setMessage(historyMessage, `Não foi possível ler o tema salvo: ${error.message}`, true);
  }
  applyTheme(storedTheme === "dark" ? "dark" : "light");
  updateFilterOptions();
  renderTable();
  const localReady = (async () => {
    try {
      const initialized = await initializeStorage(window.indexedDB, window.localStorage);
      database = initialized.db;
      try {
        $("#legacy-notice").hidden = loadHistory(window.localStorage).length === 0;
      } catch (error) {
        setMessage(historyMessage, `Não foi possível ler os registros antigos de tratamento: ${error.message}`, true);
      }
      return initialized.records;
    } catch (error) {
      setMessage(historyMessage, `Não foi possível carregar o histórico local: ${error.message}`, true);
      return null;
    }
  })();
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (window.sessionStorage.getItem(LOCAL_MODE_KEY) === "1") {
      $("#dashboard").hidden = false;
      $("#dashboard-header").hidden = false;
      $("#startup-message").hidden = true;
      const epoch = storageEpoch;
      const localRecords = await localReady;
      if (epoch !== storageEpoch) return;
      if (localRecords) displayRecords(localRecords);
      accountLocal.hidden = false;
      renderSyncStatus();
      analystInput.disabled = !database;
    } else if (data.session?.user) {
      $("#dashboard").hidden = false;
      $("#dashboard-header").hidden = false;
      $("#startup-message").hidden = true;
      await activateCloud(data.session.user);
      analystInput.disabled = false;
    } else {
      window.location.replace("./login.html");
    }
  } catch (error) {
    $("#startup-status").textContent = `Não foi possível verificar a sessão: ${error.message}`;
  }
  if (database && previewBRs.length && !spxInput.disabled && analystInput.files.length && spxInput.files.length) analyzeFiles();
}
initialize();
