import React, { useMemo, useRef, useState } from 'react';
import { exportBackupJson, exportMembersCsv } from '../../data';
import type {
  DataLoadResult,
  DataSourceKind,
  ValidationIssue,
  ValidationIssueCode,
} from '../../types/family';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconCloud,
  IconDownload,
  IconHardDrive,
  IconInfo,
  IconRefresh,
  IconShieldCheck,
  IconTreeLocate,
  IconUpload,
} from './AdminIcons';

export interface HealthBackupPanelProps {
  dataResult: DataLoadResult;
  onImportJson: (jsonText: string) => { ok: boolean; error?: string };
  onReloadLive: () => Promise<void>;
  onFocusMemberInTree: (memberId: string) => void;
}

type IssueFilter = 'all' | 'error' | 'warning';

const ISSUE_CODE_LABELS: Record<ValidationIssueCode, string> = {
  DUPLICATE_ID: '重複成員編號',
  EMPTY_NAME: '姓名欄位空白',
  MISSING_PARENT_REF: '父母編號不存在',
  MISSING_SPOUSE_REF: '配偶編號不存在',
  ASYMMETRIC_SPOUSE: '單向配偶未互填',
  SELF_REFERENCE: '自我參照異常',
  ANCESTOR_CYCLE: '祖先循環參照',
  GENERATION_MISMATCH: '世代層級不合理',
  ORPHAN_NODE: '孤立未連結節點',
};

function formatDateTimeZh(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return isoString;
  }
}

function getTodayStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getSourceMeta(source: DataSourceKind): {
  label: string;
  badgeClass: string;
  description: string;
} {
  switch (source) {
    case 'google-sheets':
      return {
        label: '線上 Google Sheets 同步',
        badgeClass: 'admin-badge--success',
        description: '目前資料來自線上發布的 Google Sheets CSV，更新試算表後重新整理即可同步。',
      };
    case 'imported-json':
      return {
        label: '本機匯入 JSON 預覽',
        badgeClass: 'admin-badge--info',
        description: '目前僅在本機瀏覽器試載預覽匯入的 JSON 備份，不會覆蓋線上試算表。',
      };
    case 'local-backup':
    default:
      return {
        label: '離線本地備份模式',
        badgeClass: 'admin-badge--warning',
        description: '目前讀取內建本地備份檔（public/data/pan-family-backup.csv），無網路環境亦可完整展示。',
      };
  }
}

