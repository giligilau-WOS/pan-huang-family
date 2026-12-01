/**
 * 潘家家譜網頁資料庫 — 核心型別契約（階段一鎖定）
 * 對應 Google Sheets「家族成員清單」13 欄位標準表頭。
 * 各協作 Worker 請直接引用此檔案，切勿自行複製或修改欄位定義。
 */

/** 嚴格對應試算表與 CSV 的 13 個欄位表頭（順序不可更動） */
export const CSV_HEADERS = [
  'id',
  '姓名',
  '原名或別名',
  '世代',
  '所屬支系',
  '父母id',
  '配偶id',
  '已歿',
  '性別',
  '出生年',
  '照片檔名',
  '生平簡介',
  '備註',
] as const;

export type CsvHeaderKey = (typeof CSV_HEADERS)[number];

/** 原始 CSV 單列物件結構 */
export type RawFamilyCsvRow = Record<CsvHeaderKey, string>;

/** 系統預留根節點 ID */
export const VIRTUAL_ROOT_ID = 'P000' as const;

/** 已知支系名稱（保留 string 擴充性以支援未來家族新增支系） */
export const KNOWN_BRANCHES = [
  '潘家主幹',
  '潘進財支系',
  '潘春花支系',
  '黃榮造陳美女支系',
  '潘春桃支系',
  '潘春菊支系',
  '潘春蓮支系',
] as const;

/** 前台篩選列預設顯示順序（不含虛擬根節點分組「潘家主幹」） */
export const DISPLAY_BRANCH_ORDER = [
  '潘進財支系',
  '潘春花支系',
  '黃榮造陳美女支系',
  '潘春桃支系',
  '潘春菊支系',
  '潘春蓮支系',
] as const;

export type KnownBranchName = (typeof KNOWN_BRANCHES)[number];
export type BranchName = KnownBranchName | (string & {});

/** 世代層級：0 為系統預留先祖根節點，1–4 為現行四代（允許未來擴充至 5+） */
export type GenerationLevel = 0 | 1 | 2 | 3 | 4 | number;

/** 性別（未填寫時為空字串） */
export type Gender = '男' | '女' | '';

/** 全站視覺主題 */
export type ThemeMode = 'paper' | 'projection';

/** 主導覽視圖 */
export type AppView = 'tree' | 'showcase' | 'admin';

/** 資料來源狀態 */
export type DataSourceKind = 'google-sheets' | 'local-backup' | 'imported-json';

/**
 * 標準化後的家族成員資料模型（由 @data-architect 解析 RawFamilyCsvRow 產出）
 */
export interface FamilyMember {
  /** 唯一編號，例如 P000、P001 ~ P148 */
  id: string;
  /** 純中文姓名（不含「(歿)」字樣） */
  name: string;
  /** 族語羅馬拼音或別名，例如 Selep、Ljavaus kaluvung */
  altName: string;
  /** 世代數字（0 代表系統預留根節點，1–4 代表第 1 至第 4 代） */
  generation: GenerationLevel;
  /** 所屬支系名稱 */
  branch: BranchName;
  /** 父母 ID 陣列（由分號 ';' 拆分；根節點或配偶嫁娶入籍者為空陣列） */
  parentIds: string[];
  /** 配偶 ID 陣列（雙向互填，保留陣列以相容多段婚姻） */
  spouseIds: string[];
  /** 是否已歿（對應 CSV「已歿」欄 === '是'） */
  isDeceased: boolean;
  /** 性別 */
  gender: Gender;
  /** 西元出生年（四碼字串，例如 "1985"，未知則為空字串） */
  birthYear: string;
  /** 對應 public/assets/photos/ 內的英數檔名，例如 "P021.jpg" */
  photoFile: string;
  /** 生平簡介（供詳情頁與聚會動態展示頁輪播使用） */
  bio: string;
  /** 維護備註（例如獨立支系說明） */
  note: string;
  /** 是否為系統預留根節點（id === 'P000' 或 generation === 0） */
  isVirtualRoot: boolean;
}

/**
 * 族譜樹渲染用的「家庭節點單元」（單身或夫妻並排為一組）
 * 用於消除夫妻雙向指標在樹狀佈局中的重複計算
 */
export interface FamilyUnitNode {
  /** 單元唯一識別碼（通常為主成員 ID，例如 "unit-P001"） */
  unitId: string;
  /** 該單元內的主成員（血親或該支系代表） */
  primaryId: string;
  /** 並排顯示的配偶 ID 清單 */
  spouseIds: string[];
  /** 所屬父層單元 ID（根單元為 null） */
  parentUnitId: string | null;
  /** 子層單元 ID 清單（依原始順序排列） */
  childUnitIds: string[];
  /** 該單元世代 */
  generation: GenerationLevel;
  /** 該單元所屬支系 */
  branch: BranchName;
  /** 是否為獨立根樹（例如 P000 主幹，以及 P134 黃榮造／陳美女獨立支系） */
  isRootUnit: boolean;
}

