import * as XLSX from "xlsx";

export type ParsedAudienceRow = {
  email: string;
  displayName: string;
  rowNumber: number;
};

export type SpreadsheetParseResult = {
  rows: ParsedAudienceRow[];
  headers: string[];
  skipped: number;
  filename: string;
};

const EMAIL_HEADER = /^(e-?mail|email address|client email)$/i;
const NAME_HEADER = /^(name|full name|contact|client|company)$/i;

function normalizeHeader(cell: unknown): string {
  return String(cell ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

function rowsFromSheet(sheet: XLSX.WorkSheet): string[][] {
  const grid = XLSX.utils.sheet_to_json<(string | number | null)[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
  }) as unknown[][];
  return grid.map((row) => row.map((cell) => String(cell ?? "").trim()));
}

function findColumnIndex(headers: string[], pattern: RegExp): number {
  return headers.findIndex((header) => pattern.test(header.trim()));
}

function parseGrid(
  grid: string[][],
  filename: string,
): SpreadsheetParseResult {
  if (grid.length === 0) {
    return { rows: [], headers: [], skipped: 0, filename };
  }

  const headerRow = grid[0].map(normalizeHeader);
  let emailIdx = findColumnIndex(headerRow, EMAIL_HEADER);
  let nameIdx = findColumnIndex(headerRow, NAME_HEADER);

  let dataStart = 1;
  if (emailIdx < 0 && grid.length > 1) {
    const first = grid[0];
    if (first.some((cell) => /@/.test(cell))) {
      emailIdx = first.findIndex((cell) => /@/.test(cell));
      nameIdx = first.findIndex((cell, i) => i !== emailIdx && cell && !/@/.test(cell));
      dataStart = 0;
    }
  }

  if (emailIdx < 0) {
    throw new Error(
      "Could not find an Email column. Use a header such as Email or include addresses in the first row.",
    );
  }

  const rows: ParsedAudienceRow[] = [];
  let skipped = 0;
  const seen = new Set<string>();

  for (let i = dataStart; i < grid.length; i++) {
    const line = grid[i];
    const rawEmail = (line[emailIdx] ?? "").trim();
    if (!rawEmail) {
      skipped += 1;
      continue;
    }
    if (!/@/.test(rawEmail)) {
      skipped += 1;
      continue;
    }
    const email = rawEmail.toLowerCase();
    if (seen.has(email)) {
      skipped += 1;
      continue;
    }
    seen.add(email);
    const displayName =
      nameIdx >= 0 ? (line[nameIdx] ?? "").trim() : rawEmail.split("@")[0] ?? "";
    rows.push({
      email,
      displayName,
      rowNumber: i + 1,
    });
  }

  return { rows, headers: headerRow, skipped, filename };
}

export function parseAudienceUpload(
  bytes: ArrayBuffer,
  filename: string,
): SpreadsheetParseResult {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
    const grid = text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => {
        const cells: string[] = [];
        let current = "";
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (inQuotes) {
            if (ch === '"' && line[i + 1] === '"') {
              current += '"';
              i += 1;
            } else if (ch === '"') {
              inQuotes = false;
            } else {
              current += ch;
            }
          } else if (ch === '"') {
            inQuotes = true;
          } else if (ch === ",") {
            cells.push(current.trim());
            current = "";
          } else {
            current += ch;
          }
        }
        cells.push(current.trim());
        return cells;
      });
    return parseGrid(grid, filename);
  }

  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const workbook = XLSX.read(bytes, { type: "array" });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      throw new Error("The workbook has no sheets.");
    }
    const grid = rowsFromSheet(workbook.Sheets[sheetName]);
    return parseGrid(grid, filename);
  }

  throw new Error("Upload a .csv, .xlsx, or .xls file.");
}