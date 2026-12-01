import type { DataLoadResult, FamilyGraph } from '../types/family';
import { normalizeMembers, parseCsvRows } from './csvParser';
import { buildFamilyGraph } from './familyGraph';

function readEnvValue(key: 'VITE_GOOGLE_SHEET_CSV_URL' | 'BASE_URL'): string | undefined {
  const metaEnv = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env;
  return metaEnv?.[key];
}

function resolveBaseUrl(): string {
  const rawBase = readEnvValue('BASE_URL') ?? './';
  return rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
}

/** 線上 Google Sheets 發布為 CSV 的公開網址（由環境變數注入，未設定時為空字串） */
export const GOOGLE_SHEET_CSV_URL: string = (
  readEnvValue('VITE_GOOGLE_SHEET_CSV_URL') ?? ''
).trim();

/** 內建離線本地備份 CSV 路徑（支援 GitHub Pages 子路徑 BASE_URL） */
export const LOCAL_BACKUP_CSV_URL: string = `${resolveBaseUrl()}data/pan-family-backup.csv`;

export const DEFAULT_LOAD_TIMEOUT_MS = 4000;

export interface LoadFamilyDataOptions {
  csvUrl?: string;
  backupUrl?: string;
  timeoutMs?: number;
  fetcher?: typeof fetch;
}

class RequestTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`連線逾時（超過 ${timeoutMs}ms）`);
    this.name = 'RequestTimeoutError';
  }
}

async function fetchCsvAndBuildGraph(
  url: string,
  fetcher: typeof fetch,
  timeoutMs?: number,
): Promise<FamilyGraph> {
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;

  try {
    const fetchPromise = fetcher(url, { signal: controller.signal }).then(
      async (response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
        }
        return response.text();
      },
    );

    const csvText =
      typeof timeoutMs === 'number' && timeoutMs > 0
        ? await Promise.race([
            fetchPromise,
            new Promise<never>((_, reject) => {
              timerId = setTimeout(() => {
                controller.abort();
                reject(new RequestTimeoutError(timeoutMs));
              }, timeoutMs);
            }),
          ])
        : await fetchPromise;

    const rows = parseCsvRows(csvText);
    if (rows.length === 0) {
      throw new Error('CSV 檔案不含任何成員資料列');
    }
    const members = normalizeMembers(rows);
    return buildFamilyGraph(members);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === 'AbortError' || err instanceof RequestTimeoutError)
    ) {
      throw new RequestTimeoutError(timeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS);
    }
    throw err;
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
  }
}

function describeError(err: unknown): string {
  if (err instanceof Error) {
    return err.message || err.name;
  }
  return String(err);
}

/**
 * 雙軌資料載入器：
 * 1. 若有設定線上 Google Sheets CSV 網址，優先以 4 秒 AbortController 逾時限制抓取。
 * 2. 若未設定、連線逾時、網路錯誤、HTTP 異常或 CSV 格式不符，無縫退回內建本地備份檔。
 */
export async function loadFamilyData(
  options: LoadFamilyDataOptions = {},
): Promise<DataLoadResult> {
  const csvUrl = (
    options.csvUrl !== undefined ? options.csvUrl : GOOGLE_SHEET_CSV_URL
  ).trim();
  const backupUrl = options.backupUrl ?? LOCAL_BACKUP_CSV_URL;
  const timeoutMs = options.timeoutMs ?? DEFAULT_LOAD_TIMEOUT_MS;
  const fetcher = options.fetcher ?? globalThis.fetch;

  if (typeof fetcher !== 'function') {
    throw new Error('目前執行環境未提供 fetch 函式，無法載入族譜資料');
  }

  let fallbackReason: string | undefined;

  if (csvUrl !== '') {
    try {
      const graph = await fetchCsvAndBuildGraph(csvUrl, fetcher, timeoutMs);
      return {
        graph,
        source: 'google-sheets',
        loadedAt: new Date().toISOString(),
      };
    } catch (err) {
      if (err instanceof RequestTimeoutError) {
        fallbackReason = `線上試算表${err.message}，已自動切換本地備份檔`;
      } else {
        fallbackReason = `線上試算表讀取失敗（${describeError(err)}），已自動切換本地備份檔`;
      }
    }
  } else {
    fallbackReason = '尚未設定線上試算表 CSV 網址，目前使用內建本地備份檔';
  }

  try {
    const graph = await fetchCsvAndBuildGraph(backupUrl, fetcher);
    return {
      graph,
      source: 'local-backup',
      fallbackReason,
      loadedAt: new Date().toISOString(),
    };
  } catch (backupErr) {
    throw new Error(
      `無法載入本地備份族譜檔（${backupUrl}）：${describeError(backupErr)}`,
    );
  }
}
