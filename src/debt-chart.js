import { dailyDebts, formatCents } from "./debts.js?v=13";

function text(tag, className, value) {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = value;
  return element;
}

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

function dateLabel(date) {
  return date.split("-").reverse().join("/");
}

export function renderDailyDebtChart(container, debts, period) {
  const tableWasOpen = container.querySelector(".daily-table-details")?.open ?? false;
  const { days, maximum, peaks } = dailyDebts(debts, period);
  const peak = text("p", "daily-peak", peaks.length
    ? `Maior total diário: ${formatCents(maximum)} em ${peaks.map((day) => dateLabel(day.date)).join(", ")}${peaks.length > 1 ? " (empate)" : ""}.`
    : "Nenhum débito registrado nesta quinzena.");
  const legend = document.createElement("div");
  legend.className = "daily-legend";
  for (const [label, type] of [["Débito Base", "base"], ["Débito Entregador", "courier"], ["Total diário", "total"], ["Maior total diário", "peak"]]) {
    legend.append(text("span", `daily-legend-item ${type}`, label));
  }

  const svg = svgElement("svg", { viewBox: "0 0 1000 300", "aria-hidden": "true", class: "daily-svg" });
  const left = 195;
  const right = 970;
  const top = 20;
  const bottom = 245;
  const x = (index) => left + index * (right - left) / (days.length - 1);
  const y = (value) => bottom - (maximum ? Number(value * 1000000n / maximum) / 1000000 : 0) * (bottom - top);
  const ticks = maximum > 0n && maximum < 4n ? Number(maximum) : 4;
  for (let tick = 0; tick <= ticks; tick += 1) {
    const value = maximum * BigInt(tick) / BigInt(ticks);
    const height = maximum > 0n ? y(value) : bottom - tick * (bottom - top) / ticks;
    svg.append(svgElement("line", { x1: left, y1: height, x2: right, y2: height, class: "daily-grid" }));
    const label = svgElement("text", { x: left - 12, y: height + 4, "text-anchor": "end", class: "daily-axis" });
    label.textContent = formatCents(value);
    if (label.textContent.length > 23) {
      label.setAttribute("textLength", "175");
      label.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    svg.append(label);
  }
  for (let index = 0; index < days.length; index += 1) {
    const day = days[index];
    if (maximum > 0n && day.total === maximum) {
      svg.append(svgElement("line", { x1: x(index), y1: top, x2: x(index), y2: bottom, class: "daily-peak-line" }));
    }
    const label = svgElement("text", { x: x(index), y: bottom + 22, "text-anchor": "middle", class: "daily-axis" });
    label.textContent = day.date.slice(8, 10);
    svg.append(label);
  }
  for (const type of ["base", "courier", "total"]) {
    const points = days.map((day, index) => `${x(index).toFixed(2)},${y(day[type]).toFixed(2)}`).join(" ");
    svg.append(svgElement("polyline", { points, class: `daily-line ${type}` }));
  }
  days.forEach((day, index) => {
    if (maximum > 0n && day.total === maximum) {
      svg.append(svgElement("circle", { cx: x(index), cy: y(day.total), r: 5, class: "daily-peak-dot" }));
    }
  });
  const axis = svgElement("text", { x: (left + right) / 2, y: 292, "text-anchor": "middle", class: "daily-axis" });
  axis.textContent = "Dia do mês";
  svg.append(axis);
  const scroller = document.createElement("div");
  scroller.className = "daily-chart-scroll";
  scroller.tabIndex = 0;
  scroller.setAttribute("aria-label", "Gráfico de débitos por dia; os valores exatos estão na tabela abaixo");
  scroller.append(svg);

  const details = document.createElement("details");
  details.className = "daily-table-details";
  details.open = tableWasOpen;
  details.append(text("summary", "", "Ver valores de cada dia"));
  const table = document.createElement("table");
  table.className = "daily-table";
  const caption = document.createElement("caption");
  caption.textContent = "Valores registrados por dia na quinzena selecionada";
  const head = document.createElement("thead");
  const header = document.createElement("tr");
  for (const label of ["Dia", "Débito Base", "Débito Entregador", "Total diário"]) {
    const cell = text("th", "", label);
    cell.scope = "col";
    header.append(cell);
  }
  head.append(header);
  const body = document.createElement("tbody");
  for (const day of days) {
    const row = document.createElement("tr");
    const date = text("th", "", dateLabel(day.date));
    date.scope = "row";
    row.append(date);
    for (const value of [day.base, day.courier, day.total]) row.append(text("td", "", formatCents(value)));
    body.append(row);
  }
  table.append(caption, head, body);
  const tableScroll = document.createElement("div");
  tableScroll.className = "daily-table-scroll";
  tableScroll.append(table);
  details.append(tableScroll);
  container.replaceChildren(...(maximum > 0n ? [peak, legend, scroller, details] : [peak, details]));
}
