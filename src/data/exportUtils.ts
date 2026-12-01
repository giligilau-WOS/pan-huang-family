import {
  CSV_HEADERS,
  VIRTUAL_ROOT_ID,
  type CsvHeaderKey,
  type FamilyBackupPayload,
  type FamilyMember,
  type Gender,
  type NewMemberDraft,
} from '../types/family';

const DEFAULT_FAMILY_NAME = '潘家家族祖譜';
const BACKUP_SCHEMA_VERSION = '1.0.0' as const;

/**
 * 匯出標準永續 JSON 備份字串（符合 FamilyBackupPayload v1.0.0 規格）。
 */
export function exportBackupJson(members: FamilyMember[]): string {
  const payload: FamilyBackupPayload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    familyName: DEFAULT_FAMILY_NAME,
    exportedAt: new Date().toISOString(),
    memberCount: members.length,
    headers: [...CSV_HEADERS],
    members,
  };
  return JSON.stringify(payload, null, 2);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function validateAndNormalizeMember(
  raw: unknown,
  index: number,
): FamilyMember {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`第 ${index + 1} 筆成員資料格式無效（必須為物件）`);
  }

  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string') {
    throw new Error(`第 ${index + 1} 筆成員缺少字串型別的 id 欄位`);
  }
  if (typeof obj.name !== 'string') {
    throw new Error(`成員「${obj.id || index + 1}」缺少字串型別的 name 欄位`);
  }
  if (typeof obj.generation !== 'number' || !Number.isFinite(obj.generation)) {
    throw new Error(`成員「${obj.id || obj.name}」的 generation 欄位必須為數字`);
  }
  if (!isStringArray(obj.parentIds)) {
    throw new Error(`成員「${obj.id || obj.name}」的 parentIds 必須為字串陣列`);
  }
  if (!isStringArray(obj.spouseIds)) {
    throw new Error(`成員「${obj.id || obj.name}」的 spouseIds 必須為字串陣列`);
  }
  if (typeof obj.isDeceased !== 'boolean') {
    throw new Error(`成員「${obj.id || obj.name}」的 isDeceased 必須為布林值`);
  }

  const rawGender = typeof obj.gender === 'string' ? obj.gender : '';
  const gender: Gender =
    rawGender === '男' || rawGender === '女' ? rawGender : '';

  const isVirtualRoot =
    typeof obj.isVirtualRoot === 'boolean'
      ? obj.isVirtualRoot
      : obj.id === VIRTUAL_ROOT_ID || obj.generation === 0;

  return {
    id: obj.id,
    name: obj.name,
    altName: typeof obj.altName === 'string' ? obj.altName : '',
    generation: obj.generation,
    branch: typeof obj.branch === 'string' ? obj.branch : '',
    parentIds: [...obj.parentIds],
    spouseIds: [...obj.spouseIds],
    isDeceased: obj.isDeceased,
    gender,
    birthYear: typeof obj.birthYear === 'string' ? obj.birthYear : '',
    photoFile: typeof obj.photoFile === 'string' ? obj.photoFile : '',
    bio: typeof obj.bio === 'string' ? obj.bio : '',
    note: typeof obj.note === 'string' ? obj.note : '',
    isVirtualRoot,
  };
}

/**
 * 解析並驗證永續 JSON 備份檔案文字，回傳強型別 `FamilyBackupPayload`。
 * 格式錯誤或版本不符時會拋出清楚可讀的中文錯誤訊息。
 */
export function parseBackupJson(text: string): FamilyBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`JSON 備份檔語法無效：${detail}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON 備份檔根層必須為物件格式');
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `不支援的備份檔結構版本「${String(obj.schemaVersion ?? '未指定')}」，僅支援 ${BACKUP_SCHEMA_VERSION}`,
    );
  }

  if (typeof obj.familyName !== 'string' || obj.familyName.trim() === '') {
    throw new Error('備份檔缺少有效的 familyName 欄位');
  }

  if (typeof obj.exportedAt !== 'string' || obj.exportedAt.trim() === '') {
    throw new Error('備份檔缺少有效的 exportedAt 時間戳記');
  }

  if (!isStringArray(obj.headers) || obj.headers.length === 0) {
    throw new Error('備份檔缺少有效的 headers 表頭陣列');
  }

  if (!Array.isArray(obj.members)) {
    throw new Error('備份檔缺少有效的 members 成員陣列');
  }

  const members = obj.members.map((item, idx) =>
    validateAndNormalizeMember(item, idx),
  );

  const memberCount =
    typeof obj.memberCount === 'number' && Number.isFinite(obj.memberCount)
      ? obj.memberCount
      : members.length;

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    familyName: obj.familyName,
    exportedAt: obj.exportedAt,
    memberCount,
    headers: obj.headers as CsvHeaderKey[],
    members,
  };
}

/**
 * RFC 4180 單欄跳脫：若欄位含逗號、雙引號或換行字元，以雙引號包覆並將內部 `"` 轉為 `""`。
 */
function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * 將 `FamilyMember[]` 無損匯出為嚴格 13 欄位表頭的 RFC 4180 標準 CSV 字串。
 */
export function exportMembersCsv(members: FamilyMember[]): string {
  const lines: string[] = [CSV_HEADERS.join(',')];

  for (const member of members) {
    const rowValues: string[] = [
      member.id,
      member.name,
      member.altName,
      String(member.generation),
      member.branch,
      member.parentIds.join(';'),
      member.spouseIds.join(';'),
      member.isDeceased ? '是' : '',
      member.gender,
      member.birthYear,
      member.photoFile,
      member.bio,
      member.note,
    ];

    lines.push(rowValues.map(escapeCsvField).join(','));
  }

  return lines.join('\r\n');
}

function sanitizeTsvCell(value: string): string {
  return value.replace(/\r\n|\r|\n/g, ' ').replace(/\t/g, ' ');
}

/**
 * 將新增／勘誤小幫手草稿轉換為嚴格 13 欄位的 Tab 分隔列（TSV），
 * 讓家族維護者直接複製貼上至 Google Sheets 下一列即可完成新增。
 */
export function memberDraftToTsvRow(draft: NewMemberDraft): string {
  const cells: string[] = [
    draft.id.trim(),
    draft.name.trim(),
    draft.altName.trim(),
    String(draft.generation),
    draft.branch.trim(),
    draft.parentIds
      .map((id) => id.trim())
      .filter(Boolean)
      .join(';'),
    draft.spouseIds
      .map((id) => id.trim())
      .filter(Boolean)
      .join(';'),
    draft.isDeceased ? '是' : '',
    draft.gender,
    draft.birthYear.trim(),
    draft.photoFile.trim(),
    draft.bio,
    draft.note,
  ];

  return cells.map(sanitizeTsvCell).join('\t');
}

/**
 * 掃描現有成員 ID（例如 P000 ~ P148），自動計算下一個遞增流水號（例如 P149）。
 */
export function getNextMemberId(members: FamilyMember[]): string {
  let maxNumber = 0;
  for (const member of members) {
    const match = /^P(\d+)$/i.exec(member.id.trim());
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxNumber) {
        maxNumber = num;
      }
    }
  }
  const nextNumber = maxNumber + 1;
  return `P${String(nextNumber).padStart(3, '0')}`;
}
