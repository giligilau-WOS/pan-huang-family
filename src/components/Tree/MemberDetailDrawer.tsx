import { useEffect, useState } from 'react';
import type { FamilyGraph, FamilyMember } from '../../types/family';
import { cleanDisplayText, getGenerationLabel } from './treeLayout';
import {
  CloseIcon,
  DeceasedHaloIcon,
  EditMemberIcon,
  FocusTargetIcon,
  PortraitFallbackSvg,
} from './TreeIcons';

export interface MemberDetailDrawerProps {
  graph: FamilyGraph;
  member: FamilyMember | null;
  onClose: () => void;
  onSelectRelative: (memberId: string) => void;
  onCenterOnMember: (memberId: string) => void;
  onOpenAdminForMember?: (memberId: string) => void;
}

function getGenBadgeClass(generation: number): string {
  if (generation <= 0) return 'tree-drawer__gen-badge--0';
  if (generation === 1) return 'tree-drawer__gen-badge--1';
  if (generation === 2) return 'tree-drawer__gen-badge--2';
  if (generation === 3) return 'tree-drawer__gen-badge--3';
  return 'tree-drawer__gen-badge--4';
}

function resolvePhotoUrl(photoFile: string): string {
  const trimmed = photoFile.trim();
  if (!trimmed) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanFile = trimmed.replace(/^\/+/, '');
  return `${normalizedBase}assets/photos/${encodeURIComponent(cleanFile)}`;
}

interface RelativeGroupProps {
  title: string;
  members: FamilyMember[];
  onSelect: (memberId: string) => void;
}

