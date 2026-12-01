import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getNextMemberId, memberDraftToTsvRow } from '../../data';
import {
  CSV_HEADERS,
  DISPLAY_BRANCH_ORDER,
  VIRTUAL_ROOT_ID,
  type BranchName,
  type FamilyGraph,
  type FamilyMember,
  type Gender,
  type NewMemberDraft,
} from '../../types/family';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconCopy,
  IconDeceasedMark,
  IconEdit,
  IconPhoto,
  IconReset,
  IconSearch,
  IconSparkles,
  IconTreeLocate,
  IconUserPlus,
  IconUsers,
  IconX,
} from './AdminIcons';

export interface MemberHelperPanelProps {
  graph: FamilyGraph;
  initialEditMemberId?: string | null;
  onFocusMemberInTree: (memberId: string) => void;
}

type HelperMode = 'add' | 'edit';

const CUSTOM_BRANCH_VALUE = '__CUSTOM_BRANCH__';

function createEmptyDraft(nextId: string): NewMemberDraft {
  return {
    id: nextId,
    name: '',
    altName: '',
    generation: 4,
    branch: DISPLAY_BRANCH_ORDER[0],
    parentIds: [],
    spouseIds: [],
    isDeceased: false,
    gender: '',
    birthYear: '',
    photoFile: '',
    bio: '',
    note: '',
  };
}

function memberToDraft(member: FamilyMember): NewMemberDraft {
  return {
    id: member.id,
    name: member.name,
    altName: member.altName,
    generation: member.generation,
    branch: member.branch,
    parentIds: [...member.parentIds],
    spouseIds: [...member.spouseIds],
    isDeceased: member.isDeceased,
    gender: member.gender,
    birthYear: member.birthYear,
    photoFile: member.photoFile,
    bio: member.bio,
    note: member.note,
  };
}

function formatMemberOption(member: FamilyMember): string {
  const genLabel = member.generation === 0 ? '先祖' : `第${member.generation}代`;
  const alt = member.altName ? ` / ${member.altName}` : '';
  return `${member.id} ${member.name}${alt}（${genLabel}・${member.branch}）`;
}

function filterMembersByQuery(
  members: FamilyMember[],
  query: string,
  excludeIds: string[] = []
): FamilyMember[] {
  const normalized = query.trim().toLowerCase();
  const excluded = new Set(excludeIds);
  return members.filter((member) => {
    if (excluded.has(member.id)) return false;
    if (!normalized) return true;
    return (
      member.id.toLowerCase().includes(normalized) ||
      member.name.toLowerCase().includes(normalized) ||
      member.altName.toLowerCase().includes(normalized) ||
      member.branch.toLowerCase().includes(normalized)
    );
  });
}

function getGenStyleKey(generation: number): string {
  if (generation <= 0) return '0';
  if (generation >= 4) return '4';
  return String(generation);
}

interface SearchableMemberFieldProps {
  id: string;
  label: string;
  hint?: string;
  members: FamilyMember[];
  selectedId: string;
  excludeIds?: string[];
  emptyOptionLabel: string;
  onChange: (memberId: string) => void;
}

const SearchableMemberField: React.FC<SearchableMemberFieldProps> = ({
  id,
  label,
  hint,
  members,
  selectedId,
  excludeIds = [],
  emptyOptionLabel,
  onChange,
}) => {
  const [searchText, setSearchText] = useState('');
  const [isComposing, setIsComposing] = useState(false);

  const filtered = useMemo(() => {
    const list = filterMembersByQuery(members, searchText, excludeIds);
    // Keep currently selected member visible even when search filters it out
    if (selectedId && !list.some((m) => m.id === selectedId)) {
      const current = members.find((m) => m.id === selectedId);
      if (current) {
        return [current, ...list];
      }
    }
    return list;
  }, [members, searchText, excludeIds, selectedId]);

  return (
    <div className="admin-field">
      <label className="admin-label" htmlFor={id}>
        {label}
      </label>
      <div className="admin-member-picker">
        <div className="admin-search-input-wrap">
          <IconSearch size={16} className="admin-search-icon" />
          <input
            type="text"
            className="admin-input admin-input--search"
            value={searchText}
            placeholder="輸入姓名、族語原名或編號快速篩選…"
            aria-label={`篩選${label}`}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={() => setIsComposing(false)}
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && isComposing) {
                e.preventDefault();
              }
            }}
          />
          {searchText && (
            <button
              type="button"
              className="admin-icon-clear-btn"
              aria-label={`清除${label}篩選字詞`}
              onClick={() => setSearchText('')}
            >
              <IconX size={16} />
            </button>
          )}
        </div>
        <div className="admin-select-row">
          <select
            id={id}
            className="admin-select"
            value={selectedId}
            onChange={(e) => onChange(e.target.value)}
          >
            <option value="">{emptyOptionLabel}</option>
            {filtered.map((member, idx) => (
              <option key={`${member.id}-${idx}`} value={member.id}>
                {formatMemberOption(member)}
              </option>
            ))}
          </select>
          {selectedId && (
            <button
              type="button"
              className="admin-btn admin-btn--ghost admin-btn--icon-only"
              aria-label={`清除已選取的${label}`}
              onClick={() => onChange('')}
            >
              <IconX size={18} />
            </button>
          )}
        </div>
      </div>
      {hint && <p className="admin-field-hint">{hint}</p>}
    </div>
  );
};

