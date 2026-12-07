import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import {
  DISPLAY_BRANCH_ORDER,
  type BranchStat,
  type FamilyGraph,
  type FamilyMember,
  type ThemeMode,
} from '../../types/family';
import {
  cleanDisplayText,
  computeTreeLayout,
  getGenerationLabel,
} from '../Tree/treeLayout';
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
import {
  clamp,
  computeCameraForBox,
  computeFlightDurationMs,
  interpolateCameraHyperbolic,
  type CameraState,
  type ViewportSize,
} from './tourCamera';
import { buildTourStops, type TourChapter } from './tourStops';
import './ShowcaseMode.css';

export interface ShowcaseModeProps {
  graph: FamilyGraph;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onFocusMemberInTree: (memberId: string) => void;
  onExitShowcase: () => void;
}

const SLIDE_INTERVAL_MS = 8500;

/**
 * 過濾資料中僅含標點或括號之殘留佔位字元（例如 "," 或 "],["）
 */
export function sanitizeShowcaseText(raw: string): string {
  const cleaned = cleanDisplayText(raw);
  if (!cleaned) return '';
  const meaningful = cleaned.replace(
    /[\s,，、.;；:：[\]()（）「」『』"'`~—–\-_]+/g,
    '',
  );
  return meaningful.length === 0 ? '' : cleaned;
}

function getGenerationTokenKey(generation: number): 0 | 1 | 2 | 3 | 4 {
  const n = Math.trunc(Number(generation));
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n >= 4) return 4;
  return n as 1 | 2 | 3;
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

function buildMemberSummary(member: FamilyMember, graph: FamilyGraph): string {
  const cleanBio = sanitizeShowcaseText(member.bio);
  if (cleanBio) return cleanBio;

  const spouses = graph.getSpouses(member.id);
  const parents = graph.getParents(member.id);
  const children = graph.getChildren(member.id);
  const parts: string[] = [
    `屬於「${member.branch}」${getGenerationLabel(member.generation)}家族成員`,
  ];

  if (member.birthYear.trim()) {
    parts.push(`生於西元 ${member.birthYear.trim()} 年`);
  }
  if (parents.length > 0) {
    parts.push(`承襲自 ${parents.map((p) => p.name).join('、')} 一脈`);
  }
  if (spouses.length > 0) {
    parts.push(
      `與配偶 ${spouses
        .map((s) => (s.altName ? `${s.name}（${s.altName}）` : s.name))
        .join('、')} 攜手守護家庭`,
    );
  }
  if (children.length > 0) {
    parts.push(`育有 ${children.length} 位子女延續家族血脈`);
  }
  return `${parts.join('，')}。`;
}

function formatWorldTransform(
  camera: CameraState,
  viewport: ViewportSize,
): string {
  const tx = viewport.width / 2 - camera.cx * camera.scale;
  const ty = viewport.height / 2 - camera.cy * camera.scale;
  return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${camera.scale.toFixed(5)})`;
}

const BRANCH_BAR_COLORS = [
  'var(--branch-color-1)',
  'var(--branch-color-2)',
  'var(--branch-color-3)',
  'var(--branch-color-4)',
  'var(--branch-color-5)',
  'var(--branch-color-6)',
] as const;

export function ShowcaseMode({
  graph,
  theme,
  onToggleTheme,
  onFocusMemberInTree,
  onExitShowcase,
}: ShowcaseModeProps) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);

  const [viewport, setViewport] = useState<ViewportSize>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 860,
  }));

  // Compute full 149-row dual-root family tree layout
  const layout = useMemo(
    () =>
      computeTreeLayout(graph, {
        branch: 'ALL',
        collapsedUnitIds: new Set<string>(),
        theme,
      }),
    [graph, theme],
  );

  // Build 11 curated Prezi-style tour stops
  const stops = useMemo(
    () => buildTourStops(graph, layout, viewport),
    [graph, layout, viewport],
  );

  const [activeIndex, setActiveIndex] = useState(0);
  const [manualPaused, setManualPaused] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState(
    () =>
      typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    readReducedMotionPreference,
  );
  const [showPortraitSlides, setShowPortraitSlides] = useState(false);
  const [ambientMode, setAmbientMode] = useState(false);
  const [storyCollapsed, setStoryCollapsed] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [isManualCamera, setIsManualCamera] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});

  const safeIndex = stops.length > 0 ? activeIndex % stops.length : 0;
  const activeStop = stops[safeIndex];

  // Camera state ref for 60fps rAF hyperbolic flight
  const cameraRef = useRef<CameraState>(
    activeStop?.camera ?? { cx: 600, cy: 400, scale: 0.4 },
  );
  const flightRafRef = useRef<number | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    startCam: CameraState;
  } | null>(null);

  const applyCamera = useCallback(
    (cam: CameraState) => {
      cameraRef.current = cam;
      if (worldRef.current) {
        worldRef.current.style.transform = formatWorldTransform(cam, viewport);
      }
    },
    [viewport],
  );

  const cancelFlight = useCallback(() => {
    if (flightRafRef.current !== null) {
      cancelAnimationFrame(flightRafRef.current);
      flightRafRef.current = null;
    }
  }, []);

  const flyToCamera = useCallback(
    (targetCam: CameraState) => {
      cancelFlight();
      const startCam = cameraRef.current;
      const duration = prefersReducedMotion
        ? 0
        : computeFlightDurationMs(startCam, targetCam);

      if (duration <= 0) {
        applyCamera(targetCam);
        setZoomPercent(Math.round(targetCam.scale * 100));
        return;
      }

      const startTime = performance.now();
      const step = (now: number) => {
        const elapsed = now - startTime;
        const rawT = clamp(elapsed / duration, 0, 1);
        const nextCam = interpolateCameraHyperbolic(startCam, targetCam, rawT);
        applyCamera(nextCam);

        if (rawT < 1) {
          flightRafRef.current = requestAnimationFrame(step);
        } else {
          flightRafRef.current = null;
          setZoomPercent(Math.round(targetCam.scale * 100));
        }
      };

      flightRafRef.current = requestAnimationFrame(step);
    },
    [applyCamera, cancelFlight, prefersReducedMotion],
  );

  // Measure stage viewport cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateSize());
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Fly to activeStop camera whenever stop changes (unless user manually took control)
  useEffect(() => {
    if (!activeStop || isManualCamera) return;
    flyToCamera(activeStop.camera);
  }, [activeStop, isManualCamera, flyToCamera]);

  // Cleanup rAF on unmount
  useEffect(() => () => cancelFlight(), [cancelFlight]);

  // Listen to prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Listen to document visibilitychange
  useEffect(() => {
    const handleVisibility = () => {
      setIsPageHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Hover & focus only pause when ambientMode is OFF
  const isPaused =
    manualPaused ||
    isPageHidden ||
    prefersReducedMotion ||
    isManualCamera ||
    (!ambientMode && (isHovering || isFocusWithin));

  const pauseReason = prefersReducedMotion
    ? 'reduced-motion'
    : isPageHidden
      ? 'hidden'
      : manualPaused
        ? 'manual'
        : isManualCamera
          ? 'manual'
          : !ambientMode && isHovering
            ? 'hover'
            : !ambientMode && isFocusWithin
              ? 'focus'
              : 'playing';

  const pauseStatusLabel =
    pauseReason === 'reduced-motion'
      ? '依系統偏好暫停'
      : pauseReason === 'hidden'
        ? '背景分頁暫停'
        : isManualCamera
          ? '自由瀏覽鏡頭'
          : pauseReason === 'manual'
            ? '已暫停'
            : pauseReason === 'hover'
              ? '游標停留暫停'
              : pauseReason === 'focus'
                ? '焦點停留暫停'
                : ambientMode
                  ? '餐敘自動飛行中'
                  : '自動導覽中';

  // Auto-advance timer
  useEffect(() => {
    if (isPaused || stops.length <= 1) return;
    const timer = window.setInterval(() => {
      setSelectedMemberId(null);
      setActiveIndex((prev) => (prev + 1) % stops.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused, stops.length]);

  const goToStop = useCallback(
    (index: number) => {
      if (stops.length === 0) return;
      const wrapped = ((index % stops.length) + stops.length) % stops.length;
      setIsManualCamera(false);
      setSelectedMemberId(null);
      setActiveIndex(wrapped);
    },
    [stops.length],
  );

  const handleNext = useCallback(() => {
    goToStop(safeIndex + 1);
  }, [goToStop, safeIndex]);

  const handlePrev = useCallback(() => {
    goToStop(safeIndex - 1);
  }, [goToStop, safeIndex]);

  const handleTogglePlayPause = useCallback(() => {
    if (isManualCamera) {
      setIsManualCamera(false);
      setManualPaused(false);
      if (activeStop) flyToCamera(activeStop.camera);
      return;
    }
    setManualPaused((prev) => !prev);
  }, [activeStop, flyToCamera, isManualCamera]);

  const handleJumpChapter = useCallback(
    (chapter: TourChapter) => {
      const idx = stops.findIndex((s) => s.chapter === chapter);
      if (idx >= 0) {
        goToStop(idx);
      }
    },
    [goToStop, stops],
  );

  const handleFocusCardOnCanvas = useCallback(
    (member: FamilyMember) => {
      setSelectedMemberId(member.id);
      const card = layout.cardsByMemberId.get(member.id);
      if (!card) return;
      const unit = layout.unitsById.get(card.unitId);
      const box = unit
        ? {
            minX: unit.x - 40,
            minY: unit.y - 40,
            maxX: unit.x + unit.width + 40,
            maxY: unit.y + unit.height + 40,
          }
        : {
            minX: card.x - 40,
            minY: card.y - 40,
            maxX: card.x + card.width + 40,
            maxY: card.y + card.height + 40,
          };
      const targetCam = computeCameraForBox(box, viewport, {
        maxScale: 1.08,
      });
      setIsManualCamera(false);
      flyToCamera(targetCam);
    },
    [flyToCamera, layout.cardsByMemberId, layout.unitsById, viewport],
  );

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === ' ') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'BUTTON' && tag !== 'A' && tag !== 'INPUT') {
          e.preventDefault();
          handleTogglePlayPause();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onExitShowcase();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, handleTogglePlayPause, onExitShowcase]);

  // Pointer drag pan on canvas
  const handleStagePointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, a, .showcase-story-card, .showcase-controls')) {
        return;
      }
      dragRef.current = {
        active: true,
        moved: false,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startCam: cameraRef.current,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [],
  );

  const handleStagePointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || !drag.active) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 5) {
        drag.moved = true;
        cancelFlight();
        setIsManualCamera(true);
      }
      if (drag.moved) {
        const nextCam: CameraState = {
          cx: drag.startCam.cx - dx / drag.startCam.scale,
          cy: drag.startCam.cy - dy / drag.startCam.scale,
          scale: drag.startCam.scale,
        };
        applyCamera(nextCam);
      }
    },
    [applyCamera, cancelFlight],
  );

  const handleStagePointerUp = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    },
    [],
  );

  const handleStageWheel = useCallback(
    (e: WheelEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.showcase-story-card')) {
        return;
      }
      cancelFlight();
      setIsManualCamera(true);
      const current = cameraRef.current;
      const factor = Math.exp(-e.deltaY * 0.0011);
      const nextScale = clamp(current.scale * factor, 0.06, 1.75);
      const nextCam: CameraState = {
        cx: current.cx,
        cy: current.cy,
        scale: nextScale,
      };
      applyCamera(nextCam);
      setZoomPercent(Math.round(nextScale * 100));
    },
    [applyCamera, cancelFlight],
  );

  const handleFocusBlur = useCallback((e: FocusEvent<HTMLElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && rootRef.current?.contains(nextTarget)) {
      return;
    }
    setIsFocusWithin(false);
  }, []);

  const focusTargetMember = useMemo(() => {
    if (selectedMemberId) {
      const selected = graph.byId.get(selectedMemberId);
      if (selected && !selected.isVirtualRoot) return selected;
    }
    return activeStop?.primaryFocusMember ?? null;
  }, [activeStop, graph.byId, selectedMemberId]);

  const portraitMember = useMemo(() => {
    if (selectedMemberId) {
      const selected = graph.byId.get(selectedMemberId);
      if (selected && !selected.isVirtualRoot) return selected;
    }
    return (
      activeStop?.featuredMembers[0] ??
      activeStop?.primaryFocusMember ??
      graph.realMembers[0] ??
      null
    );
  }, [activeStop, graph.byId, graph.realMembers, selectedMemberId]);

  const sortedBranches = useMemo(
    () => sortBranchesForDisplay(graph.stats.branches),
    [graph.stats.branches],
  );

  const maxBranchTotal = useMemo(
    () => Math.max(1, ...sortedBranches.map((b) => b.total)),
    [sortedBranches],
  );

  const generationList = useMemo(() => {
    const maxG = Math.max(4, graph.stats.maxGeneration);
    return Array.from({ length: maxG }, (_, idx) => {
      const gen = idx + 1;
      return {
        gen,
        count: graph.stats.byGeneration[gen] ?? 0,
      };
    });
  }, [graph.stats.byGeneration, graph.stats.maxGeneration]);

  const basePhotoUrl = `${import.meta.env.BASE_URL}assets/photos/`;

  if (!activeStop) return null;

  return (
    <section
      ref={rootRef}
      className={`showcase-root ${ambientMode ? 'is-ambient-mode' : ''}`}
      data-theme={theme}
      data-slide-type={activeStop.type}
      data-ambient-mode={ambientMode ? 'true' : 'false'}
      data-paused={isPaused ? 'true' : 'false'}
      data-pause-reason={pauseReason}
      data-portrait-mode={showPortraitSlides ? 'true' : 'false'}
      aria-label="潘家家族祖譜 16:9 引導式畫布巡禮"
      onMouseEnter={() => {
        if (!ambientMode) setIsHovering(true);
      }}
      onMouseLeave={() => setIsHovering(false)}
      onFocusCapture={() => {
        if (!ambientMode) setIsFocusWithin(true);
      }}
      onBlurCapture={handleFocusBlur}
    >
      {/* 宣紙紋理與餐敘動態光暈層 */}
      <div className="showcase-grain" aria-hidden="true" />
      <div
        className={`showcase-ambient ${ambientMode ? 'is-active' : ''}`}
        aria-hidden="true"
      >
        <span className="showcase-ambient__orb showcase-ambient__orb--1" />
        <span className="showcase-ambient__orb showcase-ambient__orb--2" />
        <span className="showcase-ambient__orb showcase-ambient__orb--3" />
        <span className="showcase-ambient__watermark">
          <FamilyCrestSvg size={420} decorative />
        </span>
      </div>

      {/* 四角典藏回紋框 */}
      <HeritageFrameSvg />

      {/* 頂部導覽進度條 */}
      <div className="showcase-top-hud">
        <div
          className="showcase-progress-track"
          role="progressbar"
          aria-label="巡禮站點進度"
          aria-valuemin={1}
          aria-valuemax={stops.length}
          aria-valuenow={safeIndex + 1}
        >
          <div
            className="showcase-progress-fill"
            style={{
              transform: `scaleX(${(safeIndex + 1) / Math.max(1, stops.length)})`,
            }}
          />
        </div>

        {!ambientMode && (
          <div className="showcase-top-hud__pills">
            <span className="showcase-hud-badge tabular-nums">
              第 {safeIndex + 1} / {stops.length} 站・{zoomPercent}%
            </span>
            {isManualCamera && (
              <button
                type="button"
                className="showcase-hud-reset-btn"
                onClick={() => {
                  setIsManualCamera(false);
                  flyToCamera(activeStop.camera);
                }}
              >
                回到導覽鏡頭
              </button>
            )}
          </div>
        )}
      </div>

      {/* =====================================================================
          Prezi 風格真實祖譜大畫布舞台（149 列雙根樹 + 正交連線 + 鏡頭飛行）
         ===================================================================== */}
      <div
        ref={stageRef}
        className="showcase-stage"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
        onWheel={handleStageWheel}
      >
        <div
          ref={worldRef}
          className="showcase-world"
          style={{
            width: `${layout.width}px`,
            height: `${layout.height}px`,
            transform: formatWorldTransform(cameraRef.current, viewport),
          }}
        >
          {/* 雙根樹分組標頭 */}
          {layout.rootGroupHeaders.map((header) => (
            <div
              key={header.unitId}
              className="showcase-root-header"
              style={{
                left: `${header.x}px`,
                top: `${header.y}px`,
                width: `${header.width}px`,
              }}
            >
              <span className="showcase-root-header__label rare-han-text">
                {header.label}
              </span>
              {header.sublabel && (
                <span className="showcase-root-header__sub">
                  {header.sublabel}
                </span>
              )}
            </div>
          ))}

          {/* 正交連線與夫妻連接段 SVG 層 */}
          <svg
            className="showcase-world__svg"
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            fill="none"
            aria-hidden="true"
          >
            {layout.connectors.map((conn) => {
              const isHighlighted = conn.involvedUnitIds.some((uid) =>
                activeStop.highlightUnitIds.has(uid),
              );
              return (
                <path
                  key={conn.id}
                  d={conn.path}
                  className={`showcase-connector ${
                    isHighlighted ? 'is-highlighted' : ''
                  }`}
                />
              );
            })}
            {layout.spouseSegments.map((seg) => {
              const isHighlighted = activeStop.highlightUnitIds.has(seg.unitId);
              return (
                <line
                  key={seg.id}
                  x1={seg.x1}
                  y1={seg.y1}
                  x2={seg.x2}
                  y2={seg.y2}
                  className={`showcase-spouse-link ${
                    isHighlighted ? 'is-highlighted' : ''
                  }`}
                />
              );
            })}
          </svg>

          {/* 家族成員卡片節點層 */}
          {layout.units.map((unit) =>
            unit.cards.map((card) => {
              const { member } = card;
              const genKey = getGenerationTokenKey(member.generation);
              const isStopHighlighted =
                activeStop.highlightMemberIds.has(member.id) ||
                activeStop.highlightUnitIds.has(unit.unit.unitId);
              const isSelected = selectedMemberId === member.id;
              const cardStyle = {
                left: `${card.x}px`,
                top: `${card.y}px`,
                width: `${card.width}px`,
                minHeight: `${card.height}px`,
                '--card-gen-fg': `var(--gen-${genKey}-fg)`,
                '--card-gen-bg': `var(--gen-${genKey}-bg)`,
                '--card-gen-border': `var(--gen-${genKey}-border)`,
              } as CSSProperties;

              return (
                <button
                  key={member.id}
                  type="button"
                  className={[
                    'showcase-tree-card',
                    isStopHighlighted ? 'is-highlighted' : '',
                    isSelected ? 'is-selected' : '',
                    member.isDeceased ? 'is-deceased' : '',
                    member.isVirtualRoot ? 'is-virtual-root' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={cardStyle}
                  data-member-id={member.id}
                  data-generation={genKey}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleFocusCardOnCanvas(member);
                  }}
                  aria-label={`${member.name}${
                    member.altName ? `（${member.altName}）` : ''
                  }，${getGenerationLabel(member.generation)}，${member.branch}`}
                >
                  <span className="showcase-tree-card__top">
                    <span className="showcase-tree-card__gen">
                      {getGenerationLabel(member.generation)}
                    </span>
                    {member.isDeceased && (
                      <span
                        className="showcase-tree-card__deceased"
                        title="已歿長輩"
                      >
                        <DeceasedHaloIcon size={14} />
                        <span>懷念</span>
                      </span>
                    )}
                  </span>

                  <span className="showcase-tree-card__name rare-han-text">
                    {member.name}
                  </span>

                  {member.altName.trim() && (
                    <span className="showcase-tree-card__alt rare-han-sans">
                      {member.altName}
                    </span>
                  )}

                  {(member.birthYear.trim() || member.isVirtualRoot) && (
                    <span className="showcase-tree-card__meta tabular-nums">
                      {member.isVirtualRoot
                        ? '系統先祖根節點'
                        : `${member.birthYear.trim()} 年生`}
                    </span>
                  )}
                </button>
              );
            }),
          )}
        </div>
      </div>

      {/* =====================================================================
          懸浮故事導覽卡（支援收合、人像特寫、文化名錄、追思名單、統計看板）
         ===================================================================== */}
      <aside
        className={`showcase-story-card ${storyCollapsed ? 'is-collapsed' : ''}`}
        aria-label="導覽解說卡片"
      >
        <div className="showcase-story-card__header">
          <div className="showcase-story-card__badges">
            {activeStop.type === 'welcome' && (
              <FamilyCrestSvg size={36} decorative />
            )}
            <span className="showcase-story-card__station tabular-nums">
              {safeIndex + 1} / {stops.length}
            </span>
            <span className="showcase-story-card__tag">
              {activeStop.badgeLabel}
            </span>
          </div>

          <button
            type="button"
            className="showcase-collapse-btn"
            onClick={() => setStoryCollapsed((prev) => !prev)}
            aria-expanded={!storyCollapsed}
            aria-label={storyCollapsed ? '展開導覽解說卡片' : '收合導覽解說卡片'}
          >
            {storyCollapsed ? '展開解說' : '收合'}
          </button>
        </div>

        {!storyCollapsed && (
          <div className="showcase-story-card__body">
            <h1
              className={
                activeStop.type === 'welcome'
                  ? 'showcase-welcome__title rare-han-text'
                  : 'showcase-story-card__title rare-han-text'
              }
            >
              {activeStop.title}
            </h1>

            <p className="showcase-story-card__subtitle rare-han-sans">
              {activeStop.subtitle}
            </p>

            <p className="showcase-story-card__text">{activeStop.story}</p>

            {/* 人像特寫面板（由控制列「人像特寫」開關控制，預設關閉） */}
            {showPortraitSlides && portraitMember && (
              <div className="showcase-portrait-panel">
                <div className="showcase-portrait-frame">
                  {portraitMember.photoFile.trim() &&
                  !failedPhotos[portraitMember.id] ? (
                    <img
                      className="showcase-portrait-img"
                      src={`${basePhotoUrl}${portraitMember.photoFile.trim()}`}
                      alt={`${portraitMember.name} 肖像`}
                      onError={() =>
                        setFailedPhotos((prev) => ({
                          ...prev,
                          [portraitMember.id]: true,
                        }))
                      }
                    />
                  ) : (
                    <DefaultPortraitSvg
                      name={portraitMember.name}
                      generation={portraitMember.generation}
                      gender={portraitMember.gender}
                      className="showcase-portrait-fallback"
                    />
                  )}
                </div>

                <div className="showcase-portrait-info">
                  <div className="showcase-portrait-info__head">
                    <GenerationBadgeSvg
                      generation={portraitMember.generation}
                      size="sm"
                    />
                    {portraitMember.isDeceased && (
                      <span className="showcase-deceased-pill">
                        <DeceasedHaloIcon size={14} />
                        <span>永遠懷念</span>
                      </span>
                    )}
                  </div>
                  <h2 className="showcase-member__name rare-han-text">
                    {portraitMember.name}
                  </h2>
                  {portraitMember.altName.trim() && (
                    <p className="showcase-member__alt-name rare-han-sans">
                      {portraitMember.altName}
                    </p>
                  )}
                  <p className="showcase-member__bio">
                    {buildMemberSummary(portraitMember, graph)}
                  </p>
                </div>
              </div>
            )}

            {/* 文化印記雙語與長姓名焦點名單 */}
            {activeStop.type === 'cultural' &&
              activeStop.featuredMembers.length > 0 && (
                <div
                  className="showcase-cultural-list"
                  aria-label="族語原名與文化名錄"
                >
                  {activeStop.featuredMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`showcase-cultural-pill ${
                        selectedMemberId === m.id ? 'is-selected' : ''
                      }`}
                      onClick={() => handleFocusCardOnCanvas(m)}
                    >
                      <span className="showcase-cultural-pill__name rare-han-text">
                        {m.name}
                      </span>
                      {m.altName.trim() && (
                        <span className="showcase-cultural-pill__alt rare-han-sans">
                          {m.altName}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

            {/* 追思 13 位已歿長輩名單 */}
            {activeStop.type === 'memorial' &&
              activeStop.featuredMembers.length > 0 && (
                <div
                  className="showcase-memorial-ribbon"
                  aria-label="追思已歿長輩名錄"
                >
                  {activeStop.featuredMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`showcase-memorial-pill ${
                        selectedMemberId === m.id ? 'is-selected' : ''
                      }`}
                      onClick={() => handleFocusCardOnCanvas(m)}
                    >
                      <DeceasedHaloIcon size={15} />
                      <span className="showcase-memorial-pill__name rare-han-text">
                        {m.name}
                      </span>
                      <span className="showcase-memorial-pill__meta">
                        {getGenerationLabel(m.generation)}・{m.branch}
                      </span>
                    </button>
                  ))}
                </div>
              )}

            {/* 全族統計看板（6大支系 72/45/15/6/5/5 + 4世代 12/35/60/41） */}
            {activeStop.type === 'stats' && (
              <div className="showcase-stats-grid">
                <div className="showcase-stats-block">
                  <h3 className="showcase-stats-block__title">
                    六大支系分布（共 {graph.stats.totalRealMembers} 人）
                  </h3>
                  <ul className="showcase-bar-list">
                    {sortedBranches.map((b, idx) => (
                      <li key={b.branch} className="showcase-bar-item">
                        <div className="showcase-bar-item__row">
                          <span className="rare-han-sans">{b.branch}</span>
                          <span className="showcase-bar-item__num tabular-nums">
                            {b.total} 人
                          </span>
                        </div>
                        <div className="showcase-bar-track">
                          <div
                            className="showcase-bar-fill"
                            style={{
                              width: `${Math.max(
                                6,
                                Math.round((b.total / maxBranchTotal) * 100),
                              )}%`,
                              backgroundColor:
                                BRANCH_BAR_COLORS[idx % BRANCH_BAR_COLORS.length],
                            }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="showcase-stats-block">
                  <h3 className="showcase-stats-block__title">世代人數分布</h3>
                  <div className="showcase-gen-stat-chips">
                    {generationList.map((item) => (
                      <div key={item.gen} className="showcase-gen-stat-chip">
                        <GenerationBadgeSvg generation={item.gen} size="sm" />
                        <span className="showcase-gen-stat-chip__val tabular-nums">
                          {item.count} 人
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 一般站點的重點成員快速飛行膠囊 */}
            {activeStop.type !== 'cultural' &&
              activeStop.type !== 'memorial' &&
              activeStop.type !== 'stats' &&
              activeStop.featuredMembers.length > 0 && (
                <div
                  className="showcase-member-pills"
                  aria-label="本區段代表成員"
                >
                  {activeStop.featuredMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`showcase-member-pill ${
                        selectedMemberId === m.id ? 'is-selected' : ''
                      }`}
                      onClick={() => handleFocusCardOnCanvas(m)}
                    >
                      <span className="rare-han-text">{m.name}</span>
                      {m.altName.trim() && (
                        <span className="showcase-member-pill__alt">
                          {m.altName}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
          </div>
        )}
      </aside>

      {/* =====================================================================
          底部懸浮展演控制列（餐敘模式下收斂為角落精簡膠囊）
         ===================================================================== */}
      <nav
        className={`showcase-controls ${ambientMode ? 'is-ambient-minimal' : ''}`}
        aria-label="動態展演控制列"
      >
        {ambientMode ? (
          <div className="showcase-controls__group showcase-controls__ambient-bar">
            <span className="showcase-counter__num tabular-nums">
              {safeIndex + 1} / {stops.length}
            </span>

            <button
              type="button"
              className="showcase-icon-btn showcase-icon-btn--primary"
              onClick={handleTogglePlayPause}
              aria-label={isPaused ? '播放餐敘輪播' : '暫停餐敘輪播'}
              aria-pressed={isPaused}
            >
              {isPaused ? <ShowcasePlayIcon /> : <ShowcasePauseIcon />}
              <span className="showcase-btn-label">
                {isPaused ? '播放' : '暫停'}
              </span>
            </button>

            <button
              type="button"
              className="showcase-icon-btn showcase-icon-btn--accent"
              onClick={() => setAmbientMode(false)}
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
            {/* 章節快速跳轉膠囊 */}
            <div
              className="showcase-controls__group showcase-controls__tabs"
              role="group"
              aria-label="巡禮章節跳轉"
            >
              <button
                type="button"
                className={`showcase-pill-btn ${
                  activeStop.chapter === 'overview' ? 'is-active' : ''
                }`}
                aria-pressed={activeStop.chapter === 'overview'}
                onClick={() => handleJumpChapter('overview')}
              >
                總覽
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  activeStop.chapter === 'branches' ? 'is-active' : ''
                }`}
                aria-pressed={activeStop.chapter === 'branches'}
                onClick={() => handleJumpChapter('branches')}
              >
                <ShowcaseBranchIcon size={16} />
                <span>支系飛行</span>
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  activeStop.chapter === 'cultural' ? 'is-active' : ''
                }`}
                aria-pressed={activeStop.chapter === 'cultural'}
                onClick={() => handleJumpChapter('cultural')}
              >
                <ShowcaseCulturalIcon size={16} />
                <span>文化追思</span>
              </button>
              <button
                type="button"
                className={`showcase-pill-btn ${
                  activeStop.chapter === 'stats' ? 'is-active' : ''
                }`}
                aria-pressed={activeStop.chapter === 'stats'}
                onClick={() => handleJumpChapter('stats')}
              >
                統計
              </button>
            </div>

            {/* 播放與鏡頭飛行控制 */}
            <div className="showcase-controls__group showcase-controls__playback">
              <button
                type="button"
                className="showcase-icon-btn"
                onClick={handlePrev}
                aria-label="上一站"
              >
                <ShowcasePrevIcon />
              </button>

              <button
                type="button"
                className="showcase-icon-btn showcase-icon-btn--primary"
                onClick={handleTogglePlayPause}
                aria-label={isPaused ? '播放自動導覽' : '暫停自動導覽'}
                aria-pressed={isPaused}
              >
                {isPaused ? <ShowcasePlayIcon /> : <ShowcasePauseIcon />}
                <span className="showcase-btn-label">
                  {isPaused ? '播放' : '暫停'}
                </span>
              </button>

              <button
                type="button"
                className="showcase-icon-btn"
                onClick={handleNext}
                aria-label="下一站"
              >
                <ShowcaseNextIcon />
              </button>

              <div className="showcase-counter" aria-live="off">
                <span className="showcase-counter__num tabular-nums">
                  {safeIndex + 1} / {stops.length}
                </span>
                <span className="showcase-counter__status">
                  {pauseStatusLabel}
                </span>
              </div>
            </div>

            {/* 動作列 */}
            <div className="showcase-controls__group showcase-controls__actions">
              <button
                type="button"
                className={`showcase-icon-btn ${
                  showPortraitSlides ? 'is-toggled' : ''
                }`}
                onClick={() => setShowPortraitSlides((prev) => !prev)}
                aria-pressed={showPortraitSlides}
                aria-label={
                  showPortraitSlides
                    ? '關閉人像特寫（目前已開啟）'
                    : '開啟人像特寫（目前已關閉）'
                }
              >
                <ShowcasePortraitToggleIcon />
                <span className="showcase-btn-label">人像特寫</span>
              </button>

              <button
                type="button"
                className={`showcase-icon-btn ${ambientMode ? 'is-toggled' : ''}`}
                onClick={() => setAmbientMode((prev) => !prev)}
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