export const HealthBackupPanel: React.FC<HealthBackupPanelProps> = ({
  dataResult,
  onImportJson,
  onReloadLive,
  onFocusMemberInTree,
}) => {
  const { graph, source, fallbackReason, loadedAt } = dataResult;
  const { stats, validation } = graph;

  const [isReloading, setIsReloading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sourceMeta = getSourceMeta(source);

  const generationEntries = useMemo(() => {
    return Object.entries(stats.byGeneration)
      .map(([gen, count]) => ({ gen: Number(gen), count }))
      .filter((entry) => entry.gen > 0)
      .sort((a, b) => a.gen - b.gen);
  }, [stats.byGeneration]);

  const filteredIssues: ValidationIssue[] = useMemo(() => {
    if (issueFilter === 'all') return validation.issues;
    return validation.issues.filter((issue) => issue.severity === issueFilter);
  }, [validation.issues, issueFilter]);

  const handleReloadClick = async () => {
    setIsReloading(true);
    setActionMessage(null);
    try {
      await onReloadLive();
      setActionMessage({
        kind: 'info',
        text: '已重新嘗試同步家族資料源，上方狀態卡片已更新至最新結果。',
      });
    } catch (err) {
      setActionMessage({
        kind: 'error',
        text: err instanceof Error ? `重新載入失敗：${err.message}` : '重新載入時發生未預期錯誤。',
      });
    } finally {
      setIsReloading(false);
    }
  };

  const handleDownloadJson = () => {
    const jsonText = exportBackupJson(graph.members);
    const filename = `pan-family-backup-${getTodayStamp()}.json`;
    triggerFileDownload(jsonText, filename, 'application/json;charset=utf-8');
    setActionMessage({
      kind: 'success',
      text: `已下載永續備份檔 ${filename}（共 ${graph.members.length} 筆資料）。`,
    });
  };

  const handleDownloadCsv = () => {
    const csvRaw = exportMembersCsv(graph.members);
    // Ensure UTF-8 BOM for Excel friendliness on Windows & macOS
    const csvWithBom = csvRaw.startsWith('\uFEFF') ? csvRaw : `\uFEFF${csvRaw}`;
    const filename = `pan-family-backup-${getTodayStamp()}.csv`;
    triggerFileDownload(csvWithBom, filename, 'text/csv;charset=utf-8');
    setActionMessage({
      kind: 'success',
      text: `已下載標準 13 欄位 CSV 檔 ${filename}（含 UTF-8 BOM，Excel 開啟不亂碼）。`,
    });
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input value so re-selecting the same file still fires onChange
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const outcome = onImportJson(text);
      if (outcome.ok) {
        setActionMessage({
          kind: 'success',
          text: `已成功試載本機備份檔「${file.name}」，可前往互動族譜頁或動態展示頁檢視。`,
        });
      } else {
        setActionMessage({
          kind: 'error',
          text: outcome.error || `檔案「${file.name}」格式不符合潘家家譜 JSON 備份結構。`,
        });
      }
    } catch {
      setActionMessage({
        kind: 'error',
        text: `無法讀取檔案「${file.name}」，請確認檔案未毀損且為 UTF-8 編碼之 JSON 檔。`,
      });
    }
  };

  const healthStatus = useMemo(() => {
    if (validation.errorCount > 0) {
      return {
        label: `發現 ${validation.errorCount} 項錯誤`,
        badgeClass: 'admin-badge--danger',
        summaryText: '偵測到可能影響族譜連線的資料錯誤，建議立即於試算表修正（頁面已啟動安全防護不會當機）。',
      };
    }
    if (validation.warningCount > 0) {
      return {
        label: `發現 ${validation.warningCount} 項警告`,
        badgeClass: 'admin-badge--warning',
        summaryText: '族譜可正常顯示，但有部分欄位建議補齊或檢查（例如單向配偶或世代提醒）。',
      };
    }
    return {
      label: '健康無誤',
      badgeClass: 'admin-badge--success',
      summaryText: '所有成員編號、雙親與雙向配偶參照皆通過完整性檢核，無循環參照或斷鏈問題。',
    };
  }, [validation.errorCount, validation.warningCount]);

  return (
    <div className="admin-health-layout">
      {/* Feedback banner */}
      {actionMessage && (
        <div
          className={`admin-toast admin-toast--${actionMessage.kind}`}
          role={actionMessage.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {actionMessage.kind === 'error' ? (
            <IconAlertCircle size={18} />
          ) : actionMessage.kind === 'success' ? (
            <IconCheck size={18} />
          ) : (
            <IconInfo size={18} />
          )}
          <span>{actionMessage.text}</span>
        </div>
      )}

      {/* Top Row: Data Source Status & Sustainable Backup */}
      <div className="admin-two-col-grid">
        {/* Card 1: Current Data Source Status */}
        <section className="admin-panel-card" aria-labelledby="source-status-heading">
          <div className="admin-panel-header">
            <div>
              <h2 id="source-status-heading" className="admin-section-title">
                目前資料來源狀態
              </h2>
              <p className="admin-section-subtitle">{sourceMeta.description}</p>
            </div>
            <span className={`admin-badge ${sourceMeta.badgeClass}`}>
              {source === 'google-sheets' ? (
                <IconCloud size={15} />
              ) : (
                <IconHardDrive size={15} />
              )}
              <span>{sourceMeta.label}</span>
            </span>
          </div>

          <dl className="admin-meta-list">
            <div className="admin-meta-row">
              <dt className="admin-meta-key">最後載入時間</dt>
              <dd className="admin-meta-val tabular-nums">{formatDateTimeZh(loadedAt)}</dd>
            </div>
            <div className="admin-meta-row">
              <dt className="admin-meta-key">資料總筆數</dt>
              <dd className="admin-meta-val tabular-nums">
                {stats.totalRealMembers} 位實名成員（含先祖根節點共 {stats.totalRows} 列）
              </dd>
            </div>
            {fallbackReason && (
              <div className="admin-meta-row admin-meta-row--warning">
                <dt className="admin-meta-key">退回離線原因</dt>
                <dd className="admin-meta-val">{fallbackReason}</dd>
              </div>
            )}
          </dl>

          <div className="admin-card-actions">
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              disabled={isReloading}
              onClick={handleReloadClick}
            >
              <IconRefresh size={18} className={isReloading ? 'admin-spin' : undefined} />
              <span>{isReloading ? '正在同步線上資料…' : '重新嘗試同步線上資料'}</span>
            </button>
          </div>
        </section>

        {/* Card 2: Sustainable Backup & Restore */}
        <section className="admin-panel-card" aria-labelledby="backup-actions-heading">
          <div className="admin-panel-header">
            <div>
              <h2 id="backup-actions-heading" className="admin-section-title">
                永續備份與本機還原
              </h2>
              <p className="admin-section-subtitle">
                定期匯出標準格式留存於家族雲端硬碟或隨身碟，確保百年傳承不依賴單一平台。
              </p>
            </div>
          </div>

          <div className="admin-backup-actions">
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={handleDownloadJson}
            >
              <IconDownload size={18} />
              <span>一鍵下載永續 JSON 備份</span>
            </button>

            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={handleDownloadCsv}
            >
              <IconDownload size={18} />
              <span>一鍵下載標準 13 欄位 CSV（Excel 友善）</span>
            </button>

            <div className="admin-upload-box">
              <input
                ref={fileInputRef}
                id="admin-json-upload"
                type="file"
                accept=".json,application/json"
                className="admin-sr-only"
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="admin-btn admin-btn--ghost admin-btn--full"
                onClick={() => fileInputRef.current?.click()}
              >
                <IconUpload size={18} />
                <span>本機 JSON 試載預覽（上傳 .json 備份檔）</span>
              </button>
              <p className="admin-field-hint">
                可選擇先前下載的 <code className="admin-code">pan-family-backup-*.json</code>{' '}
                立即在網頁試載驗證，隨時可按「重新嘗試同步線上資料」恢復。
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Stats Overview Card */}
      <section className="admin-panel-card" aria-labelledby="family-stats-heading">
        <div className="admin-panel-header admin-panel-header--compact">
          <h2 id="family-stats-heading" className="admin-section-title">
            家族資料統計摘要
          </h2>
          <span className="admin-muted-text tabular-nums">
            共 {stats.branches.length} 支系 ・ {stats.maxGeneration} 世代
          </span>
        </div>

        <div className="admin-kpi-grid">
          <div className="admin-kpi-item">
            <span className="admin-kpi-value tabular-nums">{stats.totalRealMembers}</span>
            <span className="admin-kpi-label">實名家族成員</span>
          </div>
          <div className="admin-kpi-item">
            <span className="admin-kpi-value tabular-nums">{stats.branches.length}</span>
            <span className="admin-kpi-label">支系總數</span>
          </div>
          <div className="admin-kpi-item">
            <span className="admin-kpi-value tabular-nums">{stats.maxGeneration}</span>
            <span className="admin-kpi-label">世代跨度</span>
          </div>
          <div className="admin-kpi-item">
            <span className="admin-kpi-value tabular-nums">{stats.deceasedCount}</span>
            <span className="admin-kpi-label">已歿追思人數</span>
          </div>
          <div className="admin-kpi-item">
            <span className="admin-kpi-value tabular-nums">{stats.altNameCount}</span>
            <span className="admin-kpi-label">族語原名／別名</span>
          </div>
        </div>

        <div className="admin-breakdown-grid">
          <div className="admin-breakdown-card">
            <h3 className="admin-subheading">各支系人數分布</h3>
            <ul className="admin-stat-list">
              {stats.branches.map((item) => (
                <li key={item.branch} className="admin-stat-row">
                  <span className="admin-stat-name">{item.branch}</span>
                  <span className="admin-stat-count tabular-nums">{item.total} 人</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="admin-breakdown-card">
            <h3 className="admin-subheading">各世代人數分布</h3>
            <ul className="admin-stat-list">
              {generationEntries.map(({ gen, count }) => (
                <li key={gen} className="admin-stat-row">
                  <span className={`admin-gen-pill admin-gen-pill--gen-${Math.min(gen, 4)}`}>
                    第 {gen} 代
                  </span>
                  <span className="admin-stat-count tabular-nums">{count} 人</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Validation Report Card */}
      <section className="admin-panel-card" aria-labelledby="validation-report-heading">
        <div className="admin-panel-header">
          <div>
            <h2 id="validation-report-heading" className="admin-section-title">
              資料健檢報告
            </h2>
            <p className="admin-section-subtitle">{healthStatus.summaryText}</p>
          </div>
          <span className={`admin-badge ${healthStatus.badgeClass}`}>
            {validation.errorCount > 0 ? (
              <IconAlertCircle size={15} />
            ) : validation.warningCount > 0 ? (
              <IconAlertTriangle size={15} />
            ) : (
              <IconShieldCheck size={15} />
            )}
            <span>{healthStatus.label}</span>
          </span>
        </div>

        <div className="admin-validation-summary">
          <div className="admin-validation-counter admin-validation-counter--error">
            <span className="admin-validation-num tabular-nums">{validation.errorCount}</span>
            <span className="admin-validation-text">嚴重錯誤</span>
          </div>
          <div className="admin-validation-counter admin-validation-counter--warning">
            <span className="admin-validation-num tabular-nums">{validation.warningCount}</span>
            <span className="admin-validation-text">建議警告</span>
          </div>
          <div className="admin-validation-counter">
            <span className="admin-validation-time tabular-nums">
              {formatDateTimeZh(validation.checkedAt)}
            </span>
            <span className="admin-validation-text">健檢執行時間</span>
          </div>
        </div>

        {validation.issues.length > 0 ? (
          <>
            <div className="admin-filter-bar" role="group" aria-label="篩選健檢項目">
              {(
                [
                  { key: 'all', label: `全部（${validation.issues.length}）` },
                  { key: 'error', label: `僅錯誤（${validation.errorCount}）` },
                  { key: 'warning', label: `僅警告（${validation.warningCount}）` },
                ] as Array<{ key: IssueFilter; label: string }>
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={`admin-filter-pill tabular-nums ${
                    issueFilter === item.key ? 'is-active' : ''
                  }`}
                  aria-pressed={issueFilter === item.key}
                  onClick={() => setIssueFilter(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {filteredIssues.length === 0 ? (
              <p className="admin-empty-filter">此分類下無異常項目。</p>
            ) : (
              <ul className="admin-issue-list">
                {filteredIssues.map((issue, idx) => {
                  const canJump = Boolean(issue.memberId && graph.byId.has(issue.memberId));
                  return (
                    <li
                      key={`${issue.code}-${issue.memberId}-${idx}`}
                      className={`admin-issue-item admin-issue-item--${issue.severity}`}
                    >
                      <div className="admin-issue-main">
                        <div className="admin-issue-badges">
                          <span
                            className={`admin-badge ${
                              issue.severity === 'error'
                                ? 'admin-badge--danger'
                                : 'admin-badge--warning'
                            }`}
                          >
                            {issue.severity === 'error' ? (
                              <IconAlertCircle size={14} />
                            ) : (
                              <IconAlertTriangle size={14} />
                            )}
                            <span>{issue.severity === 'error' ? '錯誤' : '警告'}</span>
                          </span>
                          <span className="admin-issue-type">
                            {ISSUE_CODE_LABELS[issue.code] ?? issue.code}
                          </span>
                          <code className="admin-code">{issue.code}</code>
                        </div>

                        <p className="admin-issue-member">
                          <code className="admin-code admin-code--strong tabular-nums">
                            {issue.memberId || '未知編號'}
                          </code>{' '}
                          <strong>{issue.memberName || '（未填姓名）'}</strong>
                        </p>

                        <p className="admin-issue-message">{issue.message}</p>

                        {issue.relatedIds && issue.relatedIds.length > 0 && (
                          <p className="admin-issue-related">
                            關聯編號：
                            {issue.relatedIds.map((rid, rIdx) => (
                              <code key={`${rid}-${rIdx}`} className="admin-code tabular-nums">
                                {rid}
                              </code>
                            ))}
                          </p>
                        )}
                      </div>

                      {canJump && (
                        <div className="admin-issue-action">
                          <button
                            type="button"
                            className="admin-btn admin-btn--secondary"
                            onClick={() => onFocusMemberInTree(issue.memberId)}
                          >
                            <IconTreeLocate size={18} />
                            <span>定位至族譜</span>
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <div className="admin-healthy-box">
            <IconShieldCheck size={24} className="admin-healthy-icon" />
            <div>
              <h3 className="admin-callout-title">全部 9 項資料結構自動化健檢皆已通過</h3>
              <ul className="admin-healthy-checklist">
                <li>成員編號唯一無重複、姓名欄位完整</li>
                <li>父母與配偶編號皆可正確對應既有成員</li>
                <li>雙向配偶互填對稱無漏填</li>
                <li>無自我參照與祖先循環參照，樹狀結構安全穩定</li>
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
