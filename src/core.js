import { isTrackedSpxHeader } from "./analysis.js?v=6";

const DELIMITERS = [",", ";", "\t"];

function firstRecordSeparatorCounts(text) {
  const counts = new Map(DELIMITERS.map((delimiter) => [delimiter, 0]));
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === '"') {
      if (inQuotes && text[index + 1] === '"') {
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && (character === "\n" || character === "\r")) {
      break;
    } else if (!inQuotes && counts.has(character)) {
      counts.set(character, counts.get(character) + 1);
    }
  }

  return counts;
}

function detectDelimiter(text) {
  const counts = firstRecordSeparatorCounts(text);
  return DELIMITERS.reduce((best, delimiter) =>
    counts.get(delimiter) > counts.get(best) ? delimiter : best
  , DELIMITERS[0]);
}

function parseRecords(text, delimiter) {
  const records = [];
  let record = [];
  let field = "";
  let inQuotes = false;
  let afterQuote = false;
  let atFieldStart = true;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (character === '"') {
      if (inQuotes && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (inQuotes) {
        inQuotes = false;
        afterQuote = true;
      } else if (atFieldStart && !afterQuote) {
        inQuotes = true;
        atFieldStart = false;
      } else {
        throw new Error(`O CSV contém aspas inesperadas no registro ${records.length + 1}.`);
      }
    } else if (!inQuotes && character === delimiter) {
      record.push(field);
      field = "";
      atFieldStart = true;
      afterQuote = false;
    } else if (!inQuotes && (character === "\n" || character === "\r")) {
      record.push(field);
      records.push(record);
      record = [];
      field = "";
      atFieldStart = true;
      afterQuote = false;
      if (character === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
    } else {
      if (afterQuote) {
        throw new Error(`O CSV contém caracteres após aspas no registro ${records.length + 1}.`);
      }
      field += character;
      atFieldStart = false;
    }
  }

  if (inQuotes) {
    throw new Error("O CSV contém um campo com aspas não fechadas.");
  }

  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  return records;
}

function normalizedHeader(value) {
  return value.trim().toLocaleLowerCase("pt-BR");
}

export function parseCSV(text, fileLabel) {
  const content = text.replace(/^\uFEFF/, "");
  const records = parseRecords(content, detectDelimiter(content));
  const firstRecord = records.shift();

  if (!firstRecord || firstRecord.every((value) => !value.trim())) {
    throw new Error(`${fileLabel}: o arquivo está vazio ou sem cabeçalho.`);
  }

  const headers = firstRecord.map((value) => value.trim());
  const seenHeaders = new Set();
  for (const header of headers) {
    const normalized = normalizedHeader(header);
    if (!normalized) {
      throw new Error(`${fileLabel}: há uma coluna sem nome no cabeçalho.`);
    }
    if (seenHeaders.has(normalized)) {
      throw new Error(`${fileLabel}: o cabeçalho "${header}" aparece mais de uma vez.`);
    }
    seenHeaders.add(normalized);
  }

  const rows = [];
  for (let index = 0; index < records.length; index += 1) {
    const values = records[index];
    if (values.every((value) => !value.trim())) {
      continue;
    }
    if (values.length !== headers.length) {
      throw new Error(
        `${fileLabel}: registro ${index + 2} tem ${values.length} campos; esperava ${headers.length}.`
      );
    }
    rows.push(Object.fromEntries(headers.map((header, column) => [header, values[column]])));
  }

  return { headers, rows };
}

function findHeader(headers, expected) {
  const expectedHeader = normalizedHeader(expected);
  return headers.find((header) => normalizedHeader(header) === expectedHeader);
}

function trackingKey(value) {
  return value.trim().toLocaleUpperCase("pt-BR");
}

function indexByTrackingNumber(rows, header, label) {
  const index = new Map();
  for (let rowNumber = 0; rowNumber < rows.length; rowNumber += 1) {
    const key = trackingKey(rows[rowNumber][header] ?? "");
    if (!key) {
      throw new Error(`${label}: a coluna "${header}" está vazia no registro ${rowNumber + 2}.`);
    }
    if (index.has(key)) {
      throw new Error(`${label}: a TN "${key}" aparece mais de uma vez; o cruzamento seria ambíguo.`);
    }
    index.set(key, rows[rowNumber]);
  }
  return index;
}

export function previewTrackingNumbers(preview) {
  const header = findHeader(preview.headers, "TN");
  if (!header) {
    throw new Error('Base: não encontrei a coluna obrigatória "TN".');
  }
  indexByTrackingNumber(preview.rows, header, "Base");
  return preview.rows.map((row) => row[header].trim());
}

export function reconcile(preview, spx) {
  const previewTN = findHeader(preview.headers, "TN");
  const spxTN = findHeader(spx.headers, "SLS Tracking Number");

  if (!previewTN) {
    throw new Error('Base: não encontrei a coluna obrigatória "TN".');
  }
  if (!spxTN) {
    throw new Error('Exportação do SPX: não encontrei a coluna obrigatória "SLS Tracking Number".');
  }

  const previewIndex = indexByTrackingNumber(preview.rows, previewTN, "Base");
  const spxIndex = indexByTrackingNumber(spx.rows, spxTN, "Exportação do SPX");
  const retainedSpxHeaders = spx.headers.filter(isTrackedSpxHeader);
  const headers = [
    "Resultado da conciliação",
    ...preview.headers,
    ...retainedSpxHeaders.map((header) => `SPX: ${header}`),
  ];
  let matched = 0;

  const rows = preview.rows.map((previewRow) => {
    const key = trackingKey(previewRow[previewTN]);
    const spxRow = spxIndex.get(key);
    if (spxRow) {
      matched += 1;
    }
    return [
      spxRow ? "Encontrada no SPX" : "Não encontrada no SPX",
      ...preview.headers.map((header) => previewRow[header] ?? ""),
      ...retainedSpxHeaders.map((header) => spxRow?.[header] ?? ""),
    ];
  });

  const previewKeys = new Set(previewIndex.keys());
  const spxOnly = [...spxIndex.keys()].filter((key) => !previewKeys.has(key)).length;

  return {
    headers,
    rows,
    summary: {
      previewCount: preview.rows.length,
      spxCount: spx.rows.length,
      matched,
      missing: preview.rows.length - matched,
      spxOnly,
    },
  };
}

export function serializeCSV(headers, rows) {
  const escape = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [headers, ...rows].map((row) => row.map(escape).join(",")).join("\r\n");
}
