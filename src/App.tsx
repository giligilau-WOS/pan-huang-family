import { useCallback, useEffect, useState } from 'react';
import type { AppView, ThemeMode } from './types/family';
import { useFamilyData } from './data';
import { FamilyTreeView } from './components/Tree';
import { ShowcaseMode } from './components/Showcase';
import { AdminPortal } from './components/Admin';
import './App.css';

const THEME_STORAGE_KEY = 'pan-family-theme';

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'paper' || saved === 'projection') {
      return saved;
    }
  } catch {
    // Ignore storage access errors in private browsing
  }
  return 'paper';
}

function formatShortTime(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('zh-TW', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return iso;
  }
}

export function App() {
  const [view, setView] = useState<AppView>('tree');
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(null);
  const [editMemberId, setEditMemberId] = useState<string | null>(null);

  const { result, graph, loading, error, reload, importFromJsonText } = useFamilyData();

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'paper' ? 'projection' : 'paper'));
  }, []);

  const handleFocusMemberInTree = useCallback((memberId: string) => {
    setFocusedMemberId(memberId);
    setView('tree');
  }, []);

  const handleOpenAdminForMember = useCallback((memberId: string) => {
    setEditMemberId(memberId);
    setView('admin');
  }, []);

  const handleClearFocusedMember = useCallback(() => {
    setFocusedMemberId(null);
  }, []);

  const sourceLabel =
    result?.source === 'google-sheets'
      ? '線上同步'
      : result?.source === 'imported-json'
        ? '本機匯入'
        : '離線備援';

  const sourceStatusClass =
    result?.source === 'google-sheets'
      ? 'app-status-pill--live'
      : result?.source === 'imported-json'
        ? 'app-status-pill--imported'
        : 'app-status-pill--offline';

  return (
    <div className="app-shell" data-view={view}>
      <a className="skip-link" href="#main-content">
        跳至主內容
      </a>

      {view !== 'showcase' && (
        <header className="app-topbar" role="banner">
          <div className="app-topbar__brand">
            <svg
              className="app-topbar__emblem"
              width="28"
              height="28"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="2.5"
                y="2.5"
                width="23"
                height="23"
                rx="5"
                stroke="currentColor"
                strokeWidth="1.75"
              />
              <path
                d="M14 7V21M8.5 12H19.5M8.5 12V17M19.5 12V17"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="14" cy="7" r="1.75" fill="currentColor" />
            </svg>
            <div className="app-topbar__titles">
              <h1 className="app-topbar__title">潘家家族祖譜</h1>
              {graph && (
                <span className="app-topbar__subtitle tabular-nums">
                  {graph.stats.totalRealMembers} 位成員・{graph.stats.maxGeneration} 世代
                </span>
              )}
            </div>
          </div>

          <nav className="app-topbar__nav" aria-label="主要功能切換">
            <button
              type="button"
              className={`app-nav-btn ${view === 'tree' ? 'is-active' : ''}`}
              aria-current={view === 'tree' ? 'page' : undefined}
              onClick={() => setView('tree')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 4V11M12 11H6V16M12 11H18V16"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <rect x="9" y="2" width="6" height="4" rx="1" stroke="currentColor" strokeWidth="1.75" />
                <rect x="3" y="16" width="6" height="5" rx="1" stroke="currentColor" strokeWidth="1.75" />
                <rect x="15" y="16" width="6" height="5" rx="1" stroke="currentColor" strokeWidth="1.75" />
              </svg>
              <span>互動族譜</span>
            </button>

            <button
              type="button"
              className="app-nav-btn"
              onClick={() => setView('showcase')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="2" y="4" width="20" height="13" rx="2" stroke="currentColor" strokeWidth="1.75" />
                <path
                  d="M10 8.5L14.5 10.75L10 13V8.5Z"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinejoin="round"
                />
                <path d="M8 20H16M12 17V20" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
              </svg>
              <span>聚會展演</span>
            </button>

            <button
              type="button"
              className={`app-nav-btn ${view === 'admin' ? 'is-active' : ''}`}
              aria-current={view === 'admin' ? 'page' : undefined}
              onClick={() => {
                setEditMemberId(null);
                setView('admin');
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 5V19M5 12H19"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <rect x="3" y="3" width="18" height="18" rx="3" stroke="currentColor" strokeWidth="1.75" />
              </svg>
              <span>維護與備份</span>
              {graph && graph.validation.errorCount + graph.validation.warningCount > 0 && (
                <span className="app-nav-badge tabular-nums">
                  {graph.validation.errorCount + graph.validation.warningCount}
                </span>
              )}
            </button>
          </nav>

          <div className="app-topbar__actions">
            {result && (
              <button
                type="button"
                className={`app-status-pill ${sourceStatusClass}`}
                onClick={() => setView('admin')}
                title={
                  result.fallbackReason
                    ? `資料來源：${sourceLabel}（${result.fallbackReason}）`
                    : `資料來源：${sourceLabel}，載入時間 ${formatShortTime(result.loadedAt)}`
                }
                aria-label={`目前資料來源：${sourceLabel}，更新時間 ${formatShortTime(result.loadedAt)}，點擊檢視資料狀態`}
              >
                <span className="app-status-pill__dot" aria-hidden="true" />
                <span>{sourceLabel}</span>
                <span className="app-status-pill__time tabular-nums">
                  {formatShortTime(result.loadedAt)}
                </span>
              </button>
            )}

            <button
              type="button"
              className="app-theme-btn"
              onClick={handleToggleTheme}
              aria-pressed={theme === 'projection'}
              aria-label={theme === 'paper' ? '切換至聚會投影模式（深色高對比）' : '切換至日常紙本手札模式'}
            >
              {theme === 'paper' ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5Z"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.75" />
                  <path
                    d="M12 2V5M12 19V22M4.93 4.93L7.05 7.05M16.95 16.95L19.07 19.07M2 12H5M19 12H22M4.93 19.07L7.05 16.95M16.95 7.05L19.07 4.93"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              <span className="app-theme-btn__label">
                {theme === 'paper' ? '投影模式' : '紙本模式'}
              </span>
            </button>
          </div>
        </header>
      )}

      <main id="main-content" className="app-main" tabIndex={-1}>
        {loading && !graph && (
          <section className="app-loading" role="status" aria-live="polite">
            <div className="app-loading__spinner" aria-hidden="true" />
            <p className="app-loading__text">正在載入潘家家族祖譜資料…</p>
          </section>
        )}

        {error && !graph && (
          <section className="app-error" role="alert">
            <h2>無法載入族譜資料</h2>
            <p>{error}</p>
            <button type="button" className="app-retry-btn" onClick={() => void reload()}>
              重新載入
            </button>
          </section>
        )}

        {graph && result && view === 'tree' && (
          <FamilyTreeView
            graph={graph}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            focusedMemberId={focusedMemberId}
            onClearFocusedMember={handleClearFocusedMember}
            onOpenShowcase={() => setView('showcase')}
            onOpenAdminForMember={handleOpenAdminForMember}
          />
        )}

        {graph && view === 'showcase' && (
          <ShowcaseMode
            graph={graph}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onFocusMemberInTree={handleFocusMemberInTree}
            onExitShowcase={() => setView('tree')}
          />
        )}

        {graph && result && view === 'admin' && (
          <AdminPortal
            dataResult={result}
            onImportJson={importFromJsonText}
            onReloadLive={reload}
            onFocusMemberInTree={handleFocusMemberInTree}
            initialEditMemberId={editMemberId}
          />
        )}
      </main>
    </div>
  );
}
