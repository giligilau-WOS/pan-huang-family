import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataLoadResult, FamilyGraph } from '../types/family';
import { parseBackupJson } from './exportUtils';
import { buildFamilyGraph } from './familyGraph';
import { loadFamilyData } from './loader';

export interface UseFamilyDataOptions {
  csvUrl?: string;
  backupUrl?: string;
  timeoutMs?: number;
}

export interface UseFamilyDataReturn {
  result: DataLoadResult | null;
  graph: FamilyGraph | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  importFromJsonText: (text: string) => { ok: boolean; error?: string };
  resetToLive: () => Promise<void>;
}

/**
 * 家族祖譜資料載入 React Hook：
 * - 自動執行雙軌載入（線上 Google Sheets CSV -> 4 秒逾時退回本地備份）
 * - 支援手動重新整理、匯入本機 JSON 備份試載預覽與還原線上／備份來源
 * - 內建請求序號防競態，卸載後不更新狀態
 */
export function useFamilyData(
  options: UseFamilyDataOptions = {},
): UseFamilyDataReturn {
  const { csvUrl, backupUrl, timeoutMs } = options;

  const [result, setResult] = useState<DataLoadResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef<boolean>(true);
  const requestIdRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const executeLoad = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);

    try {
      const loaded = await loadFamilyData({
        csvUrl,
        backupUrl,
        timeoutMs,
      });
      if (!mountedRef.current || requestIdRef.current !== currentRequestId) {
        return;
      }
      setResult(loaded);
      setLoading(false);
    } catch (err) {
      if (!mountedRef.current || requestIdRef.current !== currentRequestId) {
        return;
      }
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      setLoading(false);
    }
  }, [csvUrl, backupUrl, timeoutMs]);

  useEffect(() => {
    void executeLoad();
  }, [executeLoad]);

  const importFromJsonText = useCallback(
    (text: string): { ok: boolean; error?: string } => {
      try {
        const payload = parseBackupJson(text);
        const graph = buildFamilyGraph(payload.members);
        // 遞增請求序號以避免尚未完成的背景 fetch 覆蓋已匯入資料
        requestIdRef.current++;
        setResult({
          graph,
          source: 'imported-json',
          loadedAt: new Date().toISOString(),
        });
        setError(null);
        setLoading(false);
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { ok: false, error: message };
      }
    },
    [],
  );

  const reload = useCallback(async () => {
    await executeLoad();
  }, [executeLoad]);

  const resetToLive = useCallback(async () => {
    await executeLoad();
  }, [executeLoad]);

  return {
    result,
    graph: result?.graph ?? null,
    loading,
    error,
    reload,
    importFromJsonText,
    resetToLive,
  };
}