/** 資料健檢異常類型 */
export type ValidationIssueCode =
  | 'DUPLICATE_ID'
  | 'EMPTY_NAME'
  | 'MISSING_PARENT_REF'
  | 'MISSING_SPOUSE_REF'
  | 'ASYMMETRIC_SPOUSE'
  | 'SELF_REFERENCE'
  | 'ANCESTOR_CYCLE'
  | 'GENERATION_MISMATCH'
  | 'ORPHAN_NODE';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  code: ValidationIssueCode;
  severity: ValidationSeverity;
  memberId: string;
  memberName: string;
  message: string;
  relatedIds?: string[];
}

export interface ValidationReport {
  isValid: boolean;
  errorCount: number;
  warningCount: number;
  issues: ValidationIssue[];
  checkedAt: string;
}

/** 統計數據結構（供 Showcase 看板與總覽使用） */
export interface BranchStat {
  branch: BranchName;
  total: number;
  byGeneration: Record<number, number>;
  deceasedCount: number;
}

export interface FamilyStats {
  /** 實名家族成員總數（排除 P000 系統預留根節點，基準值為 148） */
  totalRealMembers: number;
  /** 含 P000 之總列數（基準值為 149） */
  totalRows: number;
  /** 實名已歿人數（基準值為 13） */
  deceasedCount: number;
  /** 擁有原名／族語拼音人數（基準值為 9） */
  altNameCount: number;
  /** 最高世代數（基準值為 4） */
  maxGeneration: number;
  /** 各世代人數分布（key 為世代數字 1..4，排除 P000） */
  byGeneration: Record<number, number>;
  /** 六大支系明細統計 */
  branches: BranchStat[];
}

/** 搜尋條件 */
export interface MemberSearchFilter {
  /** 關鍵字：同時比對姓名、原名或別名、所屬支系與 id */
  query?: string;
  /** 篩選特定支系（'ALL' 或不填代表全族） */
  branch?: BranchName | 'ALL';
  /** 篩選特定世代 */
  generation?: GenerationLevel | 'ALL';
  /** 是否包含虛擬根節點 P000（預設 false） */
  includeVirtualRoot?: boolean;
}

/**
 * 家族關聯圖與查詢引擎介面（由 @data-architect 實作並匯出）
 */
export interface FamilyGraph {
  /** 全體成員陣列（維持 CSV 原始順序） */
  members: FamilyMember[];
  /** 排除 P000 後的實名成員陣列 */
  realMembers: FamilyMember[];
  /** O(1) 成員查詢表 */
  byId: ReadonlyMap<string, FamilyMember>;
  /** O(1) 家庭節點單元查詢表 */
  unitsById: ReadonlyMap<string, FamilyUnitNode>;
  /** 成員 ID 反查所屬家庭單元 ID */
  memberToUnitId: ReadonlyMap<string, string>;
  /** 所有頂層根單元 ID（包含 P000 主樹與黃榮造等獨立支系根單元） */
  rootUnitIds: string[];
  /** 預先計算好的全族與六支系統計 */
  stats: FamilyStats;
  /** 資料健檢報告 */
  validation: ValidationReport;

  /** 取得成員父母清單 */
  getParents(memberId: string): FamilyMember[];
  /** 取得成員配偶清單 */
  getSpouses(memberId: string): FamilyMember[];
  /** 取得成員子女清單 */
  getChildren(memberId: string): FamilyMember[];
  /** 取得成員同父母手足清單 */
  getSiblings(memberId: string): FamilyMember[];
  /** 依關鍵字／支系／世代篩選成員 */
  searchMembers(filter: MemberSearchFilter): FamilyMember[];
  /** 取得特定支系的頂層單元 ID 清單（供單一支系聚焦檢視） */
  getBranchRootUnitIds(branch: BranchName | 'ALL'): string[];
}

/** 雙軌載入結果 */
export interface DataLoadResult {
  graph: FamilyGraph;
  source: DataSourceKind;
  /** 線上失敗退回本地備份時的說明原因 */
  fallbackReason?: string;
  /** ISO-8601 時間戳記 */
  loadedAt: string;
}

/** 永續 JSON 備份檔案格式 */
export interface FamilyBackupPayload {
  schemaVersion: '1.0.0';
  familyName: string;
  exportedAt: string;
  memberCount: number;
  headers: readonly CsvHeaderKey[];
  members: FamilyMember[];
}

/** 新增／勘誤小幫手（@editor-portal）表單草稿型別 */
export interface NewMemberDraft {
  id: string;
  name: string;
  altName: string;
  generation: GenerationLevel;
  branch: BranchName;
  parentIds: string[];
  spouseIds: string[];
  isDeceased: boolean;
  gender: Gender;
  birthYear: string;
  photoFile: string;
  bio: string;
  note: string;
}