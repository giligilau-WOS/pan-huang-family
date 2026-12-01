import {
  CSV_HEADERS,
  VIRTUAL_ROOT_ID,
  type CsvHeaderKey,
  type FamilyMember,
  type Gender,
  type RawFamilyCsvRow,
} from '../types/family';

/**
 * 嚴格遵守 RFC 4180 的 CSV 字元狀態機解析器。
 * 支援：
 * - UTF-8 BOM (\uFEFF) 自動剝除
 * - CRLF (\r\n)、LF (\n)、CR (\r) 換行符
 * - 雙引號包覆欄位內的逗號、換行、方括號（例如 `","` 與 `"],["`）
 * - 雙引號逸出（`""` -> `"`）
 */
export function parseCsvMatrix(csvText: string): string[][] {
  if (!csvText) {
    return [];
  }

  const text = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let fieldStarted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
      fieldStarted = false;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && i + 1 < text.length && text[i + 1] === '\n') {
        i++;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      fieldStarted = false;
    } else {
      currentField += ch;
      fieldStarted = true;
    }
  }

  // 收尾最後一列（若非檔尾純換行後之空列）
  if (fieldStarted || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

/**
 * 將原始 CSV 文字解析為嚴格對應 13 欄位表頭的 `RawFamilyCsvRow[]`。
 * 若缺少必要表頭欄位（例如讀取到 HTML 錯誤頁或損毀檔案），會拋出錯誤以便雙軌載入器退回本地備份。
 */
export function parseCsvRows(csvText: string): RawFamilyCsvRow[] {
  const matrix = parseCsvMatrix(csvText).filter((row) =>
    row.some((cell) => cell.trim() !== ''),
  );

  if (matrix.length === 0) {
    throw new Error('CSV 內容為空，無法解析表頭');
  }

  const headerRow = matrix[0].map((cell) => cell.replace(/^\uFEFF/, '').trim());
  const headerIndexMap = new Map<string, number>();
  headerRow.forEach((header, idx) => {
    if (!headerIndexMap.has(header)) {
      headerIndexMap.set(header, idx);
    }
  });

  const missingHeaders = CSV_HEADERS.filter((key) => !headerIndexMap.has(key));
  if (missingHeaders.length > 0) {
    throw new Error(
      `CSV 表頭格式不符，缺少必要欄位：${missingHeaders.join('、')}`,
    );
  }

  const result: RawFamilyCsvRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (rawRow.every((cell) => cell.trim() === '')) {
      continue;
    }

    const record = {} as RawFamilyCsvRow;
    for (const key of CSV_HEADERS) {
      const colIdx = headerIndexMap.get(key) as number;
      record[key as CsvHeaderKey] = rawRow[colIdx] ?? '';
    }
    result.push(record);
  }

  return result;
}

/**
 * 以半形 `;` 或全形 `；` 拆分 ID 清單，移除空白並保持原順序去重。
 */
function parseIdList(raw: string | undefined): string[] {
  if (!raw) {
    return [];
  }
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const token of raw.split(/[;；]/)) {
    const cleaned = token.trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      ids.push(cleaned);
    }
  }
  return ids;
}

function normalizeGender(raw: string | undefined): Gender {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '男' || trimmed === '女') {
    return trimmed;
  }
  return '';
}

function parseGeneration(raw: string | undefined): {
  generation: number;
  isExplicitZero: boolean;
} {
  const trimmed = (raw ?? '').trim();
  if (trimmed === '') {
    return { generation: 0, isExplicitZero: false };
  }
  const parsed = Number(trimmed);
  if (Number.isInteger(parsed)) {
    return { generation: parsed, isExplicitZero: parsed === 0 };
  }
  return { generation: 0, isExplicitZero: false };
}

/**
 * 將 `RawFamilyCsvRow[]` 標準化為 `FamilyMember[]`。
 */
export function normalizeMembers(rows: RawFamilyCsvRow[]): FamilyMember[] {
  return rows.map((row) => {
    const id = (row['id'] ?? '').trim();
    const name = (row['姓名'] ?? '').trim();
    const altName = (row['原名或別名'] ?? '').trim();
    const { generation, isExplicitZero } = parseGeneration(row['世代']);
    const branch = (row['所屬支系'] ?? '').trim();
    const parentIds = parseIdList(row['父母id']);
    const spouseIds = parseIdList(row['配偶id']);
    const isDeceased = (row['已歿'] ?? '').trim() === '是';
    const gender = normalizeGender(row['性別']);
    const birthYear = (row['出生年'] ?? '').trim();
    const photoFile = (row['照片檔名'] ?? '').trim();
    const bio = row['生平簡介'] ?? '';
    const note = row['備註'] ?? '';
    const isVirtualRoot = id === VIRTUAL_ROOT_ID || isExplicitZero;

    return {
      id,
      name,
      altName,
      generation,
      branch,
      parentIds,
      spouseIds,
      isDeceased,
      gender,
      birthYear,
      photoFile,
      bio,
      note,
      isVirtualRoot,
    };
  });
}
