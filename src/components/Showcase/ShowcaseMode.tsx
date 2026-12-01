import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
} from 'react';
import {
  DISPLAY_BRANCH_ORDER,
  type BranchName,
  type BranchStat,
  type FamilyGraph,
  type FamilyMember,
  type ThemeMode,
} from '../../types/family';
import {
  DeceasedHaloIcon,
  DefaultPortraitSvg,
  FamilyCrestSvg,
  GenerationBadgeSvg,
  HeritageFrameSvg,
  ShowcaseAmbientIcon,
  ShowcaseBranchIcon,
  ShowcaseCulturalIcon,
  ShowcaseExitIcon,
  ShowcaseFocusTreeIcon,
  ShowcaseNextIcon,
  ShowcasePauseIcon,
  ShowcasePlayIcon,
  ShowcasePortraitToggleIcon,
  ShowcasePrevIcon,
  ShowcaseThemeIcon,
} from './FamilyOrnaments';
import './ShowcaseMode.css';

export interface ShowcaseModeProps {
  graph: FamilyGraph;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onFocusMemberInTree: (memberId: string) => void;
  onExitShowcase: () => void;
}

type ShowcaseSection =
  | 'welcome'
  | 'stats'
  | 'branches'
  | 'memorial'
  | 'cultural'
  | 'stories';

type ShowcaseSlide =
  | {
      id: 'welcome';
      type: 'welcome';
      section: 'welcome';
    }
  | {
      id: 'stats';
      type: 'stats';
      section: 'stats';
    }
  | {
      id: string;
      type: 'branch';
      section: 'branches';
      branchStat: BranchStat;
      branchIndex: number;
    }
  | {
      id: 'memorial';
      type: 'memorial';
      section: 'memorial';
    }
  | {
      id: 'cultural';
      type: 'cultural';
      section: 'cultural';
    }
  | {
      id: string;
      type: 'member';
      section: 'stories';
      member: FamilyMember;
      generationTitle: string;
    };

interface BranchGen3Lineage {
  member: FamilyMember;
  spouses: FamilyMember[];
  gen4Children: Array<{
    member: FamilyMember;
    spouses: FamilyMember[];
  }>;
}

interface BranchGen2Unit {
  unitKey: string;
  primary: FamilyMember;
  spouses: FamilyMember[];
  gen3Lineages: BranchGen3Lineage[];
}

interface BranchPanoramaData {
  founders: Array<{
    unitKey: string;
    primary: FamilyMember;
    spouses: FamilyMember[];
  }>;
  gen2Units: BranchGen2Unit[];
  unlinkedMembers: FamilyMember[];
  primaryFocusMember: FamilyMember | null;
}

interface CulturalHighlightItem {
  member: FamilyMember;
  reasonTag: string;
}

const SLIDE_INTERVAL_MS = 7500;
const MAX_FEATURED_PER_GENERATION = 4;
const RARE_HANZI_PATTERN = /[㨗荲姷蓒姸琹]/;

const GENERATION_THEMES: Record<number, string> = {
  1: '開枝散葉・第一代長輩',
  2: '承先啟後・第二代中堅',
  3: '枝繁葉茂・第三代傳承',
  4: '薪火相傳・第四代新芽',
};

/**
 * 過濾資料中僅含標點或括號之殘留佔位字元（例如 "," 或 "],["）
 */
export function sanitizeShowcaseText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const meaningful = trimmed.replace(
    /[\s,，、.;；:：[\]()（）「」『』"'`~—–\-_]+/g,
    '',
  );
  return meaningful.length === 0 ? '' : trimmed;
}

function getGenerationHeadline(generation: number): string {
  return GENERATION_THEMES[generation] ?? `世代故事・第 ${generation} 代`;
}

function scoreMemberForShowcase(member: FamilyMember, graph: FamilyGraph): number {
  let score = 0;
  const cleanBio = sanitizeShowcaseText(member.bio);
  const cleanNote = sanitizeShowcaseText(member.note);
  const childrenCount = graph.getChildren(member.id).length;

  if (member.photoFile.trim().length > 0) score += 100;
  if (cleanBio.length > 0) score += 80;
  if (member.altName.trim().length > 0) {
    score += 55;
    if (member.altName.trim().includes(' ')) score += 10;
  }
  if (Array.from(member.name.trim()).length >= 6) score += 52;
  if (RARE_HANZI_PATTERN.test(member.name)) score += 45;
  if (member.birthYear.trim().length > 0) score += 30;
  if (cleanNote.length > 0) score += 20;
  if (member.generation === 1 && childrenCount > 0) score += 32;
  if (member.generation === 1 && member.parentIds.length === 0 && childrenCount > 0) {
    score += 18;
  }
  if (member.isDeceased && member.generation <= 2) score += 14;
  if (childrenCount > 0) score += Math.min(childrenCount * 2, 10);

  return score;
}

/**
 * 依世代 1 -> 4 精選代表性成員（僅在「人像特寫」切換開啟時附加於展演尾段）
 */
function buildCuratedMemberSlides(graph: FamilyGraph): ShowcaseSlide[] {
  const maxGen = Math.max(4, graph.stats.maxGeneration);
  const slides: ShowcaseSlide[] = [];

  for (let gen = 1; gen <= maxGen; gen += 1) {
    const candidates = graph.realMembers
      .filter((m) => m.generation === gen)
      .sort((a, b) => {
        const diff = scoreMemberForShowcase(b, graph) - scoreMemberForShowcase(a, graph);
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id, 'en');
      });

    if (candidates.length === 0) continue;

    const picked: FamilyMember[] = [];
    const pickedIds = new Set<string>();

    const tryPick = (predicate: (m: FamilyMember) => boolean) => {
      if (picked.length >= MAX_FEATURED_PER_GENERATION) return;
      const found = candidates.find((m) => !pickedIds.has(m.id) && predicate(m));
      if (found) {
        picked.push(found);
        pickedIds.add(found.id);
      }
    };

    tryPick(
      (m) => m.photoFile.trim().length > 0 || sanitizeShowcaseText(m.bio).length > 0,
    );
    tryPick((m) => m.altName.trim().includes(' '));
    tryPick((m) => Array.from(m.name.trim()).length >= 6);
    tryPick((m) => RARE_HANZI_PATTERN.test(m.name));

    if (gen === 1) {
      const seenBranches = new Set(picked.map((m) => m.branch));
      for (const candidate of candidates) {
        if (picked.length >= MAX_FEATURED_PER_GENERATION) break;
        if (!pickedIds.has(candidate.id) && !seenBranches.has(candidate.branch)) {
          picked.push(candidate);
          pickedIds.add(candidate.id);
          seenBranches.add(candidate.branch);
        }
      }
    }

    for (const candidate of candidates) {
      if (picked.length >= MAX_FEATURED_PER_GENERATION) break;
      if (!pickedIds.has(candidate.id)) {
        picked.push(candidate);
        pickedIds.add(candidate.id);
      }
    }

    for (const member of picked) {
      slides.push({
        id: `member-${member.id}`,
        type: 'member',
        section: 'stories',
        member,
        generationTitle: getGenerationHeadline(gen),
      });
    }
  }

  return slides;
}

