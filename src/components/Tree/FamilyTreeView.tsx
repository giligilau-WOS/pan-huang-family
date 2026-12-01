import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CompositionEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  DISPLAY_BRANCH_ORDER,
  type BranchName,
  type FamilyGraph,
  type FamilyMember,
  type ThemeMode,
} from '../../types/family';
import {
  computeTreeLayout,
  getAncestorUnitIds,
  getCollapseToGenerationUnitIds,
  getGenerationLabel,
  type PositionedMemberCard,
  type TreeLayoutResult,
} from './treeLayout';
import { MemberCard } from './MemberCard';
import { MemberDetailDrawer } from './MemberDetailDrawer';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CloseIcon,
  CollapseLevelIcon,
  DeceasedHaloIcon,
  ExpandAllIcon,
  FitViewIcon,
  MoonIcon,
  SearchIcon,
  ShowcasePlayIcon,
  SunIcon,
  TreeBranchIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './TreeIcons';
import './FamilyTreeView.css';

export interface FamilyTreeViewProps {
  graph: FamilyGraph;
  theme: ThemeMode;
  onToggleTheme: () => void;
  focusedMemberId: string | null;
  onClearFocusedMember?: () => void;
  onOpenShowcase?: () => void;
  onOpenAdminForMember?: (memberId: string) => void;
}

interface CameraState {
  x: number;
  y: number;
  scale: number;
}

interface BranchPillItem {
  id: BranchName | 'ALL';
  label: string;
  count: number;
}