function RelativeGroup({ title, members, onSelect }: RelativeGroupProps) {
  if (members.length === 0) {
    return null;
  }

  return (
    <section className="tree-drawer__rel-group" aria-label={title}>
      <h3 className="tree-drawer__section-title">
        <span>{title}</span>
        <span className="tree-drawer__count tabular-nums">{members.length}</span>
      </h3>
      <div className="tree-drawer__chip-list">
        {members.map((rel) => {
          const alt = rel.altName.trim();
          return (
            <button
              key={rel.id}
              type="button"
              className={`tree-drawer__rel-chip ${rel.isDeceased ? 'is-deceased' : ''}`}
              onClick={() => onSelect(rel.id)}
              aria-label={`跳轉至${title}：${rel.name}${alt ? `（${alt}）` : ''}${rel.isDeceased ? '，已歿' : ''}`}
            >
              <span className="tree-drawer__rel-chip-names">
                <span className="tree-drawer__rel-chip-name rare-han-text">
                  {rel.name}
                </span>
                {alt && (
                  <span
                    className="tree-drawer__rel-chip-alt bilingual-alt-name"
                    lang="pwn"
                  >
                    {alt}
                  </span>
                )}
              </span>
              <span className="tree-drawer__rel-chip-meta">
                {rel.isDeceased && (
                  <span className="tree-drawer__mini-deceased" title="已歿">
                    <DeceasedHaloIcon size={12} />
                    <span>故</span>
                  </span>
                )}
                <span className="tree-drawer__rel-chip-gen">
                  {getGenerationLabel(rel.generation)}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function MemberDetailDrawer({
  graph,
  member,
  onClose,
  onSelectRelative,
  onCenterOnMember,
  onOpenAdminForMember,
}: MemberDetailDrawerProps) {
  const [photoFailed, setPhotoFailed] = useState(false);

  useEffect(() => {
    setPhotoFailed(false);
  }, [member?.id, member?.photoFile]);

  useEffect(() => {
    if (!member) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [member, onClose]);

  if (!member) {
    return null;
  }

  const parents = graph.getParents(member.id);
  const spouses = graph.getSpouses(member.id);
  const children = graph.getChildren(member.id);
  const siblings = graph.getSiblings(member.id);

  const altName = member.altName.trim();
  const bio = cleanDisplayText(member.bio);
  const note = cleanDisplayText(member.note);
  const birthYear = member.birthYear.trim();
  const photoUrl = resolvePhotoUrl(member.photoFile);
  const showPhoto = Boolean(photoUrl && !photoFailed);
  const genLabel = getGenerationLabel(member.generation);

  return (
    <>
      <div
        className="tree-drawer-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className="tree-drawer"
        role="dialog"
        aria-modal="false"
        aria-labelledby="tree-drawer-member-name"
        data-testid="member-detail-drawer"
      >
        <div className="tree-drawer__header">
          <div className="tree-drawer__header-badges">
            <span
              className={`tree-drawer__gen-badge ${getGenBadgeClass(member.generation)}`}
            >
              {genLabel}
            </span>
            <span className="tree-drawer__id tabular-nums">{member.id}</span>
            {member.isDeceased && (
              <span className="tree-drawer__deceased-pill">
                <DeceasedHaloIcon size={14} />
                <span>已歿</span>
              </span>
            )}
          </div>
          <button
            type="button"
            className="tree-drawer__close-btn"
            onClick={onClose}
            aria-label="關閉成員詳情面板"
          >
            <CloseIcon size={20} />
          </button>
        </div>

        <div className="tree-drawer__body">
          <div className="tree-drawer__profile">
            <div className="tree-drawer__portrait" aria-hidden={!showPhoto}>
              {showPhoto ? (
                <img
                  className="tree-drawer__portrait-img"
                  src={photoUrl}
                  alt={`${member.name} 的照片`}
                  onError={() => setPhotoFailed(true)}
                />
              ) : (
                <div className="tree-drawer__portrait-fallback">
                  <PortraitFallbackSvg size={64} />
                </div>
              )}
            </div>

            <div className="tree-drawer__identity">
              <h2
                id="tree-drawer-member-name"
                className="tree-drawer__name rare-han-text"
              >
                {member.name}
              </h2>
              {altName && (
                <p className="tree-drawer__alt-name bilingual-alt-name" lang="pwn">
                  {altName}
                </p>
              )}
              <p className="tree-drawer__branch-tag">{member.branch}</p>
            </div>
          </div>

          <dl className="tree-drawer__facts">
            <div className="tree-drawer__fact">
              <dt>世代</dt>
              <dd>{genLabel}</dd>
            </div>
            <div className="tree-drawer__fact">
              <dt>性別</dt>
              <dd>{member.gender || '未註明'}</dd>
            </div>
            <div className="tree-drawer__fact">
              <dt>出生年</dt>
              <dd className="tabular-nums">
                {birthYear ? `西元 ${birthYear} 年` : '未註明'}
              </dd>
            </div>
            <div className="tree-drawer__fact">
              <dt>狀態</dt>
              <dd>{member.isDeceased ? '已歿（追思紀念）' : '在世'}</dd>
            </div>
          </dl>

          {bio ? (
            <section className="tree-drawer__text-block" aria-label="生平簡介">
              <h3 className="tree-drawer__section-title">生平簡介</h3>
              <p className="tree-drawer__prose">{bio}</p>
            </section>
          ) : (
            <section className="tree-drawer__text-block" aria-label="生平簡介">
              <h3 className="tree-drawer__section-title">生平簡介</h3>
              <p className="tree-drawer__prose-empty">
                尚無生平簡介，歡迎透過下方「新增子女／勘誤」補充家族故事。
              </p>
            </section>
          )}

          {note && (
            <section className="tree-drawer__text-block" aria-label="備註">
              <h3 className="tree-drawer__section-title">備註</h3>
              <p className="tree-drawer__prose">{note}</p>
            </section>
          )}

          <div className="tree-drawer__relatives">
            <RelativeGroup
              title="父母"
              members={parents}
              onSelect={onSelectRelative}
            />
            <RelativeGroup
              title="配偶"
              members={spouses}
              onSelect={onSelectRelative}
            />
            <RelativeGroup
              title="子女"
              members={children}
              onSelect={onSelectRelative}
            />
            <RelativeGroup
              title="手足"
              members={siblings}
              onSelect={onSelectRelative}
            />
          </div>
        </div>

        <div className="tree-drawer__footer">
          <button
            type="button"
            className="tree-drawer__action-btn tree-drawer__action-btn--secondary"
            onClick={() => onCenterOnMember(member.id)}
          >
            <FocusTargetIcon size={18} />
            <span>置中定位</span>
          </button>

          {onOpenAdminForMember && (
            <button
              type="button"
              className="tree-drawer__action-btn tree-drawer__action-btn--primary"
              onClick={() => onOpenAdminForMember(member.id)}
            >
              <EditMemberIcon size={18} />
              <span>新增子女／勘誤</span>
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