function buildGeneratedSummary(member: FamilyMember, graph: FamilyGraph): string {
  const spouses = graph.getSpouses(member.id);
  const parents = graph.getParents(member.id);
  const children = graph.getChildren(member.id);
  const parts: string[] = [];

  parts.push(`屬於「${member.branch}」第 ${member.generation} 代家族成員`);

  if (member.birthYear.trim()) {
    parts.push(`生於西元 ${member.birthYear.trim()} 年`);
  }

  if (parents.length > 0) {
    const parentNames = parents.map((p) => p.name).join('、');
    parts.push(`承襲自${parentNames}一脈`);
  } else if (member.generation === 1) {
    parts.push('為該支系開枝散葉的重要奠基長輩');
  }

  if (spouses.length > 0) {
    const spouseNames = spouses
      .map((s) => (s.altName ? `${s.name}（${s.altName}）` : s.name))
      .join('、');
    parts.push(`與配偶 ${spouseNames} 攜手守護家庭`);
  }

  if (children.length > 0) {
    parts.push(`育有 ${children.length} 位子女延續家族血脈`);
  }

  return `${parts.join('，')}。`;
}

function readReducedMotionPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function sortBranchesForDisplay(branches: BranchStat[]): BranchStat[] {
  const orderMap = new Map<string, number>(
    DISPLAY_BRANCH_ORDER.map((name, idx) => [name, idx]),
  );
  return [...branches].sort((a, b) => {
    const orderA = orderMap.get(a.branch);
    const orderB = orderMap.get(b.branch);
    if (orderA !== undefined && orderB !== undefined) return orderA - orderB;
    if (orderA !== undefined) return -1;
    if (orderB !== undefined) return 1;
    return b.total - a.total;
  });
}

/**
 * 依支系建構完整世系結構（第 1 代創始長輩 -> 第 2 代家庭單元 -> 第 3/4 代子孫），
 * 確保該支系每一位成員皆清晰呈現於正確家族脈絡中。
 */
function buildBranchPanorama(
  branchName: BranchName,
  graph: FamilyGraph,
): BranchPanoramaData {
  const branchMembers = graph.realMembers.filter((m) => m.branch === branchName);
  const renderedIds = new Set<string>();

  const getPairedSpouses = (primary: FamilyMember): FamilyMember[] => {
    const unitId = graph.memberToUnitId.get(primary.id);
    const unit = unitId ? graph.unitsById.get(unitId) : undefined;
    const spouseIds = unit ? unit.spouseIds : primary.spouseIds;
    const result: FamilyMember[] = [];

    for (const sid of spouseIds) {
      const spouse = graph.byId.get(sid);
      if (spouse && spouse.branch === branchName && !renderedIds.has(spouse.id)) {
        result.push(spouse);
        renderedIds.add(spouse.id);
      }
    }
    return result;
  };

  // 1. 第 1 代創始長輩／夫妻
  const founders: BranchPanoramaData['founders'] = [];
  const gen1Members = branchMembers.filter((m) => m.generation === 1);

  for (const m of gen1Members) {
    if (renderedIds.has(m.id)) continue;
    const unitId = graph.memberToUnitId.get(m.id);
    const unit = unitId ? graph.unitsById.get(unitId) : undefined;
    // 若此人為某個 Gen1 單元的配偶，優先等主成員建立夫妻卡
    if (unit && unit.primaryId !== m.id) {
      const primary = graph.byId.get(unit.primaryId);
      if (primary && primary.branch === branchName && primary.generation === 1) {
        continue;
      }
    }

    renderedIds.add(m.id);
    const spouses = getPairedSpouses(m);
    founders.push({
      unitKey: unit?.unitId ?? `founder-${m.id}`,
      primary: m,
      spouses,
    });
  }

  // 若仍有未配對到的 Gen 1 成員，補齊加入
  for (const m of gen1Members) {
    if (!renderedIds.has(m.id)) {
      renderedIds.add(m.id);
      founders.push({
        unitKey: `founder-${m.id}`,
        primary: m,
        spouses: [],
      });
    }
  }

  // 2. 第 2 代家庭單元（含配偶、第 3 代子女與第 4 代孫輩）
  const gen2Units: BranchGen2Unit[] = [];
  const gen2Members = branchMembers.filter((m) => m.generation === 2);

  for (const m of gen2Members) {
    if (renderedIds.has(m.id)) continue;
    const unitId = graph.memberToUnitId.get(m.id);
    const unit = unitId ? graph.unitsById.get(unitId) : undefined;
    if (unit && unit.primaryId !== m.id) {
      const primary = graph.byId.get(unit.primaryId);
      if (primary && primary.branch === branchName && primary.generation === 2) {
        continue;
      }
    }

    renderedIds.add(m.id);
    const spouses = getPairedSpouses(m);

    // 取得該單元下的第 3 代子女單元
    const gen3Lineages: BranchGen3Lineage[] = [];
    const childUnits = unit
      ? unit.childUnitIds
          .map((cid) => graph.unitsById.get(cid))
          .filter((cu): cu is NonNullable<typeof cu> => Boolean(cu))
      : [];

    for (const cu of childUnits) {
      const childPrimary = graph.byId.get(cu.primaryId);
      if (
        !childPrimary ||
        childPrimary.branch !== branchName ||
        renderedIds.has(childPrimary.id)
      ) {
        continue;
      }

      renderedIds.add(childPrimary.id);
      const childSpouses = getPairedSpouses(childPrimary);

      const gen4Children: BranchGen3Lineage['gen4Children'] = [];
      for (const grandUnitId of cu.childUnitIds) {
        const gu = graph.unitsById.get(grandUnitId);
        if (!gu) continue;
        const grandPrimary = graph.byId.get(gu.primaryId);
        if (
          !grandPrimary ||
          grandPrimary.branch !== branchName ||
          renderedIds.has(grandPrimary.id)
        ) {
          continue;
        }
        renderedIds.add(grandPrimary.id);
        const grandSpouses = getPairedSpouses(grandPrimary);
        gen4Children.push({
          member: grandPrimary,
          spouses: grandSpouses,
        });
      }

      gen3Lineages.push({
        member: childPrimary,
        spouses: childSpouses,
        gen4Children,
      });
    }

    // 補充直屬父母指向此成員但尚未納入 unit.childUnitIds 的第 3 代子女
    for (const directChild of graph.getChildren(m.id)) {
      if (
        directChild.branch === branchName &&
        directChild.generation === 3 &&
        !renderedIds.has(directChild.id)
      ) {
        renderedIds.add(directChild.id);
        const childSpouses = getPairedSpouses(directChild);
        const gen4Children: BranchGen3Lineage['gen4Children'] = [];
        for (const grand of graph.getChildren(directChild.id)) {
          if (grand.branch === branchName && !renderedIds.has(grand.id)) {
            renderedIds.add(grand.id);
            gen4Children.push({
              member: grand,
              spouses: getPairedSpouses(grand),
            });
          }
        }
        gen3Lineages.push({
          member: directChild,
          spouses: childSpouses,
          gen4Children,
        });
      }
    }

    gen2Units.push({
      unitKey: unit?.unitId ?? `gen2-${m.id}`,
      primary: m,
      spouses,
      gen3Lineages,
    });
  }

  // 3. 安全網：任何尚未歸入上述單元的支系成員（例如獨立節點或第 3/4 代無第 2 代父節點者）
  const unlinkedMembers = branchMembers.filter((m) => !renderedIds.has(m.id));
  const primaryFocusMember =
    founders[0]?.primary ?? gen2Units[0]?.primary ?? branchMembers[0] ?? null;

  return {
    founders,
    gen2Units,
    unlinkedMembers,
    primaryFocusMember,
  };
}

