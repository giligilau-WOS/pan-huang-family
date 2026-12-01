import { memo } from 'react';
import type { PositionedMemberCard } from './treeLayout';
import { getGenerationLabel } from './treeLayout';
import { DeceasedHaloIcon } from './TreeIcons';

export interface MemberCardProps {
  card: PositionedMemberCard;
  isSelected: boolean;
  isHighlighted: boolean;
  onSelect: (memberId: string) => void;
}

function getGenerationClass(generation: number): string {
  if (generation <= 0) {
    return 'tree-card--gen-0';
  }
  if (generation === 1) {
    return 'tree-card--gen-1';
  }
  if (generation === 2) {
    return 'tree-card--gen-2';
  }
  if (generation === 3) {
    return 'tree-card--gen-3';
  }
  return 'tree-card--gen-4';
}

export const MemberCard = memo(function MemberCard({
  card,
  isSelected,
  isHighlighted,
  onSelect,
}: MemberCardProps) {
  const { member } = card;
  const genLabel = getGenerationLabel(member.generation);
  const altName = member.altName.trim();
  const birthYear = member.birthYear.trim();

  const ariaParts = [
    member.name,
    altName ? `原名或別名 ${altName}` : '',
    genLabel,
    member.branch,
    member.isDeceased ? '已歿' : '',
    birthYear ? `${birthYear}年生` : '',
    '點擊檢視詳情',
  ].filter(Boolean);

  const classNames = [
    'tree-card',
    getGenerationClass(member.generation),
    member.isDeceased ? 'is-deceased' : '',
    member.isVirtualRoot ? 'is-virtual-root' : '',
    !card.isPrimary ? 'is-spouse' : '',
    isSelected ? 'is-selected' : '',
    isHighlighted ? 'is-highlighted' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={classNames}
      style={{
        left: `${card.x}px`,
        top: `${card.y}px`,
        width: `${card.width}px`,
        minHeight: `${card.height}px`,
      }}
      onClick={() => onSelect(member.id)}
      aria-pressed={isSelected}
      aria-label={ariaParts.join('，')}
      data-member-id={member.id}
      data-generation={member.generation}
      data-deceased={member.isDeceased ? 'true' : 'false'}
      data-selected={isSelected ? 'true' : 'false'}
    >
      <span className="tree-card__meta">
        <span className="tree-card__gen-badge">{genLabel}</span>
        <span className="tree-card__meta-right">
          {member.isDeceased && (
            <span className="tree-card__deceased-badge" title="已歿">
              <DeceasedHaloIcon size={13} />
              <span>故</span>
            </span>
          )}
          <span className="tree-card__id tabular-nums">{member.id}</span>
        </span>
      </span>

      <span className="tree-card__names">
        <span className="tree-card__name rare-han-text">{member.name}</span>
        {altName && (
          <span className="tree-card__alt-name bilingual-alt-name" lang="pwn">
            {altName}
          </span>
        )}
      </span>

      {(birthYear || member.isVirtualRoot) && (
        <span className="tree-card__footer">
          {birthYear && (
            <span className="tree-card__birth tabular-nums">{birthYear} 年生</span>
          )}
          {member.isVirtualRoot && (
            <span className="tree-card__root-hint">宗族先祖根節點</span>
          )}
        </span>
      )}
    </button>
  );
});