export const MemberHelperPanel: React.FC<MemberHelperPanelProps> = ({
  graph,
  initialEditMemberId,
  onFocusMemberInTree,
}) => {
  const nextAutoId = useMemo(() => getNextMemberId(graph.members), [graph.members]);

  const [mode, setMode] = useState<HelperMode>(() =>
    initialEditMemberId && graph.byId.has(initialEditMemberId) ? 'edit' : 'add'
  );
  const [selectedEditId, setSelectedEditId] = useState<string>(() =>
    initialEditMemberId && graph.byId.has(initialEditMemberId) ? initialEditMemberId : ''
  );
  const [draft, setDraft] = useState<NewMemberDraft>(() => {
    if (initialEditMemberId) {
      const target = graph.byId.get(initialEditMemberId);
      if (target) return memberToDraft(target);
    }
    return createEmptyDraft(nextAutoId);
  });

  const [customBranchMode, setCustomBranchMode] = useState(false);
  const [customBranchText, setCustomBranchText] = useState('');
  const [showSecondSpouse, setShowSecondSpouse] = useState(false);
  const [autoSuggestNotice, setAutoSuggestNotice] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const tsvTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // Sync when initialEditMemberId prop changes externally (e.g. from Tree drawer)
  useEffect(() => {
    if (!initialEditMemberId) return;
    const target = graph.byId.get(initialEditMemberId);
    if (!target) return;
    setMode('edit');
    setSelectedEditId(target.id);
    setDraft(memberToDraft(target));
    const isKnown =
      (DISPLAY_BRANCH_ORDER as readonly string[]).includes(target.branch) ||
      target.branch === '潘家主幹';
    setCustomBranchMode(!isKnown);
    setCustomBranchText(isKnown ? '' : target.branch);
    setShowSecondSpouse(target.spouseIds.length > 1);
    setAutoSuggestNotice(null);
  }, [initialEditMemberId, graph.byId]);

  // Keep auto ID updated if graph changes while in add mode with pristine default ID
  useEffect(() => {
    if (mode === 'add' && !draft.name.trim() && draft.parentIds.length === 0) {
      setDraft((prev) => (prev.id === nextAutoId ? prev : { ...prev, id: nextAutoId }));
    }
  }, [mode, nextAutoId, draft.name, draft.parentIds.length]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const allBranches = useMemo(() => {
    const existing = new Set<string>(DISPLAY_BRANCH_ORDER);
    for (const m of graph.members) {
      if (m.branch && m.branch !== '潘家主幹') {
        existing.add(m.branch);
      }
    }
    return Array.from(existing);
  }, [graph.members]);

  const parent1Id = draft.parentIds[0] ?? '';
  const parent2Id = draft.parentIds[1] ?? '';
  const spouse1Id = draft.spouseIds[0] ?? '';
  const spouse2Id = draft.spouseIds[1] ?? '';

  const parent1Member = parent1Id ? graph.byId.get(parent1Id) : undefined;
  const parent2Member = parent2Id ? graph.byId.get(parent2Id) : undefined;

  // Suggest parent 1's spouse as parent 2 if not yet chosen
  const suggestedSecondParent = useMemo(() => {
    if (!parent1Id || parent2Id) return null;
    const spouses = graph.getSpouses(parent1Id);
    return spouses.find((s) => s.id !== parent1Id && s.id !== draft.id) ?? null;
  }, [graph, parent1Id, parent2Id, draft.id]);

  const selectedSpouseMembers = useMemo(
    () =>
      draft.spouseIds
        .map((id) => graph.byId.get(id))
        .filter((m): m is FamilyMember => Boolean(m)),
    [draft.spouseIds, graph.byId]
  );

  const isDuplicateIdInAddMode = useMemo(() => {
    if (mode !== 'add') return false;
    const trimmed = draft.id.trim();
    return Boolean(trimmed && graph.byId.has(trimmed));
  }, [mode, draft.id, graph.byId]);

  const effectiveDraft: NewMemberDraft = useMemo(
    () => ({
      ...draft,
      id: draft.id.trim(),
      name: draft.name.trim(),
      altName: draft.altName.trim(),
      branch: (customBranchMode ? customBranchText.trim() : draft.branch) as BranchName,
      birthYear: draft.birthYear.trim(),
      photoFile: draft.photoFile.trim(),
      bio: draft.bio.trim(),
      note: draft.note.trim(),
    }),
    [draft, customBranchMode, customBranchText]
  );

  const tsvRow = useMemo(() => memberDraftToTsvRow(effectiveDraft), [effectiveDraft]);
  const tsvCells = useMemo(() => tsvRow.split('\t'), [tsvRow]);

  const handleSwitchMode = (nextMode: HelperMode) => {
    setMode(nextMode);
    setCopyStatus('idle');
    setAutoSuggestNotice(null);
    if (nextMode === 'add') {
      setSelectedEditId('');
      setDraft(createEmptyDraft(nextAutoId));
      setCustomBranchMode(false);
      setCustomBranchText('');
      setShowSecondSpouse(false);
    } else {
      const targetId = selectedEditId || graph.realMembers[0]?.id || VIRTUAL_ROOT_ID;
      const target = graph.byId.get(targetId);
      if (target) {
        setSelectedEditId(target.id);
        setDraft(memberToDraft(target));
        const isKnown =
          allBranches.includes(target.branch) || target.branch === '潘家主幹';
        setCustomBranchMode(!isKnown);
        setCustomBranchText(isKnown ? '' : target.branch);
        setShowSecondSpouse(target.spouseIds.length > 1);
      }
    }
  };

  const handlePickEditMember = (memberId: string) => {
    setSelectedEditId(memberId);
    setCopyStatus('idle');
    setAutoSuggestNotice(null);
    const target = graph.byId.get(memberId);
    if (!target) return;
    setDraft(memberToDraft(target));
    const isKnown = allBranches.includes(target.branch) || target.branch === '潘家主幹';
    setCustomBranchMode(!isKnown);
    setCustomBranchText(isKnown ? '' : target.branch);
    setShowSecondSpouse(target.spouseIds.length > 1);
  };

  const applyParentChange = (nextParent1: string, nextParent2: string) => {
    const nextParentIds = [nextParent1, nextParent2].filter(
      (id, idx, arr) => Boolean(id) && arr.indexOf(id) === idx
    );

    setDraft((prev) => {
      const updated: NewMemberDraft = { ...prev, parentIds: nextParentIds };

      if (mode === 'add' && nextParentIds.length > 0) {
        const pMembers = nextParentIds
          .map((pid) => graph.byId.get(pid))
          .filter((m): m is FamilyMember => Boolean(m));

        if (pMembers.length > 0) {
          const maxParentGen = Math.max(...pMembers.map((p) => p.generation));
          const suggestedGen = maxParentGen + 1;
          updated.generation = suggestedGen;

          const primaryBranch = pMembers.find(
            (p) => p.branch && p.branch !== '潘家主幹'
          )?.branch;
          if (primaryBranch) {
            updated.branch = primaryBranch;
            setCustomBranchMode(false);
            setCustomBranchText('');
          }

          setAutoSuggestNotice(
            `已依父母自動帶入：第 ${suggestedGen} 代${primaryBranch ? `・${primaryBranch}` : ''}`
          );
        }
      } else if (nextParentIds.length === 0) {
        setAutoSuggestNotice(null);
      }

      return updated;
    });
  };

  const applySpouseChange = (nextSpouse1: string, nextSpouse2: string) => {
    const nextSpouseIds = [nextSpouse1, nextSpouse2].filter(
      (id, idx, arr) => Boolean(id) && arr.indexOf(id) === idx
    );
    setDraft((prev) => ({ ...prev, spouseIds: nextSpouseIds }));
  };

  const handleResetForm = () => {
    setCopyStatus('idle');
    setAutoSuggestNotice(null);
    if (mode === 'add') {
      setDraft(createEmptyDraft(nextAutoId));
      setCustomBranchMode(false);
      setCustomBranchText('');
      setShowSecondSpouse(false);
    } else if (selectedEditId) {
      const target = graph.byId.get(selectedEditId);
      if (target) {
        setDraft(memberToDraft(target));
        setShowSecondSpouse(target.spouseIds.length > 1);
      }
    }
  };

  const handleCopyTsv = async () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(tsvRow);
        setCopyStatus('copied');
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      if (tsvTextareaRef.current) {
        tsvTextareaRef.current.focus();
        tsvTextareaRef.current.select();
        try {
          const ok = document.execCommand('copy');
          setCopyStatus(ok ? 'copied' : 'fallback');
        } catch {
          setCopyStatus('fallback');
        }
      } else {
        setCopyStatus('fallback');
      }
    }

    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
    }, 5000);
  };

  const genStyleKey = getGenStyleKey(effectiveDraft.generation);
  const previewName = effectiveDraft.name || '（尚未填寫姓名）';
  const suggestedPhotoName = `${effectiveDraft.id || nextAutoId}.jpg`;
  const parentIdJoined = effectiveDraft.parentIds.join(';');
  const spouseIdJoined = effectiveDraft.spouseIds.join(';');

  return (
    <div className="admin-helper-layout">
      {/* Left Column: No-code Form */}
      <div className="admin-panel-card">
        <div className="admin-panel-header">
          <div>
            <h2 className="admin-section-title">新增／勘誤小幫手</h2>
            <p className="admin-section-subtitle">
              填寫表單後一鍵複製試算表列，直接貼上 Google Sheets 即可完成家族資料更新。
            </p>
          </div>
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            onClick={handleResetForm}
          >
            <IconReset size={18} />
            <span>重設表單</span>
          </button>
        </div>

        {/* Mode Switch */}
        <div className="admin-mode-switch" role="group" aria-label="操作模式切換">
          <button
            type="button"
            className={`admin-mode-btn ${mode === 'add' ? 'is-active' : ''}`}
            aria-pressed={mode === 'add'}
            onClick={() => handleSwitchMode('add')}
          >
            <IconUserPlus size={18} />
            <span>新增家族成員（自動編號 {nextAutoId}）</span>
          </button>
          <button
            type="button"
            className={`admin-mode-btn ${mode === 'edit' ? 'is-active' : ''}`}
            aria-pressed={mode === 'edit'}
            onClick={() => handleSwitchMode('edit')}
          >
            <IconEdit size={18} />
            <span>勘誤既有成員</span>
          </button>
        </div>

        {/* Edit Mode Target Picker */}
        {mode === 'edit' && (
          <div className="admin-callout admin-callout--info">
            <div className="admin-callout-body">
              <SearchableMemberField
                id="admin-edit-target"
                label="選擇要勘誤的既有成員"
                members={graph.members}
                selectedId={selectedEditId}
                emptyOptionLabel="請選擇一位家族成員…"
                onChange={handlePickEditMember}
                hint="選取後會自動帶出該成員現有的 13 欄位資料；修改完畢再貼回 Google Sheets 原列覆蓋即可。"
              />
              {selectedEditId && (
                <div className="admin-inline-actions">
                  <button
                    type="button"
                    className="admin-btn admin-btn--secondary"
                    onClick={() => onFocusMemberInTree(selectedEditId)}
                  >
                    <IconTreeLocate size={18} />
                    <span>在族譜樹檢視此成員</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 1: Identity */}
        <fieldset className="admin-fieldset">
          <legend className="admin-legend">一、基本身分資料</legend>
          <div className="admin-form-grid">
            <div className="admin-field">
              <label className="admin-label" htmlFor="member-id">
                成員編號（id）<span className="admin-required-mark">*</span>
              </label>
              <input
                id="member-id"
                type="text"
                className="admin-input admin-input--mono tabular-nums"
                value={draft.id}
                readOnly={mode === 'edit'}
                onChange={(e) => setDraft((prev) => ({ ...prev, id: e.target.value }))}
                placeholder={nextAutoId}
              />
              {mode === 'add' ? (
                isDuplicateIdInAddMode ? (
                  <p className="admin-field-error" role="alert">
                    <IconAlertCircle size={15} />
                    <span>編號 {draft.id} 已存在於族譜中，建議改回 {nextAutoId} 避免衝突。</span>
                  </p>
                ) : (
                  <p className="admin-field-hint">
                    系統已自動計算下一個流水號 <code className="admin-code">{nextAutoId}</code>。
                  </p>
                )
              ) : (
                <p className="admin-field-hint">勘誤模式固定沿用原編號，以確保父母與配偶關聯不中斷。</p>
              )}
            </div>

            <div className="admin-field">
              <label className="admin-label" htmlFor="member-name">
                姓名<span className="admin-required-mark">*</span>
              </label>
              <input
                id="member-name"
                type="text"
                className="admin-input"
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="例如：潘進財、佬祖.魯魯安.達拉拔丹"
              />
              <p className="admin-field-hint">
                請填寫純姓名（支援異體字與長姓名）；若已歿請改勾下方「已歿」，勿加「(歿)」。
              </p>
            </div>

            <div className="admin-field">
              <label className="admin-label" htmlFor="member-alt-name">
                原名或別名（族語羅馬拼音）
              </label>
              <input
                id="member-alt-name"
                type="text"
                className="admin-input"
                value={draft.altName}
                onChange={(e) => setDraft((prev) => ({ ...prev, altName: e.target.value }))}
                placeholder="例如：Paqerilas vencilj、Selep"
              />
              <p className="admin-field-hint">將以雙語副標呈現於族譜卡片與聚會展示頁。</p>
            </div>

            <div className="admin-field">
              <label className="admin-label" htmlFor="member-birth-year">
                出生年（西元四碼）
              </label>
              <input
                id="member-birth-year"
                type="text"
                inputMode="numeric"
                maxLength={10}
                className="admin-input tabular-nums"
                value={draft.birthYear}
                onChange={(e) => setDraft((prev) => ({ ...prev, birthYear: e.target.value }))}
                placeholder="例如：1985（未知可留空）"
              />
            </div>

            <div className="admin-field">
              <span className="admin-label" id="member-gender-label">
                性別
              </span>
              <div
                className="admin-segmented"
                role="radiogroup"
                aria-labelledby="member-gender-label"
              >
                {(
                  [
                    { value: '', label: '未填' },
                    { value: '男', label: '男' },
                    { value: '女', label: '女' },
                  ] as Array<{ value: Gender; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    role="radio"
                    aria-checked={draft.gender === opt.value}
                    className={`admin-segmented-btn ${draft.gender === opt.value ? 'is-active' : ''}`}
                    onClick={() => setDraft((prev) => ({ ...prev, gender: opt.value }))}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="admin-field">
              <span className="admin-label">追思標記（已歿）</span>
              <label className="admin-toggle-label" htmlFor="member-deceased">
                <input
                  id="member-deceased"
                  type="checkbox"
                  className="admin-checkbox"
                  checked={draft.isDeceased}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, isDeceased: e.target.checked }))
                  }
                />
                <span className="admin-toggle-text">
                  <IconDeceasedMark size={16} />
                  <span>{draft.isDeceased ? '已歿（試算表填入「是」）' : '在世（試算表留空）'}</span>
                </span>
              </label>
            </div>
          </div>
        </fieldset>

        {/* Section 2: Kinship & Lineage */}
        <fieldset className="admin-fieldset">
          <legend className="admin-legend">二、血緣關聯、支系與世代</legend>

          <div className="admin-form-grid">
            <SearchableMemberField
              id="member-parent-1"
              label="父母 1（主親）"
              members={graph.members}
              selectedId={parent1Id}
              excludeIds={[draft.id, parent2Id].filter(Boolean)}
              emptyOptionLabel="無（獨立根節點或嫁娶入籍配偶）"
              onChange={(pid) => applyParentChange(pid, parent2Id)}
              hint="選取父母後，系統會自動計算子女世代與建議所屬支系。"
            />

            <div className="admin-field-stack">
              <SearchableMemberField
                id="member-parent-2"
                label="父母 2（另一位雙親，可留空）"
                members={graph.members}
                selectedId={parent2Id}
                excludeIds={[draft.id, parent1Id].filter(Boolean)}
                emptyOptionLabel="無（單親或未填第二位）"
                onChange={(pid) => applyParentChange(parent1Id, pid)}
                hint="雙親會自動以半形分號「;」串接（例如 P021;P022）。"
              />
              {suggestedSecondParent && (
                <button
                  type="button"
                  className="admin-btn admin-btn--suggestion"
                  onClick={() => applyParentChange(parent1Id, suggestedSecondParent.id)}
                >
                  <IconSparkles size={16} />
                  <span>
                    一鍵帶入 {parent1Member?.name} 的配偶：{suggestedSecondParent.name}（
                    {suggestedSecondParent.id}）
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Computed parentIds summary */}
          <div className="admin-computed-bar">
            <span className="admin-computed-label">自動產生「父母id」欄：</span>
            <code className="admin-code admin-code--strong tabular-nums">
              {parentIdJoined || '（留空）'}
            </code>
            {autoSuggestNotice && (
              <span className="admin-suggest-badge" role="status">
                <IconSparkles size={14} />
                <span>{autoSuggestNotice}</span>
              </span>
            )}
          </div>

          {/* Branch & Generation */}
          <div className="admin-form-grid">
            <div className="admin-field">
              <label className="admin-label" htmlFor="member-branch">
                所屬支系<span className="admin-required-mark">*</span>
              </label>
              <select
                id="member-branch"
                className="admin-select"
                value={customBranchMode ? CUSTOM_BRANCH_VALUE : draft.branch}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === CUSTOM_BRANCH_VALUE) {
                    setCustomBranchMode(true);
                  } else {
                    setCustomBranchMode(false);
                    setCustomBranchText('');
                    setDraft((prev) => ({ ...prev, branch: val as BranchName }));
                  }
                }}
              >
                {draft.id === VIRTUAL_ROOT_ID && <option value="潘家主幹">潘家主幹</option>}
                {allBranches.map((branch) => (
                  <option key={branch} value={branch}>
                    {branch}
                  </option>
                ))}
                <option value={CUSTOM_BRANCH_VALUE}>＋ 自訂新支系名稱…</option>
              </select>
              {customBranchMode && (
                <input
                  type="text"
                  className="admin-input admin-input--mt"
                  value={customBranchText}
                  onChange={(e) => setCustomBranchText(e.target.value)}
                  placeholder="請輸入新支系名稱，例如：〇〇支系"
                  aria-label="自訂新支系名稱"
                />
              )}
            </div>

            <div className="admin-field">
              <label className="admin-label" htmlFor="member-generation">
                世代<span className="admin-required-mark">*</span>
              </label>
              <select
                id="member-generation"
                className="admin-select tabular-nums"
                value={String(draft.generation)}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    generation: Number(e.target.value),
                  }))
                }
              >
                {draft.id === VIRTUAL_ROOT_ID && <option value="0">第 0 代（系統先祖根節點）</option>}
                <option value="1">第 1 代（長輩／創始手足）</option>
                <option value="2">第 2 代</option>
                <option value="3">第 3 代</option>
                <option value="4">第 4 代</option>
                <option value="5">第 5 代（新生代擴充）</option>
                <option value="6">第 6 代（未來世代）</option>
              </select>
            </div>
          </div>

          {/* Spouse selector */}
          <div className="admin-spouse-section">
            <SearchableMemberField
              id="member-spouse-1"
              label="配偶（可留空）"
              members={graph.realMembers}
              selectedId={spouse1Id}
              excludeIds={[draft.id, parent1Id, parent2Id, spouse2Id].filter(Boolean)}
              emptyOptionLabel="無配偶／未婚"
              onChange={(sid) => applySpouseChange(sid, spouse2Id)}
              hint="選取配偶後，請務必參考右側「雙向配偶同步提醒」，同時更新配偶該列的配偶id。"
            />

            {spouse1Id && !showSecondSpouse && (
              <button
                type="button"
                className="admin-btn admin-btn--ghost admin-btn--compact"
                onClick={() => setShowSecondSpouse(true)}
              >
                <IconUsers size={16} />
                <span>新增第二位配偶紀錄（選填）</span>
              </button>
            )}

            {showSecondSpouse && (
              <SearchableMemberField
                id="member-spouse-2"
                label="第二位配偶（多段婚姻紀錄，選填）"
                members={graph.realMembers}
                selectedId={spouse2Id}
                excludeIds={[draft.id, parent1Id, parent2Id, spouse1Id].filter(Boolean)}
                emptyOptionLabel="無第二位配偶"
                onChange={(sid) => applySpouseChange(spouse1Id, sid)}
                hint="多筆配偶 ID 會自動以半形分號「;」隔開。"
              />
            )}

            {/* Bidirectional Spouse Reminder */}
            {selectedSpouseMembers.length > 0 && (
              <div className="admin-callout admin-callout--warning" role="status">
                <IconAlertTriangle size={20} className="admin-callout-icon" />
                <div className="admin-callout-body">
                  <h3 className="admin-callout-title">雙向配偶同步提醒（重要）</h3>
                  <p className="admin-callout-text">
                    族譜系統規定夫妻須雙向互填 <code className="admin-code">配偶id</code>
                    ，否則資料健檢會顯示單向配偶警告。貼上本列後，請記得同步檢查以下配偶列：
                  </p>
                  <ul className="admin-reminder-list">
                    {selectedSpouseMembers.map((spouse, idx) => {
                      const alreadyLinked = spouse.spouseIds.includes(effectiveDraft.id);
                      const expectedSpouseField = alreadyLinked
                        ? spouse.spouseIds.join(';')
                        : [...spouse.spouseIds, effectiveDraft.id].filter(Boolean).join(';');
                      return (
                        <li key={`${spouse.id}-${idx}`} className="admin-reminder-item">
                          <span className="admin-reminder-member">
                            <code className="admin-code tabular-nums">{spouse.id}</code>{' '}
                            <strong>{spouse.name}</strong>
                          </span>
                          {alreadyLinked ? (
                            <span className="admin-badge admin-badge--success">
                              <IconCheck size={14} />
                              <span>已互填一致</span>
                            </span>
                          ) : (
                            <span className="admin-reminder-action">
                              請在該列「配偶id」欄補填為：
                              <code className="admin-code admin-code--strong tabular-nums">
                                {expectedSpouseField}
                              </code>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </fieldset>

        {/* Section 3: Photo, Bio & Note */}
        <fieldset className="admin-fieldset">
          <legend className="admin-legend">三、照片、生平簡介與維護備註</legend>
          <div className="admin-field">
            <label className="admin-label" htmlFor="member-photo">
              照片檔名（對應 public/assets/photos/）
            </label>
            <div className="admin-input-with-btn">
              <input
                id="member-photo"
                type="text"
                className="admin-input admin-input--mono"
                value={draft.photoFile}
                onChange={(e) => setDraft((prev) => ({ ...prev, photoFile: e.target.value }))}
                placeholder={`建議命名：${suggestedPhotoName}`}
              />
              <button
                type="button"
                className="admin-btn admin-btn--secondary"
                onClick={() => setDraft((prev) => ({ ...prev, photoFile: suggestedPhotoName }))}
              >
                <IconPhoto size={18} />
                <span>帶入 {suggestedPhotoName}</span>
              </button>
            </div>
            <p className="admin-field-hint">
              無照片時可留空，系統將自動顯示典藏預設人像圖示。
            </p>
          </div>

          <div className="admin-field">
            <label className="admin-label" htmlFor="member-bio">
              生平簡介（顯示於成員詳情與聚會動態展示頁）
            </label>
            <textarea
              id="member-bio"
              rows={3}
              className="admin-textarea"
              value={draft.bio}
              onChange={(e) => setDraft((prev) => ({ ...prev, bio: e.target.value }))}
              placeholder="可記錄家族故事、興趣、居住地或想留給後代的話（建議 20–120 字）"
            />
          </div>

          <div className="admin-field">
            <label className="admin-label" htmlFor="member-note">
              維護備註（僅供族譜維護者參考）
            </label>
            <textarea
              id="member-note"
              rows={2}
              className="admin-textarea"
              value={draft.note}
              onChange={(e) => setDraft((prev) => ({ ...prev, note: e.target.value }))}
              placeholder="例如：獨立支系說明、資料待確認項目"
            />
          </div>
        </fieldset>
      </div>

      {/* Right Column: Live Card Preview + Copy TSV Output */}
      <div className="admin-helper-sidebar">
        {/* Live Genealogy Card Preview */}
        <section className="admin-panel-card" aria-labelledby="preview-card-heading">
          <div className="admin-panel-header admin-panel-header--compact">
            <h3 id="preview-card-heading" className="admin-card-title">
              族譜卡片即時預覽
            </h3>
            <span className="admin-badge admin-badge--neutral tabular-nums">
              {effectiveDraft.id || '未編號'}
            </span>
          </div>

          <div className="admin-preview-stage">
            <article
              className={`admin-preview-node admin-preview-node--gen-${genStyleKey} ${
                effectiveDraft.isDeceased ? 'is-deceased' : ''
              }`}
            >
              <div className="admin-preview-node-top">
                <span className={`admin-gen-pill admin-gen-pill--gen-${genStyleKey}`}>
                  {effectiveDraft.generation === 0
                    ? '先祖根節點'
                    : `第 ${effectiveDraft.generation} 代`}
                </span>
                {effectiveDraft.isDeceased && (
                  <span className="admin-deceased-pill">
                    <IconDeceasedMark size={14} />
                    <span>已歿</span>
                  </span>
                )}
              </div>

              <div className="admin-preview-identity">
                <p className="admin-preview-name">{previewName}</p>
                {effectiveDraft.altName && (
                  <p className="admin-preview-alt-name">{effectiveDraft.altName}</p>
                )}
              </div>

              <div className="admin-preview-meta">
                <span className="admin-preview-branch">
                  {effectiveDraft.branch || '（未選支系）'}
                </span>
                {(effectiveDraft.gender || effectiveDraft.birthYear) && (
                  <span className="admin-preview-submeta tabular-nums">
                    {[
                      effectiveDraft.gender,
                      effectiveDraft.birthYear ? `${effectiveDraft.birthYear} 年生` : '',
                    ]
                      .filter(Boolean)
                      .join(' ・ ')}
                  </span>
                )}
              </div>

              {(parent1Member || parent2Member || selectedSpouseMembers.length > 0) && (
                <div className="admin-preview-relations">
                  {(parent1Member || parent2Member) && (
                    <p className="admin-preview-rel-line">
                      <span className="admin-preview-rel-key">父母：</span>
                      <span>
                        {[parent1Member, parent2Member]
                          .filter((m): m is FamilyMember => Boolean(m))
                          .map((m) => m.name)
                          .join('、')}
                      </span>
                    </p>
                  )}
                  {selectedSpouseMembers.length > 0 && (
                    <p className="admin-preview-rel-line">
                      <span className="admin-preview-rel-key">配偶：</span>
                      <span>{selectedSpouseMembers.map((m) => m.name).join('、')}</span>
                    </p>
                  )}
                </div>
              )}

              {effectiveDraft.bio && (
                <p className="admin-preview-bio">{effectiveDraft.bio}</p>
              )}
            </article>
          </div>
        </section>

        {/* One-Click Copy TSV Row */}
        <section className="admin-panel-card" aria-labelledby="tsv-export-heading">
          <div className="admin-panel-header admin-panel-header--compact">
            <h3 id="tsv-export-heading" className="admin-card-title">
              貼回 Google Sheets 試算表列
            </h3>
            <span className="admin-badge admin-badge--info tabular-nums">13 欄位</span>
          </div>

          {!effectiveDraft.name && (
            <div className="admin-callout admin-callout--warning admin-callout--compact">
              <IconAlertTriangle size={18} className="admin-callout-icon" />
              <p className="admin-callout-text">
                尚未填寫「姓名」，請補填姓名後再複製貼回試算表。
              </p>
            </div>
          )}

          <button
            type="button"
            className="admin-btn admin-btn--primary admin-btn--full"
            onClick={handleCopyTsv}
            disabled={!effectiveDraft.id}
          >
            {copyStatus === 'copied' ? <IconCheck size={20} /> : <IconCopy size={20} />}
            <span>
              {copyStatus === 'copied'
                ? '已複製！請至試算表 A 欄按貼上（Ctrl+V / Cmd+V）'
                : '複製試算表列（Tab 分隔）'}
            </span>
          </button>

          {copyStatus === 'copied' && (
            <div className="admin-toast admin-toast--success" role="status" aria-live="polite">
              <IconCheck size={18} />
              <span>
                已複製 13 欄位資料。在 Google Sheets 點一下
                {mode === 'add' ? '最下方空白列的 A 欄' : `原編號 ${effectiveDraft.id} 那一列的 A 欄`}
                並按貼上，所有欄位會自動對齊填入！
              </span>
            </div>
          )}

          {copyStatus === 'fallback' && (
            <div className="admin-toast admin-toast--warning" role="status" aria-live="polite">
              <IconAlertTriangle size={18} />
              <span>瀏覽器未允許自動剪貼簿存取，已為您全選下方文字框，請按 Ctrl+C / Cmd+C 手動複製。</span>
            </div>
          )}

          <div className="admin-field">
            <label className="admin-label" htmlFor="admin-tsv-preview">
              試算表 Tab 分隔原始列（可直接點選全選複製）
            </label>
            <textarea
              id="admin-tsv-preview"
              ref={tsvTextareaRef}
              readOnly
              rows={3}
              className="admin-textarea admin-textarea--mono"
              value={tsvRow}
              onFocus={(e) => e.currentTarget.select()}
            />
          </div>

          <details className="admin-details">
            <summary className="admin-details-summary">檢視 13 欄位逐欄對照</summary>
            <dl className="admin-tsv-grid">
              {CSV_HEADERS.map((header, idx) => (
                <div key={header} className="admin-tsv-cell">
                  <dt className="admin-tsv-header">
                    <span className="admin-tsv-col-idx tabular-nums">
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{header}</span>
                  </dt>
                  <dd className="admin-tsv-val">
                    {tsvCells[idx] ? (
                      <code className="admin-code">{tsvCells[idx]}</code>
                    ) : (
                      <span className="admin-muted-text">（留空）</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </details>

          {spouseIdJoined && (
            <p className="admin-field-hint">
              提醒：完成貼上後，別忘了同步更新配偶列（<code className="admin-code">{spouseIdJoined}</code>）的「配偶id」欄。
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