export function ShowcaseMode({
  graph,
  theme,
  onToggleTheme,
  onFocusMemberInTree,
  onExitShowcase,
}: ShowcaseModeProps) {
  const [showPortraitSlides, setShowPortraitSlides] = useState<boolean>(false);
  const [ambientMode, setAmbientMode] = useState<boolean>(false);

  const orderedBranches = useMemo(
    () => sortBranchesForDisplay(graph.stats.branches),
    [graph.stats.branches],
  );

  const slides = useMemo<ShowcaseSlide[]>(() => {
    const base: ShowcaseSlide[] = [
      { id: 'welcome', type: 'welcome', section: 'welcome' },
      { id: 'stats', type: 'stats', section: 'stats' },
      ...orderedBranches.map((branchStat, idx) => ({
        id: `branch-${branchStat.branch}`,
        type: 'branch' as const,
        section: 'branches' as const,
        branchStat,
        branchIndex: idx + 1,
      })),
      { id: 'memorial', type: 'memorial', section: 'memorial' },
      { id: 'cultural', type: 'cultural', section: 'cultural' },
    ];

    if (showPortraitSlides) {
      base.push(...buildCuratedMemberSlides(graph));
    }

    return base;
  }, [graph, orderedBranches, showPortraitSlides]);

  const branchPanoramas = useMemo(() => {
    const map = new Map<string, BranchPanoramaData>();
    for (const b of orderedBranches) {
      map.set(b.branch, buildBranchPanorama(b.branch, graph));
    }
    return map;
  }, [orderedBranches, graph]);

  const deceasedMembers = useMemo(() => {
    const branchOrder = new Map<string, number>(
      DISPLAY_BRANCH_ORDER.map((name, idx) => [name, idx]),
    );
    return graph.realMembers
      .filter((m) => m.isDeceased)
      .sort((a, b) => {
        if (a.generation !== b.generation) return a.generation - b.generation;
        const ba = branchOrder.get(a.branch) ?? 99;
        const bb = branchOrder.get(b.branch) ?? 99;
        if (ba !== bb) return ba - bb;
        return a.id.localeCompare(b.id, 'en');
      });
  }, [graph.realMembers]);

  const culturalHighlights = useMemo<CulturalHighlightItem[]>(() => {
    const items: CulturalHighlightItem[] = [];
    const seen = new Set<string>();

    // 1. 優先收錄全部具族語／原名紀錄者（9 位）
    for (const m of graph.realMembers) {
      if (m.altName.trim().length > 0) {
        seen.add(m.id);
        const hasRare = RARE_HANZI_PATTERN.test(m.name);
        const isLong = Array.from(m.name.trim()).length >= 6;
        const reasonTag = hasRare
          ? '族語原名・異體字'
          : isLong
            ? '族語原名・長名傳承'
            : '族語原名紀錄';
        items.push({ member: m, reasonTag });
      }
    }

    // 2. 補充代表性長姓名與罕見異體字成員（如 佬祖.魯魯安.達拉拔丹、朴給荲安·伐夫勒安、潘㨗明）
    for (const m of graph.realMembers) {
      if (seen.has(m.id)) continue;
      const isLong = Array.from(m.name.trim()).length >= 6;
      const hasRare = RARE_HANZI_PATTERN.test(m.name);
      if (isLong || hasRare) {
        seen.add(m.id);
        items.push({
          member: m,
          reasonTag: isLong && hasRare
            ? '文化長名・異體字'
            : isLong
              ? '原住民族文化長名'
              : '家族罕見異體字',
        });
      }
    }

    return items;
  }, [graph.realMembers]);

  const generationRows = useMemo(() => {
    const maxGen = Math.max(4, graph.stats.maxGeneration);
    const rows: Array<{ generation: number; count: number }> = [];
    for (let g = 1; g <= maxGen; g += 1) {
      rows.push({
        generation: g,
        count: graph.stats.byGeneration[g] ?? 0,
      });
    }
    return rows;
  }, [graph.stats.byGeneration, graph.stats.maxGeneration]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    readReducedMotionPreference,
  );
  const [manualPaused, setManualPaused] = useState<boolean>(false);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [isFocusWithin, setIsFocusWithin] = useState<boolean>(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.hidden : false,
  );
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, true>>({});

  const isPointerDownRef = useRef(false);

  const safeIndex = slides.length > 0 ? Math.min(activeIndex, slides.length - 1) : 0;
  const currentSlide = slides[safeIndex];

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    setPrefersReducedMotion(mq.matches);

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // 餐敘輪播模式開啟時，游標懸停或焦點不中斷宴會背景自動輪播
  const isPaused = ambientMode
    ? prefersReducedMotion || manualPaused || isTabHidden
    : prefersReducedMotion || manualPaused || isHovered || isFocusWithin || isTabHidden;

  const pauseReasonKey = prefersReducedMotion
    ? 'reduced-motion'
    : isTabHidden
      ? 'hidden'
      : manualPaused
        ? 'manual'
        : !ambientMode && isFocusWithin
          ? 'focus'
          : !ambientMode && isHovered
            ? 'hover'
            : 'playing';

  const pauseStatusLabel =
    pauseReasonKey === 'reduced-motion'
      ? '已暫停（減少動態）'
      : pauseReasonKey === 'hidden'
        ? '已暫停（背景分頁）'
        : pauseReasonKey === 'manual'
          ? '已暫停'
          : pauseReasonKey === 'focus'
            ? '已暫停（焦點操作）'
            : pauseReasonKey === 'hover'
              ? '已暫停（游標懸停）'
              : ambientMode
                ? '餐敘輪播中'
                : '自動輪播中';

  const handleNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  const handlePrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  const handleTogglePlayPause = useCallback(() => {
    if (prefersReducedMotion) {
      setManualPaused(true);
      return;
    }
    if (isPaused) {
      setManualPaused(false);
      setIsFocusWithin(false);
      setIsHovered(false);
    } else {
      setManualPaused(true);
    }
  }, [prefersReducedMotion, isPaused]);

  const handleTogglePortraitSlides = useCallback(() => {
    setShowPortraitSlides((prev) => {
      const next = !prev;
      if (next) {
        const baseCount = 2 + orderedBranches.length + 2;
        setActiveIndex(baseCount);
      }
      return next;
    });
  }, [orderedBranches.length]);

  const handleToggleAmbientMode = useCallback(() => {
    setAmbientMode((prev) => {
      const next = !prev;
      if (next && !prefersReducedMotion) {
        setManualPaused(false);
      }
      return next;
    });
  }, [prefersReducedMotion]);

  const handleJumpToSection = useCallback(
    (section: ShowcaseSection) => {
      const idx = slides.findIndex((s) => s.section === section);
      if (idx >= 0) {
        setActiveIndex(idx);
      }
    },
    [slides],
  );

  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [isPaused, safeIndex, slides.length]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInteractiveElement =
        target !== null &&
        (target.tagName === 'BUTTON' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'A');

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handlePrev();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (ambientMode) {
          setAmbientMode(false);
        } else {
          onExitShowcase();
        }
      } else if (
        (event.key === ' ' || event.code === 'Space') &&
        !isInteractiveElement
      ) {
        event.preventDefault();
        handleTogglePlayPause();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [ambientMode, handleNext, handlePrev, handleTogglePlayPause, onExitShowcase]);

  const handlePointerDownCapture = useCallback(() => {
    isPointerDownRef.current = true;
    window.setTimeout(() => {
      isPointerDownRef.current = false;
    }, 0);
  }, []);

  const handleFocusCapture = useCallback(() => {
    if (isPointerDownRef.current) {
      return;
    }
    setIsFocusWithin(true);
  }, []);

  const handleBlurCapture = useCallback((event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocusWithin(false);
    }
  }, []);

  const handlePhotoError = useCallback((memberId: string) => {
    setFailedPhotoIds((prev) => (prev[memberId] ? prev : { ...prev, [memberId]: true }));
  }, []);

  const maxBranchTotal = Math.max(
    1,
    ...orderedBranches.map((item) => item.total),
  );
  const maxGenerationTotal = Math.max(
    1,
    ...generationRows.map((item) => item.count),
  );

  const memberSlide = currentSlide.type === 'member' ? currentSlide : null;
  const activeMember = memberSlide?.member ?? null;
  const activeMemberPhotoUrl =
    activeMember &&
    activeMember.photoFile.trim().length > 0 &&
    !failedPhotoIds[activeMember.id]
      ? `${import.meta.env.BASE_URL}assets/photos/${activeMember.photoFile.trim()}`
      : null;

  const activeMemberCleanBio = activeMember
    ? sanitizeShowcaseText(activeMember.bio)
    : '';
  const activeMemberCleanNote = activeMember
    ? sanitizeShowcaseText(activeMember.note)
    : '';
  const activeMemberParents = activeMember ? graph.getParents(activeMember.id) : [];
  const activeMemberSpouses = activeMember ? graph.getSpouses(activeMember.id) : [];
  const activeMemberChildren = activeMember ? graph.getChildren(activeMember.id) : [];

  const branchSlide = currentSlide.type === 'branch' ? currentSlide : null;
  const activeBranchData = branchSlide
    ? branchPanoramas.get(branchSlide.branchStat.branch) ?? null
    : null;

  // 計算當前頁面可聚焦至互動族譜的代表成員
  const focusTargetMember: FamilyMember | null = useMemo(() => {
    if (currentSlide.type === 'member') return currentSlide.member;
    if (currentSlide.type === 'branch') {
      return (
        branchPanoramas.get(currentSlide.branchStat.branch)?.primaryFocusMember ?? null
      );
    }
    if (currentSlide.type === 'memorial') return deceasedMembers[0] ?? null;
    if (currentSlide.type === 'cultural') {
      return culturalHighlights[0]?.member ?? null;
    }
    return null;
  }, [branchPanoramas, culturalHighlights, currentSlide, deceasedMembers]);

  const slideProgressRatio =
    slides.length > 0 ? (safeIndex + 1) / slides.length : 1;

  return (
    <section
      className={`showcase-root ${ambientMode ? 'is-ambient-mode' : ''}`}
      aria-roledescription="carousel"
      aria-label="潘家家族祖譜聚會動態展演"
      data-showcase-paused={isPaused ? 'true' : 'false'}
      data-pause-reason={pauseReasonKey}
      data-ambient-mode={ambientMode ? 'true' : 'false'}
      data-slide-type={currentSlide.type}
      data-slide-index={safeIndex}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onPointerDownCapture={handlePointerDownCapture}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
    >
      {/* 餐敘動態氛圍光暈與浮水印背景層（純 GPU transform / opacity） */}
      <div
        className={`showcase-ambient ${ambientMode ? 'is-active' : ''}`}
        aria-hidden="true"
      >
        <div className="showcase-ambient__orb showcase-ambient__orb--1" />
        <div className="showcase-ambient__orb showcase-ambient__orb--2" />
        <div className="showcase-ambient__orb showcase-ambient__orb--3" />
        <div className="showcase-ambient__watermark">
          <FamilyCrestSvg size={420} decorative />
        </div>
      </div>

      {/* 背景紙紋與四角典藏裝飾框 */}
      <div className="showcase-grain" aria-hidden="true" />
      <HeritageFrameSvg className="showcase-frame-overlay" />

      {/* 頂部細緻自動進度條（僅對 transform 動畫） */}
      <div className="showcase-progress-track" aria-hidden="true">
        <div
          key={`${currentSlide.id}-${safeIndex}`}
          className={`showcase-progress-fill ${
            isPaused ? 'is-paused' : 'is-running'
          }`}
          style={
            {
              '--slide-duration': `${SLIDE_INTERVAL_MS}ms`,
              '--static-progress': slideProgressRatio,
            } as CSSProperties
          }
        />
      </div>

      {/* 主 16:9 展演舞台 */}
      <div className="showcase-stage" aria-live="polite" aria-atomic="true">
        {/* Slide 0：開場歡迎頁 */}
        {currentSlide.type === 'welcome' && (
          <article
            key="slide-welcome"
            className="showcase-slide showcase-slide--welcome"
            aria-label="家族開場歡迎頁"
          >
            <div className="showcase-welcome__crest">
              <FamilyCrestSvg size={112} decorative={false} label="潘家家族印記家徽" />
            </div>

            <p className="showcase-welcome__eyebrow">血脈相承・世代團圓</p>
            <h1 className="showcase-welcome__title rare-han-text">潘家家族祖譜</h1>
            <p className="showcase-welcome__subtitle">
              六大支系全景家族記憶典藏與聚會動態展演
            </p>

            <div className="showcase-welcome__metrics" aria-label="家族規模摘要">
              <div className="showcase-metric-pill">
                <span className="showcase-metric-pill__value tabular-nums">
                  {graph.stats.totalRealMembers}
                </span>
                <span className="showcase-metric-pill__label">位家族成員</span>
              </div>
              <div className="showcase-metric-pill">
                <span className="showcase-metric-pill__value tabular-nums">
                  {graph.stats.maxGeneration}
                </span>
                <span className="showcase-metric-pill__label">個世代傳承</span>
              </div>
              <div className="showcase-metric-pill">
                <span className="showcase-metric-pill__value tabular-nums">
                  {orderedBranches.length}
                </span>
                <span className="showcase-metric-pill__label">大家族支系</span>
              </div>
              <div className="showcase-metric-pill">
                <span className="showcase-metric-pill__value tabular-nums">
                  {graph.stats.altNameCount}
                </span>
                <span className="showcase-metric-pill__label">位族語原名</span>
              </div>
            </div>

            <p className="showcase-welcome__hint">
              支援 16:9 投影與餐敘輪播・按左右方向鍵切換頁面，按空白鍵暫停或播放
            </p>
          </article>
        )}

        {/* Slide 1：統計總覽看板 */}
        {currentSlide.type === 'stats' && (
          <article
            key="slide-stats"
            className="showcase-slide showcase-slide--stats"
            aria-label="六大支系與四代分布統計看板"
          >
            <header className="showcase-stats__header">
              <div className="showcase-stats__heading-group">
                <p className="showcase-stats__eyebrow">家族總覽看板</p>
                <h2 className="showcase-stats__title">六大支系與四代傳承分布</h2>
              </div>

              <div className="showcase-stats__highlights">
                <div className="showcase-kpi">
                  <span className="showcase-kpi__label">實名成員總數</span>
                  <strong className="showcase-kpi__value tabular-nums">
                    {graph.stats.totalRealMembers}
                  </strong>
                </div>
                <div className="showcase-kpi">
                  <span className="showcase-kpi__label">
                    <DeceasedHaloIcon size={16} />
                    <span>已歿緬懷</span>
                  </span>
                  <strong className="showcase-kpi__value tabular-nums">
                    {graph.stats.deceasedCount}
                  </strong>
                </div>
                <div className="showcase-kpi">
                  <span className="showcase-kpi__label">族語原名紀錄</span>
                  <strong className="showcase-kpi__value tabular-nums">
                    {graph.stats.altNameCount}
                  </strong>
                </div>
              </div>
            </header>

            <div className="showcase-stats__grid">
              <section
                className="showcase-panel"
                aria-labelledby="showcase-branches-heading"
              >
                <h3 id="showcase-branches-heading" className="showcase-panel__title">
                  六大支系人數分布
                </h3>
                <ul className="showcase-bar-list">
                  {orderedBranches.map((item, idx) => {
                    const ratio = item.total / maxBranchTotal;
                    const percent =
                      graph.stats.totalRealMembers > 0
                        ? Math.round((item.total / graph.stats.totalRealMembers) * 100)
                        : 0;
                    const colorIndex = (idx % 6) + 1;
                    return (
                      <li key={item.branch} className="showcase-bar-row">
                        <div className="showcase-bar-row__top">
                          <span className="showcase-bar-row__name rare-han-sans">
                            {item.branch}
                          </span>
                          <span className="showcase-bar-row__numbers tabular-nums">
                            <strong>{item.total}</strong> 人（{percent}%）
                          </span>
                        </div>
                        <div
                          className="showcase-bar-track"
                          role="img"
                          aria-label={`${item.branch}：${item.total} 人，佔全族 ${percent}%`}
                        >
                          <div
                            className="showcase-bar-fill"
                            style={
                              {
                                '--bar-scale': ratio,
                                '--bar-color': `var(--branch-color-${colorIndex})`,
                              } as CSSProperties
                            }
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section
                className="showcase-panel"
                aria-labelledby="showcase-generations-heading"
              >
                <h3
                  id="showcase-generations-heading"
                  className="showcase-panel__title"
                >
                  四代成員結構
                </h3>
                <ul className="showcase-gen-list">
                  {generationRows.map(({ generation, count }) => {
                    const ratio = count / maxGenerationTotal;
                    const percent =
                      graph.stats.totalRealMembers > 0
                        ? Math.round((count / graph.stats.totalRealMembers) * 100)
                        : 0;
                    const tokenGen = Math.min(Math.max(generation, 1), 4);
                    return (
                      <li key={generation} className="showcase-gen-row">
                        <div className="showcase-gen-row__top">
                          <GenerationBadgeSvg generation={generation} size="md" />
                          <span className="showcase-bar-row__numbers tabular-nums">
                            <strong>{count}</strong> 人（{percent}%）
                          </span>
                        </div>
                        <div
                          className="showcase-bar-track"
                          role="img"
                          aria-label={`第 ${generation} 代：${count} 人，佔全族 ${percent}%`}
                        >
                          <div
                            className="showcase-bar-fill"
                            style={
                              {
                                '--bar-scale': ratio,
                                '--bar-color': `var(--gen-${tokenGen}-border)`,
                              } as CSSProperties
                            }
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          </article>
        )}

        {/* Slides 2..7：六大支系全景（全數 148 位成員依真實親屬脈絡呈現） */}
        {branchSlide && activeBranchData && (
          <article
            key={branchSlide.id}
            className={`showcase-slide showcase-slide--branch ${
              branchSlide.branchStat.total >= 40 ? 'is-dense-branch' : ''
            }`}
            style={
              {
                '--branch-accent': `var(--branch-color-${((branchSlide.branchIndex - 1) % 6) + 1})`,
              } as CSSProperties
            }
            aria-label={`支系全景：${branchSlide.branchStat.branch}`}
          >
            <header className="showcase-branch__header">
              <div className="showcase-branch__title-wrap">
                <p className="showcase-branch__eyebrow">
                  <ShowcaseBranchIcon size={18} />
                  <span className="tabular-nums">
                    六大支系全景・第 {branchSlide.branchIndex} / {orderedBranches.length} 支系
                  </span>
                </p>
                <h2 className="showcase-branch__title rare-han-text">
                  {branchSlide.branchStat.branch}
                </h2>
              </div>

              <div className="showcase-branch__summary-pills">
                <span className="showcase-branch__total-pill tabular-nums">
                  共 <strong>{branchSlide.branchStat.total}</strong> 位成員
                </span>
                {[1, 2, 3, 4].map((gen) => {
                  const count = branchSlide.branchStat.byGeneration[gen] ?? 0;
                  if (count === 0) return null;
                  return (
                    <span
                      key={gen}
                      className="showcase-branch__gen-pill tabular-nums"
                    >
                      第 {gen} 代 {count} 人
                    </span>
                  );
                })}
              </div>
            </header>

            {/* 第 1 代奠基長輩／夫妻區 */}
            {activeBranchData.founders.length > 0 && (
              <section
                className="showcase-branch__founders"
                aria-label="第一代奠基長輩"
              >
                {activeBranchData.founders.map((founder) => (
                  <div key={founder.unitKey} className="showcase-founder-card">
                    <div className="showcase-founder-card__badge">
                      <GenerationBadgeSvg generation={1} size="sm" />
                      <span className="showcase-founder-card__role">支系奠基長輩</span>
                    </div>
                    <div className="showcase-founder-card__couple">
                      <div className="showcase-person-inline">
                        {founder.primary.isDeceased && <DeceasedHaloIcon size={16} />}
                        <span className="showcase-founder-card__name rare-han-text">
                          {founder.primary.name}
                        </span>
                        {founder.primary.altName.trim() && (
                          <span className="showcase-person-alt bilingual-alt-name">
                            {founder.primary.altName.trim()}
                          </span>
                        )}
                      </div>

                      {founder.spouses.map((sp) => (
                        <div key={sp.id} className="showcase-person-inline">
                          <span className="showcase-couple-join" aria-hidden="true">
                            ×
                          </span>
                          {sp.isDeceased && <DeceasedHaloIcon size={16} />}
                          <span className="showcase-founder-card__name rare-han-text">
                            {sp.name}
                          </span>
                          {sp.altName.trim() && (
                            <span className="showcase-person-alt bilingual-alt-name">
                              {sp.altName.trim()}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
            )}

            {/* 第 2 代家庭單元網格（含配偶、第 3 代子女與第 4 代孫輩） */}
            <div className="showcase-branch__units">
              {activeBranchData.gen2Units.map((unit) => (
                <section
                  key={unit.unitKey}
                  className="showcase-unit-card"
                  aria-label={`${unit.primary.name} 家庭脈絡`}
                >
                  <header className="showcase-unit-card__head">
                    <div className="showcase-unit-card__couple">
                      <GenerationBadgeSvg
                        generation={unit.primary.generation}
                        size="sm"
                        showLabel={false}
                      />
                      <span className="showcase-unit-card__primary rare-han-sans">
                        {unit.primary.isDeceased && <DeceasedHaloIcon size={14} />}
                        <span>{unit.primary.name}</span>
                      </span>
                      {unit.primary.altName.trim() && (
                        <span className="showcase-person-alt bilingual-alt-name">
                          {unit.primary.altName.trim()}
                        </span>
                      )}

                      {unit.spouses.map((sp) => (
                        <span key={sp.id} className="showcase-unit-card__spouse rare-han-sans">
                          <span className="showcase-couple-join" aria-hidden="true">
                            ×
                          </span>
                          {sp.isDeceased && <DeceasedHaloIcon size={14} />}
                          <span>{sp.name}</span>
                          {sp.altName.trim() && (
                            <span className="showcase-person-alt bilingual-alt-name">
                              {sp.altName.trim()}
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                    {unit.gen3Lineages.length > 0 && (
                      <span className="showcase-unit-card__count tabular-nums">
                        {unit.gen3Lineages.length} 房
                      </span>
                    )}
                  </header>

                  {unit.gen3Lineages.length > 0 && (
                    <ul className="showcase-gen3-list">
                      {unit.gen3Lineages.map((g3) => (
                        <li key={g3.member.id} className="showcase-gen3-item">
                          <div className="showcase-gen3-item__person">
                            <span className="showcase-gen-dot showcase-gen-dot--3" aria-hidden="true" />
                            <span className="showcase-gen3-item__name rare-han-sans">
                              {g3.member.isDeceased && <DeceasedHaloIcon size={13} />}
                              <span>{g3.member.name}</span>
                            </span>
                            {g3.member.altName.trim() && (
                              <span className="showcase-person-alt bilingual-alt-name">
                                {g3.member.altName.trim()}
                              </span>
                            )}
                            {g3.spouses.map((sp) => (
                              <span key={sp.id} className="showcase-gen3-item__spouse rare-han-sans">
                                × {sp.isDeceased && <DeceasedHaloIcon size={13} />}
                                {sp.name}
                              </span>
                            ))}
                          </div>

                          {g3.gen4Children.length > 0 && (
                            <div className="showcase-gen4-chips">
                              {g3.gen4Children.map((g4) => (
                                <span
                                  key={g4.member.id}
                                  className="showcase-gen4-chip rare-han-sans"
                                >
                                  <span
                                    className="showcase-gen-dot showcase-gen-dot--4"
                                    aria-hidden="true"
                                  />
                                  {g4.member.isDeceased && <DeceasedHaloIcon size={12} />}
                                  <span>{g4.member.name}</span>
                                  {g4.spouses.map((sp) => (
                                    <span key={sp.id} className="showcase-gen4-chip__spouse">
                                      × {sp.name}
                                    </span>
                                  ))}
                                </span>
                              ))}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}

              {activeBranchData.unlinkedMembers.length > 0 && (
                <section className="showcase-unit-card" aria-label="其他支系成員">
                  <header className="showcase-unit-card__head">
                    <span className="showcase-unit-card__primary">支系成員</span>
                  </header>
                  <div className="showcase-gen4-chips">
                    {activeBranchData.unlinkedMembers.map((m) => (
                      <span key={m.id} className="showcase-gen4-chip rare-han-sans">
                        {m.isDeceased && <DeceasedHaloIcon size={12} />}
                        <span>{m.name}</span>
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </div>
          </article>
        )}

        {/* Slide 8：永遠懷念・已歿長輩追思牆 */}
        {currentSlide.type === 'memorial' && (
          <article
            key="slide-memorial"
            className="showcase-slide showcase-slide--memorial"
            aria-label="永遠懷念已歿長輩追思牆"
          >
            <header className="showcase-wall__header">
              <div className="showcase-wall__heading">
                <p className="showcase-wall__eyebrow">
                  <DeceasedHaloIcon size={18} />
                  <span>慎終追遠・飲水思源</span>
                </p>
                <h2 className="showcase-wall__title rare-han-text">
                  永遠懷念・已歿長輩追思牆
                </h2>
              </div>
              <div className="showcase-wall__stat tabular-nums">
                共 <strong>{deceasedMembers.length}</strong> 位已歿先人長輩
              </div>
            </header>

            <div className="showcase-memorial-grid">
              {deceasedMembers.map((member) => {
                const cleanBio = sanitizeShowcaseText(member.bio);
                const cleanNote = sanitizeShowcaseText(member.note);
                return (
                  <article key={member.id} className="showcase-memorial-card">
                    <div className="showcase-memorial-card__top">
                      <GenerationBadgeSvg generation={member.generation} size="sm" />
                      <DeceasedHaloIcon showLabel label="永遠懷念" />
                    </div>

                    <h3 className="showcase-memorial-card__name rare-han-text">
                      {member.name}
                    </h3>

                    {member.altName.trim() && (
                      <p className="showcase-memorial-card__alt bilingual-alt-name">
                        {member.altName.trim()}
                      </p>
                    )}

                    <div className="showcase-memorial-card__meta">
                      <span className="rare-han-sans">{member.branch}</span>
                      {member.birthYear.trim() && (
                        <span className="tabular-nums">
                          西元 {member.birthYear.trim()} 年生
                        </span>
                      )}
                    </div>

                    {(cleanBio || cleanNote) && (
                      <p className="showcase-memorial-card__bio rare-han-sans">
                        {cleanBio || cleanNote}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </article>
        )}

        {/* Slide 9：族語原名與文化印記牆 */}
        {currentSlide.type === 'cultural' && (
          <article
            key="slide-cultural"
            className="showcase-slide showcase-slide--cultural"
            aria-label="族語原名與文化印記"
          >
            <header className="showcase-wall__header">
              <div className="showcase-wall__heading">
                <p className="showcase-wall__eyebrow">
                  <ShowcaseCulturalIcon size={18} />
                  <span>雙語名脈・文化根源</span>
                </p>
                <h2 className="showcase-wall__title rare-han-text">
                  族語原名與文化印記
                </h2>
              </div>
              <div className="showcase-wall__stat tabular-nums">
                收錄 <strong>{graph.stats.altNameCount}</strong> 位族語原名與文化長名／異體字印記
              </div>
            </header>

            <div className="showcase-cultural-grid">
              {culturalHighlights.map(({ member, reasonTag }) => (
                <article key={member.id} className="showcase-cultural-card">
                  <div className="showcase-cultural-card__top">
                    <GenerationBadgeSvg generation={member.generation} size="sm" />
                    <span className="showcase-cultural-card__tag">{reasonTag}</span>
                  </div>

                  <h3 className="showcase-cultural-card__name rare-han-text">
                    {member.isDeceased && <DeceasedHaloIcon size={16} />}
                    <span>{member.name}</span>
                  </h3>

                  {member.altName.trim() && (
                    <p className="showcase-cultural-card__alt bilingual-alt-name">
                      <span className="showcase-cultural-card__alt-label">族語／原名</span>
                      <span>{member.altName.trim()}</span>
                    </p>
                  )}

                  <div className="showcase-cultural-card__meta">
                    <span className="rare-han-sans">{member.branch}</span>
                    <span className="showcase-cultural-card__id tabular-nums">
                      {member.id}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </article>
        )}

        {/* 選配（預設關閉）：人像特寫輪播頁 */}
        {memberSlide && activeMember && (
          <article
            key={memberSlide.id}
            className="showcase-slide showcase-slide--member"
            aria-label={`世代故事：${activeMember.name}`}
          >
            <div className="showcase-member__media">
              <div className="showcase-portrait-frame">
                {activeMemberPhotoUrl ? (
                  <img
                    src={activeMemberPhotoUrl}
                    alt={`${activeMember.name} 的家族照片`}
                    className={`showcase-portrait__img ${
                      isPaused ? 'is-paused' : 'is-running'
                    }`}
                    onError={() => handlePhotoError(activeMember.id)}
                  />
                ) : (
                  <div
                    className={`showcase-portrait__fallback ${
                      isPaused ? 'is-paused' : 'is-running'
                    }`}
                  >
                    <DefaultPortraitSvg
                      name={activeMember.name}
                      generation={activeMember.generation}
                      gender={activeMember.gender}
                      className="showcase-portrait__svg"
                    />
                  </div>
                )}

                <div className="showcase-portrait__caption">
                  <span className="showcase-portrait__id tabular-nums">
                    {activeMember.id}
                  </span>
                  <span className="showcase-portrait__branch rare-han-sans">
                    {activeMember.branch}
                  </span>
                </div>
              </div>
            </div>

            <div className="showcase-member__story">
              <p className="showcase-member__chapter">{memberSlide.generationTitle}</p>

              <div className="showcase-member__badges">
                <GenerationBadgeSvg generation={activeMember.generation} size="lg" />
                <span className="showcase-branch-tag rare-han-sans">
                  {activeMember.branch}
                </span>
                {activeMember.isDeceased && (
                  <DeceasedHaloIcon showLabel label="永遠懷念（已歿）" />
                )}
              </div>

              <h2 className="showcase-member__name rare-han-text">
                {activeMember.name}
              </h2>

              {activeMember.altName.trim() && (
                <p className="showcase-member__alt-name bilingual-alt-name">
                  <span className="showcase-member__alt-label">原名／族語</span>
                  <span>{activeMember.altName.trim()}</span>
                </p>
              )}

              <blockquote className="showcase-member__bio rare-han-sans">
                {activeMemberCleanBio || buildGeneratedSummary(activeMember, graph)}
              </blockquote>

              {activeMemberCleanNote && (
                <p className="showcase-member__note rare-han-sans">
                  {activeMemberCleanNote}
                </p>
              )}

              <dl className="showcase-member__facts">
                {activeMember.birthYear.trim() && (
                  <div className="showcase-fact">
                    <dt>出生年</dt>
                    <dd className="tabular-nums">
                      西元 {activeMember.birthYear.trim()} 年
                    </dd>
                  </div>
                )}

                {activeMemberParents.length > 0 && (
                  <div className="showcase-fact">
                    <dt>父母</dt>
                    <dd className="rare-han-sans">
                      {activeMemberParents.map((p) => p.name).join('、')}
                    </dd>
                  </div>
                )}

                {activeMemberSpouses.length > 0 && (
                  <div className="showcase-fact">
                    <dt>配偶</dt>
                    <dd className="rare-han-sans">
                      {activeMemberSpouses
                        .map((s) => (s.altName ? `${s.name}（${s.altName}）` : s.name))
                        .join('、')}
                    </dd>
                  </div>
                )}

                {activeMemberChildren.length > 0 && (
                  <div className="showcase-fact">
                    <dt>子女</dt>
                    <dd className="rare-han-sans tabular-nums">
                      共 {activeMemberChildren.length} 位（
                      {activeMemberChildren
                        .slice(0, 4)
                        .map((c) => c.name)
                        .join('、')}
                      {activeMemberChildren.length > 4 ? ' 等' : ''}）
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          </article>
        )}
      </div>

      {/* 底部懸浮展演控制列（餐敘模式下自動收斂為角落精簡膠囊） */}
      <nav
        className={`showcase-controls ${ambientMode ? 'is-ambient-minimal' : ''}`}
        aria-label="動態展演控制列"
      >
        {ambientMode ? (
          <div className="showcase-controls__group showcase-controls__ambient-bar">
            <span className="showcase-counter__num tabular-nums">
              {safeIndex + 1} / {slides.length}
            </span>

            <button
              type="button"
              className="showcase-icon-btn showcase-icon-btn--primary"
              onClick={handleTogglePlayPause}
              aria-label={isPaused ? '播放餐敘輪播' : '暫停餐敘輪播'}
              aria-pressed={isPaused}
            >
              {isPaused ? <ShowcasePlayIcon /> : <ShowcasePauseIcon />}
              <span className="showcase-btn-label">{isPaused ? '播放' : '暫停'}</span>
            </button>

            <button
              type="button"
              className="showcase-icon-btn showcase-icon-btn--accent"
              onClick={handleToggleAmbientMode}
              aria-pressed={true}
              aria-label="結束餐敘輪播模式"
            >
              <ShowcaseAmbientIcon />
              <span className="showcase-btn-label">結束餐敘模式</span>
            </button>

            <button
              type="button"
              className="showcase-icon-btn"
              onClick={onExitShowcase}
              aria-label="返回互動族譜"
            >
              <ShowcaseExitIcon />
              <span className="showcase-btn-label">返回互動族譜</span>
            </button>
          </div>
        ) : (
          <>
            {/* 區段快速跳轉膠囊 */}
            <div
              className="showcase-controls__group showcase-controls__tabs"
              role="group"
              aria-label="展演章節跳轉"
            >
              <button
                type="button"
                className={`showcase-pill-btn ${
                  currentSlide.section === 'welcome' ? 'is-active' : ''
                }`}
                aria-pressed={currentSlide.section === 'welcome'}
                onClick={() => handleJumpToSection('welcome')}
              >
                開場
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  currentSlide.section === 'stats' ? 'is-active' : ''
                }`}
                aria-pressed={currentSlide.section === 'stats'}
                onClick={() => handleJumpToSection('stats')}
              >
                統計總覽
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  currentSlide.section === 'branches' ? 'is-active' : ''
                }`}
                aria-pressed={currentSlide.section === 'branches'}
                onClick={() => handleJumpToSection('branches')}
              >
                六大支系
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  currentSlide.section === 'memorial' ? 'is-active' : ''
                }`}
                aria-pressed={currentSlide.section === 'memorial'}
                onClick={() => handleJumpToSection('memorial')}
              >
                追思牆
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  currentSlide.section === 'cultural' ? 'is-active' : ''
                }`}
                aria-pressed={currentSlide.section === 'cultural'}
                onClick={() => handleJumpToSection('cultural')}
              >
                文化印記
              </button>
              {showPortraitSlides && (
                <button
                  type="button"
                  className={`showcase-pill-btn ${
                    currentSlide.section === 'stories' ? 'is-active' : ''
                  }`}
                  aria-pressed={currentSlide.section === 'stories'}
                  onClick={() => handleJumpToSection('stories')}
                >
                  世代故事
                </button>
              )}
            </div>

            {/* 播放控制與頁碼 */}
            <div className="showcase-controls__group showcase-controls__playback">
              <button
                type="button"
                className="showcase-icon-btn"
                onClick={handlePrev}
                aria-label="上一頁"
              >
                <ShowcasePrevIcon />
              </button>

              <button
                type="button"
                className="showcase-icon-btn showcase-icon-btn--primary"
                onClick={handleTogglePlayPause}
                aria-label={isPaused ? '播放自動輪播' : '暫停自動輪播'}
                aria-pressed={isPaused}
              >
                {isPaused ? <ShowcasePlayIcon /> : <ShowcasePauseIcon />}
                <span className="showcase-btn-label">{isPaused ? '播放' : '暫停'}</span>
              </button>

              <button
                type="button"
                className="showcase-icon-btn"
                onClick={handleNext}
                aria-label="下一頁"
              >
                <ShowcaseNextIcon />
              </button>

              <div className="showcase-counter" aria-live="off">
                <span className="showcase-counter__num tabular-nums">
                  {safeIndex + 1} / {slides.length}
                </span>
                <span className="showcase-counter__status">{pauseStatusLabel}</span>
              </div>
            </div>

            {/* 動作列：人像特寫切換、餐敘輪播、主題切換、定位成員、返回族譜 */}
            <div className="showcase-controls__group showcase-controls__actions">
              <button
                type="button"
                className={`showcase-icon-btn ${showPortraitSlides ? 'is-toggled' : ''}`}
                onClick={handleTogglePortraitSlides}
                aria-pressed={showPortraitSlides}
                aria-label={
                  showPortraitSlides
                    ? '關閉人像特寫輪播（目前已開啟）'
                    : '開啟人像特寫輪播（目前已關閉）'
                }
              >
                <ShowcasePortraitToggleIcon />
                <span className="showcase-btn-label">人像特寫</span>
              </button>

              <button
                type="button"
                className={`showcase-icon-btn ${ambientMode ? 'is-toggled' : ''}`}
                onClick={handleToggleAmbientMode}
                aria-pressed={ambientMode}
                aria-label="開啟餐敘輪播背景模式"
              >
                <ShowcaseAmbientIcon />
                <span className="showcase-btn-label">餐敘輪播</span>
              </button>

              {focusTargetMember && (
                <button
                  type="button"
                  className="showcase-icon-btn showcase-icon-btn--accent"
                  onClick={() => onFocusMemberInTree(focusTargetMember.id)}
                  aria-label={`在族譜中聚焦 ${focusTargetMember.name}`}
                >
                  <ShowcaseFocusTreeIcon />
                  <span className="showcase-btn-label">在族譜中聚焦此成員</span>
                </button>
              )}

              <button
                type="button"
                className="showcase-icon-btn"
                onClick={onExitShowcase}
                aria-label="返回互動族譜"
              >
                <ShowcaseExitIcon />
                <span className="showcase-btn-label">返回互動族譜</span>
              </button>

              <button
                type="button"
                className="showcase-icon-btn"
                onClick={onToggleTheme}
                aria-pressed={theme === 'projection'}
                aria-label={
                  theme === 'paper'
                    ? '切換至聚會投影模式（深色高對比）'
                    : '切換至日常紙本手札模式'
                }
              >
                <ShowcaseThemeIcon isProjection={theme === 'projection'} />
                <span className="showcase-btn-label">
                  {theme === 'paper' ? '聚會投影' : '日常紙本'}
                </span>
              </button>
            </div>
          </>
        )}
      </nav>
    </section>
  );
}