const MIN_SCALE = 0.16;
const MAX_SCALE = 2.2;
const ZOOM_STEP_FACTOR = 1.22;
const KEYBOARD_PAN_STEP = 84;
const DRAG_THRESHOLD_PX = 6;

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function FamilyTreeView({
  graph,
  theme,
  onToggleTheme,
  focusedMemberId,
  onClearFocusedMember,
  onOpenShowcase,
  onOpenAdminForMember,
}: FamilyTreeViewProps) {
  const [selectedBranch, setSelectedBranch] = useState<BranchName | 'ALL'>('ALL');
  const [collapsedUnitIds, setCollapsedUnitIds] = useState<Set<string>>(() => new Set());
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [highlightedMemberId, setHighlightedMemberId] = useState<string | null>(null);
  const [pendingCenterMemberId, setPendingCenterMemberId] = useState<string | null>(null);

  // Search state & strict IME composition tracking
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeSearchIndex, setActiveSearchIndex] = useState(0);
  const isComposingRef = useRef(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Viewport & camera state
  const viewportRef = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState<CameraState>({ x: 40, y: 24, scale: 0.78 });
  const cameraRef = useRef<CameraState>(camera);
  cameraRef.current = camera;

  const [isCameraAnimating, setIsCameraAnimating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const animTimerRef = useRef<number | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  // Active pointers for pan & two-finger pinch zoom
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'idle' | 'pending' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    startCamX: number;
    startCamY: number;
    didDrag: boolean;
    pinchStartDist: number;
    pinchStartScale: number;
    pinchWorldX: number;
    pinchWorldY: number;
  }>({
    mode: 'idle',
    startX: 0,
    startY: 0,
    startCamX: 0,
    startCamY: 0,
    didDrag: false,
    pinchStartDist: 1,
    pinchStartScale: 1,
    pinchWorldX: 0,
    pinchWorldY: 0,
  });

  // Compute deterministic overlap-free layout
  const layout: TreeLayoutResult = useMemo(
    () =>
      computeTreeLayout(graph, {
        branch: selectedBranch,
        collapsedUnitIds,
        theme,
      }),
    [graph, selectedBranch, collapsedUnitIds, theme],
  );

  // Build ordered branch filter pills (全族總覽 + 6 standard branches + any future custom branches)
  const branchPills: BranchPillItem[] = useMemo(() => {
    const statByBranch = new Map(
      graph.stats.branches.map((stat) => [stat.branch, stat.total]),
    );
    const items: BranchPillItem[] = [
      {
        id: 'ALL',
        label: '全族總覽',
        count: graph.stats.totalRealMembers,
      },
    ];
    const seen = new Set<string>();

    for (const branch of DISPLAY_BRANCH_ORDER) {
      seen.add(branch);
      items.push({
        id: branch,
        label: branch,
        count: statByBranch.get(branch) ?? 0,
      });
    }

    for (const stat of graph.stats.branches) {
      if (!seen.has(stat.branch) && stat.branch !== '潘家主幹') {
        items.push({
          id: stat.branch,
          label: stat.branch,
          count: stat.total,
        });
      }
    }

    return items;
  }, [graph.stats]);

  // Search results (matching Chinese name, altName, branch, and id)
  const searchResults: FamilyMember[] = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      return [];
    }
    const matches = graph.searchMembers({
      query: trimmed,
      branch: 'ALL',
      includeVirtualRoot: true,
    });
    const sorted = [...matches].sort((a, b) => {
      if (a.isVirtualRoot !== b.isVirtualRoot) {
        return a.isVirtualRoot ? 1 : -1;
      }
      return a.generation - b.generation;
    });
    return sorted;
  }, [graph, searchQuery]);

  const visibleSearchResults = useMemo(
    () => searchResults.slice(0, 24),
    [searchResults],
  );

  useEffect(() => {
    setActiveSearchIndex(0);
  }, [searchQuery]);

  // Close search dropdown on outside pointer down
  useEffect(() => {
    if (!isSearchOpen) {
      return;
    }
    const handleDocPointerDown = (event: PointerEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleDocPointerDown);
    return () => document.removeEventListener('pointerdown', handleDocPointerDown);
  }, [isSearchOpen]);

  // Camera animation helper
  const setCameraSmooth = useCallback((next: CameraState, animate: boolean) => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
    if (animate) {
      setIsCameraAnimating(true);
      animTimerRef.current = window.setTimeout(() => {
        setIsCameraAnimating(false);
        animTimerRef.current = null;
      }, 280);
    } else {
      setIsCameraAnimating(false);
    }
    setCamera(next);
  }, []);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  // Fit tree nicely into viewport (framing root cleanly when full tree is ultra-wide)
  const fitTreeToViewport = useCallback(
    (targetLayout: TreeLayoutResult, animate: boolean) => {
      const vp = viewportRef.current;
      if (!vp || targetLayout.units.length === 0) {
        return;
      }
      const vw = vp.clientWidth || 1024;
      const vh = vp.clientHeight || 640;
      const padX = vw < 640 ? 20 : 40;
      const padY = vw < 640 ? 64 : 48;
      const topClearance = vw < 640 ? 54 : 44;

      const fitScaleX = (vw - padX * 2) / targetLayout.width;
      const fitScaleY = (vh - padY - topClearance) / targetLayout.height;
      const naturalFit = Math.min(fitScaleX, fitScaleY);

      if (naturalFit >= 0.42) {
        const scale = clampScale(Math.min(1.0, naturalFit));
        const scaledW = targetLayout.width * scale;
        const scaledH = targetLayout.height * scale;
        const x = (vw - scaledW) / 2;
        const availH = vh - topClearance - 24;
        const y =
          scaledH < availH
            ? topClearance + (availH - scaledH) / 2
            : topClearance;
        setCameraSmooth({ x, y, scale }, animate);
        return;
      }

      // For very wide expanded trees (e.g. ALL 148 members), start at a crisp readable scale
      // anchored smoothly over the primary root unit so cards and root headers clear .tree-legend.
      const readableScale = clampScale(
        vw < 640 ? 0.54 : theme === 'projection' ? 0.62 : 0.72,
      );
      const firstRoot = targetLayout.units[0];
      const rootCenterX = firstRoot.x + firstRoot.width / 2;
      const x = vw / 2 - rootCenterX * readableScale;
      const y = Math.max(topClearance, padY - firstRoot.y * readableScale + 24);
      setCameraSmooth({ x, y, scale: readableScale }, animate);
    },
    [setCameraSmooth, theme],
  );

  // Center camera on a specific member card, reserving space for desktop drawer when open
  const centerOnCard = useCallback(
    (card: PositionedMemberCard, drawerWillBeOpen: boolean) => {
      const vp = viewportRef.current;
      if (!vp) {
        return;
      }
      const vw = vp.clientWidth || 1024;
      const vh = vp.clientHeight || 640;
      const reservedRight = drawerWillBeOpen && vw >= 920 ? 390 : 0;
      const visibleCenterX = (vw - reservedRight) / 2;
      const visibleCenterY = vh / 2;

      const minFocusScale = vw < 640 ? 0.78 : theme === 'projection' ? 0.9 : 0.94;
      const targetScale = clampScale(
        Math.min(1.18, Math.max(cameraRef.current.scale, minFocusScale)),
      );

      const cardCenterX = card.x + card.width / 2;
      const cardCenterY = card.y + card.height / 2;
      const nextX = visibleCenterX - cardCenterX * targetScale;
      const nextY = visibleCenterY - cardCenterY * targetScale;

      setCameraSmooth({ x: nextX, y: nextY, scale: targetScale }, true);
    },
    [setCameraSmooth, theme],
  );

  // Initial fit on mount & when branch changes (unless focusing a specific member)
  const lastFittedKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${selectedBranch}::${graph.members.length}`;
    if (pendingCenterMemberId || focusedMemberId) {
      lastFittedKeyRef.current = key;
      return;
    }
    if (lastFittedKeyRef.current !== key) {
      lastFittedKeyRef.current = key;
      const rafId = window.requestAnimationFrame(() => {
        fitTreeToViewport(layout, false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [
    selectedBranch,
    graph.members.length,
    layout,
    fitTreeToViewport,
    pendingCenterMemberId,
    focusedMemberId,
  ]);

  // Focus member workflow: switch branch if needed, expand ancestors, open drawer, center card
  const focusMember = useCallback(
    (memberId: string) => {
      const member = graph.byId.get(memberId);
      if (!member) {
        return;
      }

      if (selectedBranch !== 'ALL' && member.branch !== selectedBranch) {
        setSelectedBranch('ALL');
      }

      const unitId = graph.memberToUnitId.get(memberId);
      if (unitId) {
        const ancestors = getAncestorUnitIds(graph, unitId);
        if (ancestors.length > 0) {
          setCollapsedUnitIds((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const ancestorId of ancestors) {
              if (next.delete(ancestorId)) {
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      }

      setSelectedMemberId(memberId);
      setHighlightedMemberId(memberId);
      setPendingCenterMemberId(memberId);
      setIsSearchOpen(false);
    },
    [graph, selectedBranch],
  );

  // Handle incoming focusedMemberId prop from Showcase / Admin
  useEffect(() => {
    if (!focusedMemberId) {
      return;
    }
    focusMember(focusedMemberId);
    onClearFocusedMember?.();
  }, [focusedMemberId, focusMember, onClearFocusedMember]);

  // Execute pending camera centering once layout contains the target card
  useEffect(() => {
    if (!pendingCenterMemberId) {
      return;
    }
    const card = layout.cardsByMemberId.get(pendingCenterMemberId);
    if (!card) {
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      centerOnCard(card, true);
      setPendingCenterMemberId(null);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pendingCenterMemberId, layout, centerOnCard]);

  // Non-passive wheel zoom toward cursor
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) {
      return;
    }
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = vp.getBoundingClientRect();
      const cursorX = event.clientX - rect.left;
      const cursorY = event.clientY - rect.top;

      const deltaFactor = event.deltaY < 0 ? 1.11 : 1 / 1.11;
      const prev = cameraRef.current;
      const nextScale = clampScale(prev.scale * deltaFactor);
      const ratio = nextScale / prev.scale;

      setIsCameraAnimating(false);
      setCamera({
        scale: nextScale,
        x: cursorX - (cursorX - prev.x) * ratio,
        y: cursorY - (cursorY - prev.y) * ratio,
      });
    };

    vp.addEventListener('wheel', handleWheel, { passive: false });
    return () => vp.removeEventListener('wheel', handleWheel);
  }, []);

  // Pointer drag pan & two-finger touch pinch zoom
  const handleViewportPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-tree-overlay="true"]')) {
        return;
      }

      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      const count = pointersRef.current.size;
      if (count === 1) {
        gestureRef.current = {
          mode: 'pending',
          startX: event.clientX,
          startY: event.clientY,
          startCamX: cameraRef.current.x,
          startCamY: cameraRef.current.y,
          didDrag: false,
          pinchStartDist: 1,
          pinchStartScale: cameraRef.current.scale,
          pinchWorldX: 0,
          pinchWorldY: 0,
        };
      } else if (count === 2) {
        const pts = Array.from(pointersRef.current.values());
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const dist = Math.max(10, Math.hypot(dx, dy));
        const rect = event.currentTarget.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
        const cur = cameraRef.current;

        gestureRef.current = {
          mode: 'pinch',
          startX: midX,
          startY: midY,
          startCamX: cur.x,
          startCamY: cur.y,
          didDrag: true,
          pinchStartDist: dist,
          pinchStartScale: cur.scale,
          pinchWorldX: (midX - cur.x) / cur.scale,
          pinchWorldY: (midY - cur.y) / cur.scale,
        };
        setIsDragging(true);
        setIsCameraAnimating(false);
      }
    },
    [],
  );

  const handleViewportPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!pointersRef.current.has(event.pointerId)) {
        return;
      }
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      const g = gestureRef.current;
      if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
        const pts = Array.from(pointersRef.current.values());
        const dx = pts[1].x - pts[0].x;
        const dy = pts[1].y - pts[0].y;
        const dist = Math.max(10, Math.hypot(dx, dy));
        const rect = event.currentTarget.getBoundingClientRect();
        const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
        const midY = (pts[0].y + pts[1].y) / 2 - rect.top;

        const nextScale = clampScale(g.pinchStartScale * (dist / g.pinchStartDist));
        const nextX = midX - g.pinchWorldX * nextScale;
        const nextY = midY - g.pinchWorldY * nextScale;

        setIsCameraAnimating(false);
        setCamera({ x: nextX, y: nextY, scale: nextScale });
        return;
      }

      if (g.mode === 'pending' || g.mode === 'pan') {
        const dx = event.clientX - g.startX;
        const dy = event.clientY - g.startY;
        if (g.mode === 'pending') {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) {
            return;
          }
          g.mode = 'pan';
          g.didDrag = true;
          setIsDragging(true);
          setIsCameraAnimating(false);
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // Ignore capture errors on synthetic events
          }
        }

        setCamera({
          scale: cameraRef.current.scale,
          x: g.startCamX + dx,
          y: g.startCamY + dy,
        });
      }
    },
    [],
  );

  const handleViewportPointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      pointersRef.current.delete(event.pointerId);
      const g = gestureRef.current;

      if (g.didDrag) {
        suppressClickUntilRef.current = performance.now() + 90;
      }

      if (pointersRef.current.size === 1) {
        const remaining = Array.from(pointersRef.current.values())[0];
        gestureRef.current = {
          mode: 'pan',
          startX: remaining.x,
          startY: remaining.y,
          startCamX: cameraRef.current.x,
          startCamY: cameraRef.current.y,
          didDrag: true,
          pinchStartDist: 1,
          pinchStartScale: cameraRef.current.scale,
          pinchWorldX: 0,
          pinchWorldY: 0,
        };
        return;
      }

      gestureRef.current.mode = 'idle';
      gestureRef.current.didDrag = false;
      setIsDragging(false);
    },
    [],
  );

  // Zoom around viewport center (for toolbar buttons & keyboard +/-)
  const zoomAroundCenter = useCallback(
    (factor: number) => {
      const vp = viewportRef.current;
      const vw = vp?.clientWidth || 1024;
      const vh = vp?.clientHeight || 640;
      const cx = vw / 2;
      const cy = vh / 2;
      const prev = cameraRef.current;
      const nextScale = clampScale(prev.scale * factor);
      const ratio = nextScale / prev.scale;

      setCameraSmooth(
        {
          scale: nextScale,
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
        },
        true,
      );
    },
    [setCameraSmooth],
  );

  const handleZoomIn = useCallback(
    () => zoomAroundCenter(ZOOM_STEP_FACTOR),
    [zoomAroundCenter],
  );
  const handleZoomOut = useCallback(
    () => zoomAroundCenter(1 / ZOOM_STEP_FACTOR),
    [zoomAroundCenter],
  );
  const handleResetView = useCallback(
    () => fitTreeToViewport(layout, true),
    [fitTreeToViewport, layout],
  );

  const handleExpandAll = useCallback(() => {
    setCollapsedUnitIds(new Set());
  }, []);

  const handleCollapseToGen2 = useCallback(() => {
    const nextCollapsed = getCollapseToGenerationUnitIds(graph, selectedBranch, 2);
    setCollapsedUnitIds(nextCollapsed);
    window.requestAnimationFrame(() => {
      const nextLayout = computeTreeLayout(graph, {
        branch: selectedBranch,
        collapsedUnitIds: nextCollapsed,
        theme,
      });
      fitTreeToViewport(nextLayout, true);
    });
  }, [graph, selectedBranch, theme, fitTreeToViewport]);

  const handleToggleUnitCollapse = useCallback((unitId: string) => {
    if (performance.now() < suppressClickUntilRef.current) {
      return;
    }
    setCollapsedUnitIds((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) {
        next.delete(unitId);
      } else {
        next.add(unitId);
      }
      return next;
    });
  }, []);

  const handleSelectCard = useCallback((memberId: string) => {
    if (performance.now() < suppressClickUntilRef.current) {
      return;
    }
    setSelectedMemberId(memberId);
    setHighlightedMemberId(memberId);
  }, []);

  const handleBranchChange = useCallback((branch: BranchName | 'ALL') => {
    setSelectedBranch(branch);
    setCollapsedUnitIds(new Set());
    setIsSearchOpen(false);
  }, []);

  // Keyboard navigation on tree canvas (arrows to pan, +/- to zoom, 0 to reset)
  const handleViewportKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const step = event.shiftKey ? KEYBOARD_PAN_STEP * 2 : KEYBOARD_PAN_STEP;
      const cur = cameraRef.current;

      switch (event.key) {
        case 'ArrowUp':
          event.preventDefault();
          setCameraSmooth({ ...cur, y: cur.y + step }, true);
          break;
        case 'ArrowDown':
          event.preventDefault();
          setCameraSmooth({ ...cur, y: cur.y - step }, true);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          setCameraSmooth({ ...cur, x: cur.x + step }, true);
          break;
        case 'ArrowRight':
          event.preventDefault();
          setCameraSmooth({ ...cur, x: cur.x - step }, true);
          break;
        case '+':
        case '=':
          event.preventDefault();
          handleZoomIn();
          break;
        case '-':
        case '_':
          event.preventDefault();
          handleZoomOut();
          break;
        case '0':
          event.preventDefault();
          handleResetView();
          break;
        default:
          break;
      }
    },
    [setCameraSmooth, handleZoomIn, handleZoomOut, handleResetView],
  );

  // Search IME composition & keyboard handling
  const handleSearchCompositionStart = useCallback(
    (_event: CompositionEvent<HTMLInputElement>) => {
      isComposingRef.current = true;
    },
    [],
  );

  const handleSearchCompositionEnd = useCallback(
    (_event: CompositionEvent<HTMLInputElement>) => {
      isComposingRef.current = false;
    },
    [],
  );

  const handleSearchKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      const nativeEvent = event.nativeEvent as KeyboardEvent;
      // Strict IME composition guard: NEVER trigger selection while composing CJK characters
      if (
        isComposingRef.current ||
        nativeEvent.isComposing ||
        event.keyCode === 229
      ) {
        return;
      }

      if (event.key === 'ArrowDown') {
        if (visibleSearchResults.length > 0) {
          event.preventDefault();
          setIsSearchOpen(true);
          setActiveSearchIndex((prev) => (prev + 1) % visibleSearchResults.length);
        }
        return;
      }

      if (event.key === 'ArrowUp') {
        if (visibleSearchResults.length > 0) {
          event.preventDefault();
          setIsSearchOpen(true);
          setActiveSearchIndex(
            (prev) =>
              (prev - 1 + visibleSearchResults.length) % visibleSearchResults.length,
          );
        }
        return;
      }

      if (event.key === 'Enter') {
        if (visibleSearchResults.length > 0) {
          event.preventDefault();
          const chosen =
            visibleSearchResults[activeSearchIndex] ?? visibleSearchResults[0];
          if (chosen) {
            focusMember(chosen.id);
          }
        }
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        setIsSearchOpen(false);
      }
    },
    [visibleSearchResults, activeSearchIndex, focusMember],
  );

  const selectedMember: FamilyMember | null = useMemo(() => {
    if (!selectedMemberId) {
      return null;
    }
    return graph.byId.get(selectedMemberId) ?? null;
  }, [graph, selectedMemberId]);

  const activeUnitId = useMemo(() => {
    const id = selectedMemberId ?? highlightedMemberId;
    return id ? (graph.memberToUnitId.get(id) ?? null) : null;
  }, [graph, selectedMemberId, highlightedMemberId]);

  const zoomPercent = Math.round(camera.scale * 100);

  return (
    <section
      className="tree-view"
      aria-label="互動家族祖譜"
      data-theme-mode={theme}
    >
      {/* Top Filter & Search Bar */}
      <div className="tree-toolbar">
        <div className="tree-toolbar__top-row">
          {/* Real-time Search Box with strict IME safety */}
          <div className="tree-search" ref={searchContainerRef}>
            <label htmlFor="tree-member-search" className="sr-only">
              搜尋家族成員（姓名、族語原名、支系或編號）
            </label>
            <span className="tree-search__icon" aria-hidden="true">
              <SearchIcon size={18} />
            </span>
            <input
              ref={searchInputRef}
              id="tree-member-search"
              type="search"
              className="tree-search__input"
              placeholder="搜尋姓名、族語原名（如 Selep、Lavakau）、支系或編號…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsSearchOpen(true);
              }}
              onFocus={() => {
                if (searchQuery.trim().length > 0) {
                  setIsSearchOpen(true);
                }
              }}
              onCompositionStart={handleSearchCompositionStart}
              onCompositionEnd={handleSearchCompositionEnd}
              onKeyDown={handleSearchKeyDown}
              autoComplete="off"
              spellCheck={false}
              role="combobox"
              aria-expanded={isSearchOpen && searchQuery.trim().length > 0}
              aria-controls="tree-search-listbox"
              aria-autocomplete="list"
              aria-activedescendant={
                isSearchOpen && visibleSearchResults[activeSearchIndex]
                  ? `tree-search-option-${visibleSearchResults[activeSearchIndex].id}`
                  : undefined
              }
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                className="tree-search__clear"
                onClick={() => {
                  setSearchQuery('');
                  setIsSearchOpen(false);
                  searchInputRef.current?.focus();
                }}
                aria-label="清除搜尋關鍵字"
              >
                <CloseIcon size={16} />
              </button>
            )}

            {isSearchOpen && searchQuery.trim().length > 0 && (
              <div
                id="tree-search-listbox"
                className="tree-search__dropdown"
                role="listbox"
                aria-label="搜尋結果"
              >
                {visibleSearchResults.length === 0 ? (
                  <div className="tree-search__empty" role="status">
                    找不到符合「{searchQuery.trim()}」的家族成員
                  </div>
                ) : (
                  <>
                    <div className="tree-search__summary tabular-nums">
                      找到 {searchResults.length} 位符合成員
                      {searchResults.length > visibleSearchResults.length
                        ? `（顯示前 ${visibleSearchResults.length} 筆）`
                        : ''}
                    </div>
                    <ul className="tree-search__list">
                      {visibleSearchResults.map((member, index) => {
                        const alt = member.altName.trim();
                        const isActive = index === activeSearchIndex;
                        return (
                          <li
                            key={member.id}
                            id={`tree-search-option-${member.id}`}
                            role="option"
                            aria-selected={isActive}
                          >
                            <button
                              type="button"
                              className={`tree-search__option ${isActive ? 'is-active' : ''}`}
                              onClick={() => focusMember(member.id)}
                              onMouseEnter={() => setActiveSearchIndex(index)}
                            >
                              <span className="tree-search__option-main">
                                <span className="tree-search__option-name rare-han-text">
                                  {member.name}
                                </span>
                                {alt && (
                                  <span
                                    className="tree-search__option-alt bilingual-alt-name"
                                    lang="pwn"
                                  >
                                    {alt}
                                  </span>
                                )}
                              </span>
                              <span className="tree-search__option-meta">
                                {member.isDeceased && (
                                  <span className="tree-search__deceased-tag">
                                    <DeceasedHaloIcon size={12} />
                                    <span>故</span>
                                  </span>
                                )}
                                <span className="tree-search__gen-tag">
                                  {getGenerationLabel(member.generation)}
                                </span>
                                <span className="tree-search__branch-tag">
                                  {member.branch}
                                </span>
                                <span className="tree-search__id-tag tabular-nums">
                                  {member.id}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Top-right quick controls (Showcase + Quick Theme Toggle) */}
          <div className="tree-toolbar__actions">
            {onOpenShowcase && (
              <button
                type="button"
                className="tree-toolbar__btn"
                onClick={onOpenShowcase}
                aria-label="開啟聚會動態展示模式"
              >
                <ShowcasePlayIcon size={18} />
                <span className="tree-toolbar__btn-label">聚會展演</span>
              </button>
            )}

            <button
              type="button"
              className="tree-toolbar__btn tree-toolbar__btn--theme"
              onClick={onToggleTheme}
              aria-pressed={theme === 'projection'}
              aria-label={
                theme === 'paper'
                  ? '目前為日常紙本風，點擊切換為聚會投影模式'
                  : '目前為聚會投影模式，點擊切換為日常紙本風'
              }
            >
              {theme === 'paper' ? <MoonIcon size={18} /> : <SunIcon size={18} />}
              <span>{theme === 'paper' ? '聚會投影' : '日常紙本'}</span>
            </button>
          </div>
        </div>

        {/* Branch Quick-Filter Pills */}
        <div
          className="tree-branches"
          role="tablist"
          aria-label="支系快速篩選"
        >
          {branchPills.map((pill) => {
            const isActive = selectedBranch === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`tree-branch-pill ${isActive ? 'is-active' : ''}`}
                onClick={() => handleBranchChange(pill.id)}
              >
                {pill.id === 'ALL' && <TreeBranchIcon size={15} />}
                <span className="tree-branch-pill__label">{pill.label}</span>
                <span className="tree-branch-pill__count tabular-nums">
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Pan/Zoom Tree Canvas */}
      <div
        ref={viewportRef}
        className={`tree-viewport ${isDragging ? 'is-dragging' : ''}`}
        tabIndex={0}
        role="region"
        aria-label="互動家族祖譜畫布，可使用滑鼠拖曳、滾輪縮放、雙指縮放或鍵盤方向鍵瀏覽"
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={handleViewportPointerEnd}
        onPointerCancel={handleViewportPointerEnd}
        onKeyDown={handleViewportKeyDown}
        data-testid="tree-viewport"
      >
        {/* Subtle Generation & Deceased Legend */}
        <div
          className="tree-legend"
          aria-label="世代與狀態圖例"
          data-tree-overlay="true"
        >
          <span className="tree-legend__item tree-legend__item--gen-0">
            <span className="tree-legend__swatch" aria-hidden="true" />
            <span>先祖</span>
          </span>
          <span className="tree-legend__item tree-legend__item--gen-1">
            <span className="tree-legend__swatch" aria-hidden="true" />
            <span>第1代</span>
          </span>
          <span className="tree-legend__item tree-legend__item--gen-2">
            <span className="tree-legend__swatch" aria-hidden="true" />
            <span>第2代</span>
          </span>
          <span className="tree-legend__item tree-legend__item--gen-3">
            <span className="tree-legend__swatch" aria-hidden="true" />
            <span>第3代</span>
          </span>
          <span className="tree-legend__item tree-legend__item--gen-4">
            <span className="tree-legend__swatch" aria-hidden="true" />
            <span>第4代</span>
          </span>
          <span className="tree-legend__item tree-legend__item--deceased">
            <DeceasedHaloIcon size={13} />
            <span>故／已歿</span>
          </span>
        </div>

        {/* Pan/Zoom Transformed Stage */}
        <div
          className={`tree-stage ${isCameraAnimating ? 'is-animating' : ''}`}
          style={{
            width: `${layout.width}px`,
            height: `${layout.height}px`,
            transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`,
          }}
          data-testid="tree-stage"
        >
          {/* Independent Root Tree Headers (Dual-root view in ALL mode) */}
          {layout.rootGroupHeaders.map((header) => (
            <div
              key={header.unitId}
              className="tree-root-header"
              style={{
                left: `${header.x}px`,
                top: `${header.y}px`,
              }}
            >
              <span className="tree-root-header__title">{header.label}</span>
              {header.sublabel && (
                <span className="tree-root-header__sub">{header.sublabel}</span>
              )}
            </div>
          ))}

          {/* Orthogonal SVG Connectors Layer */}
          <svg
            className="tree-connectors-svg"
            width={layout.width}
            height={layout.height}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            aria-hidden="true"
          >
            {layout.connectors.map((connector) => {
              const isHighlightedConn =
                activeUnitId !== null &&
                connector.involvedUnitIds.includes(activeUnitId);
              return (
                <path
                  key={connector.id}
                  d={connector.path}
                  className={`tree-connector-path ${isHighlightedConn ? 'is-active' : ''}`}
                />
              );
            })}

            {layout.spouseSegments.map((seg) => {
              const isHighlightedSpouse =
                activeUnitId !== null && seg.unitId === activeUnitId;
              return (
                <g key={seg.id}>
                  <line
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    className={`tree-spouse-line ${isHighlightedSpouse ? 'is-active' : ''}`}
                  />
                  <circle
                    cx={(seg.x1 + seg.x2) / 2}
                    cy={seg.y1}
                    r="3.5"
                    className={`tree-spouse-node ${isHighlightedSpouse ? 'is-active' : ''}`}
                  />
                </g>
              );
            })}
          </svg>

          {/* Member Cards & Per-Unit Collapse/Expand Toggles */}
          {layout.units.map((positionedUnit) => {
            const primaryName =
              positionedUnit.cards[0]?.member.name ?? positionedUnit.unit.primaryId;

            return (
              <div
                key={positionedUnit.unit.unitId}
                className="tree-unit-group"
                data-unit-id={positionedUnit.unit.unitId}
              >
                {positionedUnit.cards.map((card) => (
                  <MemberCard
                    key={card.member.id}
                    card={card}
                    isSelected={selectedMemberId === card.member.id}
                    isHighlighted={highlightedMemberId === card.member.id}
                    onSelect={handleSelectCard}
                  />
                ))}

                {positionedUnit.hasChildren && (
                  <button
                    type="button"
                    className={`tree-unit-toggle ${positionedUnit.isCollapsed ? 'is-collapsed' : 'is-expanded'}`}
                    style={{
                      left: `${positionedUnit.stemX}px`,
                      top: `${positionedUnit.y + positionedUnit.height + 8}px`,
                    }}
                    onClick={() => handleToggleUnitCollapse(positionedUnit.unit.unitId)}
                    aria-expanded={!positionedUnit.isCollapsed}
                    aria-label={
                      positionedUnit.isCollapsed
                        ? `展開 ${primaryName} 的後代（共 ${positionedUnit.descendantPersonCount} 人）`
                        : `收合 ${primaryName} 的後代（共 ${positionedUnit.descendantPersonCount} 人）`
                    }
                    title={
                      positionedUnit.isCollapsed
                        ? `展開後代（+${positionedUnit.descendantPersonCount} 人）`
                        : '收合此支後代'
                    }
                  >
                    {positionedUnit.isCollapsed ? (
                      <>
                        <ChevronDownIcon size={16} />
                        <span className="tree-unit-toggle__count tabular-nums">
                          +{positionedUnit.descendantPersonCount} 人
                        </span>
                      </>
                    ) : (
                      <ChevronUpIcon size={16} />
                    )}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Floating Zoom & Expand/Collapse Toolbar (Bottom-Left so Right Drawer never overlaps) */}
        <div
          className="tree-controls"
          role="toolbar"
          aria-label="族譜縮放與展開控制"
          data-tree-overlay="true"
        >
          <button
            type="button"
            className="tree-control-btn"
            onClick={handleZoomIn}
            aria-label="放大"
            title="放大（+）"
          >
            <ZoomInIcon size={20} />
            <span className="tree-control-btn__label">放大</span>
          </button>

          <button
            type="button"
            className="tree-control-btn"
            onClick={handleZoomOut}
            aria-label="縮小"
            title="縮小（-）"
          >
            <ZoomOutIcon size={20} />
            <span className="tree-control-btn__label">縮小</span>
          </button>

          <span
            className="tree-controls__zoom-readout tabular-nums"
            aria-live="polite"
            aria-label={`目前縮放比例 ${zoomPercent}%`}
          >
            {zoomPercent}%
          </span>

          <button
            type="button"
            className="tree-control-btn"
            onClick={handleResetView}
            aria-label="重設全覽"
            title="重設全覽（0）"
          >
            <FitViewIcon size={20} />
            <span className="tree-control-btn__label">重設全覽</span>
          </button>

          <button
            type="button"
            className="tree-control-btn"
            onClick={handleExpandAll}
            aria-label="全部展開"
            title="展開目前所有世代"
          >
            <ExpandAllIcon size={20} />
            <span className="tree-control-btn__label">全部展開</span>
          </button>

          <button
            type="button"
            className="tree-control-btn"
            onClick={handleCollapseToGen2}
            aria-label="收合至第2代"
            title="收合第3代以下後代，聚焦前兩代"
          >
            <CollapseLevelIcon size={20} />
            <span className="tree-control-btn__label">收合至第2代</span>
          </button>
        </div>

        {/* Empty state safeguard */}
        {layout.units.length === 0 && (
          <div className="tree-empty-state" role="status">
            <p>目前篩選條件下尚無可顯示的家族成員。</p>
            <button
              type="button"
              className="tree-empty-state__btn"
              onClick={() => handleBranchChange('ALL')}
            >
              回到全族總覽
            </button>
          </div>
        )}
      </div>

      {/* Member Detail Slide-Over Drawer */}
      <MemberDetailDrawer
        graph={graph}
        member={selectedMember}
        onClose={() => setSelectedMemberId(null)}
        onSelectRelative={focusMember}
        onCenterOnMember={(memberId) => {
          const card = layout.cardsByMemberId.get(memberId);
          if (card) {
            centerOnCard(card, true);
          } else {
            focusMember(memberId);
          }
        }}
        onOpenAdminForMember={onOpenAdminForMember}
      />
    </section>
  );
}
