import React, { useEffect, useRef, useState } from 'react';
import type { DataLoadResult } from '../../types/family';
import { IconBookOpen, IconShieldCheck, IconUserPlus } from './AdminIcons';
import { HealthBackupPanel } from './HealthBackupPanel';
import { MaintenanceGuidePanel } from './MaintenanceGuidePanel';
import { MemberHelperPanel } from './MemberHelperPanel';
import './AdminPortal.css';

export interface AdminPortalProps {
  dataResult: DataLoadResult;
  onImportJson: (jsonText: string) => { ok: boolean; error?: string };
  onReloadLive: () => Promise<void>;
  onFocusMemberInTree: (memberId: string) => void;
  initialEditMemberId?: string | null;
}

type AdminTabId = 'helper' | 'health' | 'guide';

interface TabDefinition {
  id: AdminTabId;
  label: string;
  shortLabel: string;
}

const ADMIN_TABS: readonly TabDefinition[] = [
  { id: 'helper', label: '新增／勘誤小幫手', shortLabel: '新增／勘誤' },
  { id: 'health', label: '資料健檢與永續備份', shortLabel: '健檢與備份' },
  { id: 'guide', label: '家族更新教學', shortLabel: '更新教學' },
];

export const AdminPortal: React.FC<AdminPortalProps> = ({
  dataResult,
  onImportJson,
  onReloadLive,
  onFocusMemberInTree,
  initialEditMemberId = null,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTabId>('helper');
  const tabButtonRefs = useRef<Record<AdminTabId, HTMLButtonElement | null>>({
    helper: null,
    health: null,
    guide: null,
  });

  // Jump straight to Member Helper when triggered from a specific tree member
  useEffect(() => {
    if (initialEditMemberId) {
      setActiveTab('helper');
    }
  }, [initialEditMemberId]);

  const { validation, stats } = dataResult.graph;
  const totalIssues = validation.errorCount + validation.warningCount;

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % ADMIN_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + ADMIN_TABS.length) % ADMIN_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = ADMIN_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = ADMIN_TABS[nextIndex];
      setActiveTab(targetTab.id);
      tabButtonRefs.current[targetTab.id]?.focus();
    }
  };

  const renderTabIcon = (id: AdminTabId) => {
    switch (id) {
      case 'helper':
        return <IconUserPlus size={19} />;
      case 'health':
        return <IconShieldCheck size={19} />;
      case 'guide':
        return <IconBookOpen size={19} />;
    }
  };

  return (
    <div className="admin-portal">
      <div className="admin-portal-inner">
        {/* Portal Header */}
        <header className="admin-hero">
          <div className="admin-hero-text">
            <p className="admin-eyebrow">家族永續維護中心</p>
            <h1 className="admin-title">家族更新與永續備份</h1>
            <p className="admin-subtitle">
              免寫程式碼即可新增或勘誤家族成員、檢視資料健檢報告、一鍵下載 JSON／CSV 永續備份。
            </p>
          </div>
          <div className="admin-hero-summary" aria-label="目前族譜概況">
            <div className="admin-hero-chip">
              <span className="admin-hero-chip-num tabular-nums">{stats.totalRealMembers}</span>
              <span className="admin-hero-chip-label">位實名成員</span>
            </div>
            <div className="admin-hero-chip">
              <span className="admin-hero-chip-num tabular-nums">{stats.branches.length}</span>
              <span className="admin-hero-chip-label">大支系</span>
            </div>
            <div className="admin-hero-chip">
              <span className="admin-hero-chip-num tabular-nums">{stats.maxGeneration}</span>
              <span className="admin-hero-chip-label">個世代</span>
            </div>
          </div>
        </header>

        {/* Accessible 3-Tab Navigation */}
        <nav className="admin-tabs-wrap" aria-label="維護功能分頁">
          <div className="admin-tablist" role="tablist" aria-label="家族維護與備份分頁">
            {ADMIN_TABS.map((tab, index) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabButtonRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`admin-tab-${tab.id}`}
                  aria-selected={isSelected}
                  aria-controls={`admin-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  className={`admin-tab-btn ${isSelected ? 'is-active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                >
                  {renderTabIcon(tab.id)}
                  <span className="admin-tab-label">{tab.label}</span>
                  {tab.id === 'health' && (
                    <span
                      className={`admin-tab-badge tabular-nums ${
                        validation.errorCount > 0
                          ? 'admin-tab-badge--danger'
                          : validation.warningCount > 0
                            ? 'admin-tab-badge--warning'
                            : 'admin-tab-badge--success'
                      }`}
                    >
                      {totalIssues > 0 ? `${totalIssues} 項提醒` : '健康'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Tab Panel */}
        <div
          id={`admin-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`admin-tab-${activeTab}`}
          className="admin-tabpanel"
        >
          {activeTab === 'helper' && (
            <MemberHelperPanel
              graph={dataResult.graph}
              initialEditMemberId={initialEditMemberId}
              onFocusMemberInTree={onFocusMemberInTree}
            />
          )}

          {activeTab === 'health' && (
            <HealthBackupPanel
              dataResult={dataResult}
              onImportJson={onImportJson}
              onReloadLive={onReloadLive}
              onFocusMemberInTree={onFocusMemberInTree}
            />
          )}

          {activeTab === 'guide' && <MaintenanceGuidePanel />}
        </div>
      </div>
    </div>
  );
};
