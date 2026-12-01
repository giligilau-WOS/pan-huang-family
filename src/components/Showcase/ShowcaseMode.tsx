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
  ShowcaseExitIcon,
  ShowcaseFocusTreeIcon,
  ShowcaseNextIcon,
  ShowcasePauseIcon,
  ShowcasePlayIcon,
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
      type: 'member';
      section: 'stories';
      member: FamilyMember;
      generationTitle: string;
    };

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
 * 依世代 1 -> 4 精選代表性成員（確保涵蓋各支系長輩、雙語族語原名、超長姓名、異體字與照片／生平紀錄）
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

    // 1. 有照片或真實生平者優先
    tryPick(
      (m) => m.photoFile.trim().length > 0 || sanitizeShowcaseText(m.bio).length > 0,
    );
    // 2. 優先挑選具族語雙語原名者（如 王明賢 Paqerilas vencilj、涂憲政 Lavakau pakedavai、王唯宇 Kui kaluvung）
    tryPick((m) => m.altName.trim().includes(' '));
    // 3. 優先挑選超長姓名成員（如 佬祖.魯魯安.達拉拔丹、朴給荲安·伐夫勒安）
    tryPick((m) => Array.from(m.name.trim()).length >= 6);
    // 4. 優先挑選異體字成員（如 潘㨗明、潘姸心、張朵姷）
    tryPick((m) => RARE_HANZI_PATTERN.test(m.name));

    // 5. 第 1 代確保橫跨不同支系代表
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

    // 6. 補足至該世代名額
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

export function ShowcaseMode({
  graph,
  theme,
  onToggleTheme,
  onFocusMemberInTree,
  onExitShowcase,
}: ShowcaseModeProps) {
  const slides = useMemo<ShowcaseSlide[]>(() => {
    return [
      { id: 'welcome', type: 'welcome', section: 'welcome' },
      { id: 'stats', type: 'stats', section: 'stats' },
      ...buildCuratedMemberSlides(graph),
    ];
  }, [graph]);

  const orderedBranches = useMemo(
    () => sortBranchesForDisplay(graph.stats.branches),
    [graph.stats.branches],
  );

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

  // 安全校正索引，避免資料變動時越界
  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const currentSlide = slides[safeIndex];

  // 監聽 prefers-reduced-motion 變化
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

  // 監聽分頁可見度變化（切至背景自動暫停）
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const isPaused =
    prefersReducedMotion || manualPaused || isHovered || isFocusWithin || isTabHidden;

  const pauseReasonKey = prefersReducedMotion
    ? 'reduced-motion'
    : isTabHidden
      ? 'hidden'
      : manualPaused
        ? 'manual'
        : isFocusWithin
          ? 'focus'
          : isHovered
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

  const handleJumpToSection = useCallback(
    (section: 'welcome' | 'stats' | 'stories') => {
      if (section === 'welcome') {
        setActiveIndex(0);
      } else if (section === 'stats') {
        setActiveIndex(Math.min(1, slides.length - 1));
      } else {
        setActiveIndex(Math.min(2, slides.length - 1));
      }
    },
    [slides.length],
  );

  // 自動輪播計時器
  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [isPaused, safeIndex, slides.length]);

  // 全域鍵盤快捷鍵：左右方向鍵切換、Space 播放／暫停、Escape 返回族譜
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
        onExitShowcase();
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
  }, [handleNext, handlePrev, handleTogglePlayPause, onExitShowcase]);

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

  const slideProgressRatio =
    slides.length > 0 ? (safeIndex + 1) / slides.length : 1;

  return (
    <section
      className="showcase-root"
      aria-roledescription="carousel"
      aria-label="潘家家族祖譜聚會動態展演"
      data-showcase-paused={isPaused ? 'true' : 'false'}
      data-pause-reason={pauseReasonKey}
      data-slide-type={currentSlide.type}
      data-slide-index={safeIndex}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onPointerDownCapture={handlePointerDownCapture}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
    >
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
              跨越世代的家族記憶典藏與聚會動態展演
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
              支援 16:9 投影展示・按左右方向鍵切換頁面，按空白鍵暫停或播放
            </p>
          </article>
        )}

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
              {/* 左欄：六大支系分布 */}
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

              {/* 右欄：四代分布 */}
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

        {memberSlide && activeMember && (
          <article
            key={memberSlide.id}
            className="showcase-slide showcase-slide--member"
            aria-label={`世代故事：${activeMember.name}`}
          >
            {/* 左側：肖像與 Ken Burns 動態框 */}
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

            {/* 右側：成員故事、雙語姓名與親屬脈絡 */}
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

      {/* 底部懸浮展演控制列（所有按鈕 >= 44×44px，間距 >= 8px，純 SVG 圖示） */}
      <nav className="showcase-controls" aria-label="動態展演控制列">
        {/* 區段快速跳轉膠囊 */}
        <div className="showcase-controls__group showcase-controls__tabs" role="group" aria-label="展演章節跳轉">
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
              currentSlide.section === 'stories' ? 'is-active' : ''
            }`}
            aria-pressed={currentSlide.section === 'stories'}
            onClick={() => handleJumpToSection('stories')}
          >
            世代故事
          </button>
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

        {/* 動作列：主題切換、定位成員、返回族譜 */}
        <div className="showcase-controls__group showcase-controls__actions">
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

          {activeMember && (
            <button
              type="button"
              className="showcase-icon-btn showcase-icon-btn--accent"
              onClick={() => onFocusMemberInTree(activeMember.id)}
              aria-label={`在族譜中聚焦 ${activeMember.name}`}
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
        </div>
      </nav>
    </section>
  );
}
