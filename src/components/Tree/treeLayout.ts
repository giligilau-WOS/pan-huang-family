import type {
  BranchName,
  FamilyGraph,
  FamilyMember,
  FamilyUnitNode,
  GenerationLevel,
  ThemeMode,
} from '../../types/family';

export interface PositionedMemberCard {
  member: FamilyMember;
  unitId: string;
  isPrimary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedUnit {
  unit: FamilyUnitNode;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** X coordinate where the parent-to-children vertical stem starts */
  stemX: number;
  /** Y coordinate where the parent-to-children vertical stem starts */
  stemStartY: number;
  /** X coordinate of the primary member card's horizontal center (child incoming anchor) */
  primaryCenterX: number;
  cards: PositionedMemberCard[];
  hasChildren: boolean;
  isCollapsed: boolean;
  descendantPersonCount: number;
  descendantUnitCount: number;
}

export interface SpouseConnectorSegment {
  id: string;
  unitId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  memberIds: [string, string];
}

export interface OrthogonalConnector {
  id: string;
  parentUnitId: string;
  childUnitId?: string;
  kind: 'stem' | 'bus' | 'drop' | 'single-child';
  path: string;
  involvedUnitIds: string[];
}

export interface RootGroupHeader {
  unitId: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  width: number;
}

export interface TreeLayoutResult {
  units: PositionedUnit[];
  cardsByMemberId: ReadonlyMap<string, PositionedMemberCard>;
  unitsById: ReadonlyMap<string, PositionedUnit>;
  spouseSegments: SpouseConnectorSegment[];
  connectors: OrthogonalConnector[];
  rootGroupHeaders: RootGroupHeader[];
  width: number;
  height: number;
  visibleUnitCount: number;
  visibleMemberCount: number;
}

export interface TreeLayoutOptions {
  branch: BranchName | 'ALL';
  collapsedUnitIds: ReadonlySet<string>;
  theme: ThemeMode;
}

interface LayoutMetrics {
  minCardWidth: number;
  midCardWidth: number;
  maxCardWidth: number;
  nameFontSize: number;
  nameLineHeight: number;
  altFontSize: number;
  altLineHeight: number;
  horizontalPadding: number;
  topRowHeight: number;
  metaFooterHeight: number;
  baseChromeY: number;
  safetyBuffer: number;
  spouseGap: number;
  siblingGap: number;
  rootGap: number;
  verticalGap: number;
  busDropHeight: number;
  canvasPaddingX: number;
  canvasPaddingTopSingle: number;
  canvasPaddingTopMulti: number;
  canvasPaddingBottom: number;
}

function getLayoutMetrics(theme: ThemeMode): LayoutMetrics {
  if (theme === 'projection') {
    return {
      minCardWidth: 224,
      midCardWidth: 258,
      maxCardWidth: 294,
      nameFontSize: 22,
      nameLineHeight: 31,
      altFontSize: 17,
      altLineHeight: 25,
      horizontalPadding: 40,
      topRowHeight: 34,
      metaFooterHeight: 24,
      baseChromeY: 38,
      safetyBuffer: 18,
      spouseGap: 38,
      siblingGap: 42,
      rootGap: 112,
      verticalGap: 108,
      busDropHeight: 24,
      canvasPaddingX: 72,
      canvasPaddingTopSingle: 56,
      canvasPaddingTopMulti: 96,
      canvasPaddingBottom: 112,
    };
  }

  return {
    minCardWidth: 188,
    midCardWidth: 216,
    maxCardWidth: 246,
    nameFontSize: 18,
    nameLineHeight: 26,
    altFontSize: 15,
    altLineHeight: 22,
    horizontalPadding: 32,
    topRowHeight: 28,
    metaFooterHeight: 22,
    baseChromeY: 32,
    safetyBuffer: 16,
    spouseGap: 32,
    siblingGap: 34,
    rootGap: 92,
    verticalGap: 96,
    busDropHeight: 22,
    canvasPaddingX: 56,
    canvasPaddingTopSingle: 48,
    canvasPaddingTopMulti: 84,
    canvasPaddingBottom: 96,
  };
}

/**
 * Formats generation level into an explicit Traditional Chinese label.
 * Never relies on color alone to convey generation hierarchy.
 */
export function getGenerationLabel(generation: GenerationLevel): string {
  if (generation <= 0) {
    return '先祖';
  }
  return `第${generation}代`;
}

/**
 * Filters out stray punctuation-only artifacts (e.g. "," or "],[") from CSV bio/note fields.
 */
export function cleanDisplayText(raw: string | undefined | null): string {
  if (!raw) {
    return '';
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  if (/^[\s,.;:[\]{}()'"`~!?/\\|「」『』、。，．·]+$/.test(trimmed)) {
    return '';
  }
  return trimmed;
}

/**
 * Estimates visual width in em units for mixed CJK + Latin strings.
 */
function estimateVisualEmWidth(text: string): number {
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code > 0x2e80) {
      units += 1.06;
    } else if (ch === ' ') {
      units += 0.35;
    } else if (ch === '.' || ch === '·' || ch === '-' || ch === 'i' || ch === 'l') {
      units += 0.42;
    } else {
      units += 0.64;
    }
  }
  return units;
}

function estimateCardDimensions(
  member: FamilyMember,
  metrics: LayoutMetrics,
): { width: number; height: number } {
  const nameEm = estimateVisualEmWidth(member.name);
  const altText = member.altName.trim();
  const altEm = altText ? estimateVisualEmWidth(altText) : 0;

  let width = metrics.minCardWidth;
  if (nameEm >= 7.2 || altEm >= 7.5) {
    width = metrics.maxCardWidth;
  } else if (nameEm >= 4.5 || altEm > 0 || member.isVirtualRoot) {
    width = metrics.midCardWidth;
  }

  // Conservative 0.85 usable width factor guarantees zero clipping or overlap across system fonts
  const usableWidth = Math.max(80, (width - metrics.horizontalPadding) * 0.85);
  const nameLines = Math.max(
    1,
    Math.ceil((nameEm * metrics.nameFontSize) / usableWidth),
  );
  const altLines = altText
    ? Math.max(1, Math.ceil((altEm * metrics.altFontSize) / usableWidth))
    : 0;

  const hasFooterMeta = Boolean(member.birthYear.trim() || member.isVirtualRoot);

  const height =
    metrics.topRowHeight +
    metrics.baseChromeY +
    nameLines * metrics.nameLineHeight +
    (altLines > 0 ? 6 + altLines * metrics.altLineHeight : 0) +
    (hasFooterMeta ? 6 + metrics.metaFooterHeight : 0) +
    metrics.safetyBuffer;

  return { width, height: Math.ceil(height) };
}

interface LayoutWorkNode {
  unit: FamilyUnitNode;
  depth: number;
  members: FamilyMember[];
  cardWidths: number[];
  unitWidth: number;
  unitHeight: number;
  /** Offset of parent stem X relative to unit.x */
  stemOffsetX: number;
  /** Offset of primary card center X relative to unit.x */
  primaryCenterOffsetX: number;
  hasChildren: boolean;
  isCollapsed: boolean;
  descendantPersonCount: number;
  descendantUnitCount: number;
  visibleChildren: LayoutWorkNode[];
  subtreeWidth: number;
  childrenTotalWidth: number;
  x: number;
  y: number;
}

function countSubtreeDescendants(
  graph: FamilyGraph,
  startUnitId: string,
): { personCount: number; unitCount: number } {
  const startUnit = graph.unitsById.get(startUnitId);
  if (!startUnit || startUnit.childUnitIds.length === 0) {
    return { personCount: 0, unitCount: 0 };
  }

  const visited = new Set<string>([startUnitId]);
  const queue: string[] = [...startUnit.childUnitIds];
  let personCount = 0;
  let unitCount = 0;

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (!currentId || visited.has(currentId)) {
      continue;
    }
    visited.add(currentId);

    const unit = graph.unitsById.get(currentId);
    if (!unit) {
      continue;
    }
    unitCount += 1;

    if (graph.byId.has(unit.primaryId)) {
      personCount += 1;
    }
    for (const spouseId of unit.spouseIds) {
      if (graph.byId.has(spouseId)) {
        personCount += 1;
      }
    }

    for (const childId of unit.childUnitIds) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }
  }

  return { personCount, unitCount };
}

function resolveUnitMembers(graph: FamilyGraph, unit: FamilyUnitNode): FamilyMember[] {
  const list: FamilyMember[] = [];
  const seen = new Set<string>();
  const primary = graph.byId.get(unit.primaryId);
  if (primary) {
    list.push(primary);
    seen.add(primary.id);
  }
  for (const spouseId of unit.spouseIds) {
    if (seen.has(spouseId)) {
      continue;
    }
    const spouse = graph.byId.get(spouseId);
    if (spouse) {
      list.push(spouse);
      seen.add(spouse.id);
    }
  }
  return list;
}

function buildWorkTree(
  graph: FamilyGraph,
  unitId: string,
  depth: number,
  collapsedUnitIds: ReadonlySet<string>,
  metrics: LayoutMetrics,
  visited: Set<string>,
): LayoutWorkNode | null {
  if (visited.has(unitId)) {
    return null;
  }
  const unit = graph.unitsById.get(unitId);
  if (!unit) {
    return null;
  }
  const members = resolveUnitMembers(graph, unit);
  if (members.length === 0) {
    return null;
  }
  visited.add(unitId);

  const cardWidths: number[] = [];
  let maxCardHeight = 0;
  for (const member of members) {
    const dim = estimateCardDimensions(member, metrics);
    cardWidths.push(dim.width);
    if (dim.height > maxCardHeight) {
      maxCardHeight = dim.height;
    }
  }

  const totalCardsWidth = cardWidths.reduce((sum, w) => sum + w, 0);
  const unitWidth =
    totalCardsWidth + Math.max(0, members.length - 1) * metrics.spouseGap;
  const primaryCenterOffsetX = cardWidths[0] / 2;

  let stemOffsetX: number;
  if (members.length === 1) {
    stemOffsetX = cardWidths[0] / 2;
  } else if (members.length === 2) {
    // Exact horizontal midpoint of the spouse connector bar between card 0 and card 1
    stemOffsetX = cardWidths[0] + metrics.spouseGap / 2;
  } else {
    stemOffsetX = unitWidth / 2;
  }

  const validChildIds = unit.childUnitIds.filter(
    (childId) => !visited.has(childId) && graph.unitsById.has(childId),
  );
  const hasChildren = validChildIds.length > 0;
  const isCollapsed = hasChildren && collapsedUnitIds.has(unit.unitId);
  const { personCount: descendantPersonCount, unitCount: descendantUnitCount } =
    hasChildren
      ? countSubtreeDescendants(graph, unit.unitId)
      : { personCount: 0, unitCount: 0 };

  const visibleChildren: LayoutWorkNode[] = [];
  if (hasChildren && !isCollapsed) {
    for (const childId of validChildIds) {
      const childNode = buildWorkTree(
        graph,
        childId,
        depth + 1,
        collapsedUnitIds,
        metrics,
        visited,
      );
      if (childNode) {
        visibleChildren.push(childNode);
      }
    }
  }

  let childrenTotalWidth = 0;
  if (visibleChildren.length > 0) {
    childrenTotalWidth =
      visibleChildren.reduce((sum, child) => sum + child.subtreeWidth, 0) +
      (visibleChildren.length - 1) * metrics.siblingGap;
  }

  const subtreeWidth = Math.max(unitWidth, childrenTotalWidth);

  return {
    unit,
    depth,
    members,
    cardWidths,
    unitWidth,
    unitHeight: maxCardHeight,
    stemOffsetX,
    primaryCenterOffsetX,
    hasChildren,
    isCollapsed,
    descendantPersonCount,
    descendantUnitCount,
    visibleChildren,
    subtreeWidth,
    childrenTotalWidth,
    x: 0,
    y: 0,
  };
}

function collectMaxDepthHeights(
  node: LayoutWorkNode,
  maxHeightByDepth: Map<number, number>,
): void {
  const prev = maxHeightByDepth.get(node.depth) ?? 0;
  if (node.unitHeight > prev) {
    maxHeightByDepth.set(node.depth, node.unitHeight);
  }
  for (const child of node.visibleChildren) {
    collectMaxDepthHeights(child, maxHeightByDepth);
  }
}

function assignCoordinates(
  node: LayoutWorkNode,
  leftX: number,
  depthY: ReadonlyMap<number, number>,
  metrics: LayoutMetrics,
): void {
  node.y = depthY.get(node.depth) ?? metrics.canvasPaddingTopSingle;

  if (node.visibleChildren.length === 0) {
    node.x = leftX + (node.subtreeWidth - node.unitWidth) / 2;
    return;
  }

  let cursorX = leftX + (node.subtreeWidth - node.childrenTotalWidth) / 2;
  for (const child of node.visibleChildren) {
    assignCoordinates(child, cursorX, depthY, metrics);
    cursorX += child.subtreeWidth + metrics.siblingGap;
  }

  const firstChild = node.visibleChildren[0];
  const lastChild = node.visibleChildren[node.visibleChildren.length - 1];
  const firstAnchorX = firstChild.x + firstChild.primaryCenterOffsetX;
  const lastAnchorX = lastChild.x + lastChild.primaryCenterOffsetX;
  const idealStemX = (firstAnchorX + lastAnchorX) / 2;
  const idealX = idealStemX - node.stemOffsetX;

  // Strictly clamp inside [leftX, leftX + subtreeWidth - unitWidth] to guarantee ZERO overlaps
  const minAllowedX = leftX;
  const maxAllowedX = leftX + node.subtreeWidth - node.unitWidth;
  node.x = Math.min(maxAllowedX, Math.max(minAllowedX, idealX));
}

function roundCoord(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Computes a deterministic, overlap-free orthogonal tree layout from a FamilyGraph.
 */
export function computeTreeLayout(
  graph: FamilyGraph,
  options: TreeLayoutOptions,
): TreeLayoutResult {
  const { branch, collapsedUnitIds, theme } = options;
  const metrics = getLayoutMetrics(theme);

  const rawRootIds = graph.getBranchRootUnitIds(branch);
  const visited = new Set<string>();
  const rootWorkNodes: LayoutWorkNode[] = [];

  for (const rootId of rawRootIds) {
    const workNode = buildWorkTree(
      graph,
      rootId,
      0,
      collapsedUnitIds,
      metrics,
      visited,
    );
    if (workNode) {
      rootWorkNodes.push(workNode);
    }
  }

  if (rootWorkNodes.length === 0) {
    return {
      units: [],
      cardsByMemberId: new Map(),
      unitsById: new Map(),
      spouseSegments: [],
      connectors: [],
      rootGroupHeaders: [],
      width: 640,
      height: 400,
      visibleUnitCount: 0,
      visibleMemberCount: 0,
    };
  }

  const maxHeightByDepth = new Map<number, number>();
  for (const root of rootWorkNodes) {
    collectMaxDepthHeights(root, maxHeightByDepth);
  }

  const maxDepth = Math.max(...maxHeightByDepth.keys());
  const topPadding =
    rootWorkNodes.length > 1
      ? metrics.canvasPaddingTopMulti
      : metrics.canvasPaddingTopSingle;

  const depthY = new Map<number, number>();
  let runningY = topPadding;
  for (let d = 0; d <= maxDepth; d += 1) {
    depthY.set(d, runningY);
    runningY += (maxHeightByDepth.get(d) ?? 120) + metrics.verticalGap;
  }

  let cursorX = metrics.canvasPaddingX;
  const rootGroupHeaders: RootGroupHeader[] = [];

  for (const root of rootWorkNodes) {
    assignCoordinates(root, cursorX, depthY, metrics);

    if (rootWorkNodes.length > 1) {
      const primary = root.members[0];
      const isMainVirtual = primary?.isVirtualRoot;
      const label = isMainVirtual
        ? '潘家主幹宗族'
        : `${root.unit.branch}`;
      const sublabel = isMainVirtual ? '五位第一代手足主樹' : '獨立根樹支系';
      rootGroupHeaders.push({
        unitId: root.unit.unitId,
        label,
        sublabel,
        x: roundCoord(root.x + root.unitWidth / 2),
        y: 22,
        width: roundCoord(Math.max(root.unitWidth, 240)),
      });
    }

    cursorX += root.subtreeWidth + metrics.rootGap;
  }

  const totalWidth = Math.max(
    640,
    roundCoord(cursorX - metrics.rootGap + metrics.canvasPaddingX),
  );
  const lastRowBottom =
    (depthY.get(maxDepth) ?? topPadding) + (maxHeightByDepth.get(maxDepth) ?? 120);
  const totalHeight = Math.max(
    420,
    roundCoord(lastRowBottom + metrics.canvasPaddingBottom),
  );

  const positionedUnits: PositionedUnit[] = [];
  const cardsByMemberId = new Map<string, PositionedMemberCard>();
  const unitsById = new Map<string, PositionedUnit>();
  const spouseSegments: SpouseConnectorSegment[] = [];
  const connectors: OrthogonalConnector[] = [];
  let visibleMemberCount = 0;

  const emitNode = (node: LayoutWorkNode) => {
    const unitX = roundCoord(node.x);
    const unitY = roundCoord(node.y);
    const cards: PositionedMemberCard[] = [];

    let cardCursorX = unitX;
    for (let i = 0; i < node.members.length; i += 1) {
      const member = node.members[i];
      const cardW = node.cardWidths[i];
      const card: PositionedMemberCard = {
        member,
        unitId: node.unit.unitId,
        isPrimary: i === 0,
        x: roundCoord(cardCursorX),
        y: unitY,
        width: cardW,
        height: node.unitHeight,
      };
      cards.push(card);
      cardsByMemberId.set(member.id, card);
      visibleMemberCount += 1;

      if (i > 0) {
        const prevCard = cards[i - 1];
        const midY = roundCoord(unitY + node.unitHeight / 2);
        spouseSegments.push({
          id: `spouse-${node.unit.unitId}-${prevCard.member.id}-${member.id}`,
          unitId: node.unit.unitId,
          x1: roundCoord(prevCard.x + prevCard.width),
          y1: midY,
          x2: card.x,
          y2: midY,
          memberIds: [prevCard.member.id, member.id],
        });
      }

      cardCursorX += cardW + metrics.spouseGap;
    }

    const stemX = roundCoord(unitX + node.stemOffsetX);
    const stemStartY = roundCoord(
      node.members.length === 2
        ? unitY + node.unitHeight / 2
        : unitY + node.unitHeight,
    );
    const primaryCenterX = roundCoord(unitX + node.primaryCenterOffsetX);

    const positioned: PositionedUnit = {
      unit: node.unit,
      depth: node.depth,
      x: unitX,
      y: unitY,
      width: roundCoord(node.unitWidth),
      height: node.unitHeight,
      stemX,
      stemStartY,
      primaryCenterX,
      cards,
      hasChildren: node.hasChildren,
      isCollapsed: node.isCollapsed,
      descendantPersonCount: node.descendantPersonCount,
      descendantUnitCount: node.descendantUnitCount,
    };

    positionedUnits.push(positioned);
    unitsById.set(node.unit.unitId, positioned);

    if (node.visibleChildren.length > 0) {
      const nextRowTopY =
        depthY.get(node.depth + 1) ?? unitY + node.unitHeight + metrics.verticalGap;
      const busY = roundCoord(nextRowTopY - metrics.busDropHeight);

      if (node.visibleChildren.length === 1) {
        const onlyChild = node.visibleChildren[0];
        const childAnchorX = roundCoord(
          onlyChild.x + onlyChild.primaryCenterOffsetX,
        );
        const childTopY = roundCoord(onlyChild.y);
        const path =
          Math.abs(stemX - childAnchorX) < 0.6
            ? `M ${stemX} ${stemStartY} L ${stemX} ${childTopY}`
            : `M ${stemX} ${stemStartY} L ${stemX} ${busY} L ${childAnchorX} ${busY} L ${childAnchorX} ${childTopY}`;

        connectors.push({
          id: `conn-single-${node.unit.unitId}-${onlyChild.unit.unitId}`,
          parentUnitId: node.unit.unitId,
          childUnitId: onlyChild.unit.unitId,
          kind: 'single-child',
          path,
          involvedUnitIds: [node.unit.unitId, onlyChild.unit.unitId],
        });
      } else {
        const childAnchors = node.visibleChildren.map((child) => ({
          unitId: child.unit.unitId,
          x: roundCoord(child.x + child.primaryCenterOffsetX),
          y: roundCoord(child.y),
        }));

        const allX = [stemX, ...childAnchors.map((c) => c.x)];
        const minBusX = Math.min(...allX);
        const maxBusX = Math.max(...allX);

        connectors.push({
          id: `conn-stem-${node.unit.unitId}`,
          parentUnitId: node.unit.unitId,
          kind: 'stem',
          path: `M ${stemX} ${stemStartY} L ${stemX} ${busY}`,
          involvedUnitIds: [
            node.unit.unitId,
            ...childAnchors.map((c) => c.unitId),
          ],
        });

        connectors.push({
          id: `conn-bus-${node.unit.unitId}`,
          parentUnitId: node.unit.unitId,
          kind: 'bus',
          path: `M ${minBusX} ${busY} L ${maxBusX} ${busY}`,
          involvedUnitIds: [
            node.unit.unitId,
            ...childAnchors.map((c) => c.unitId),
          ],
        });

        for (const anchor of childAnchors) {
          connectors.push({
            id: `conn-drop-${node.unit.unitId}-${anchor.unitId}`,
            parentUnitId: node.unit.unitId,
            childUnitId: anchor.unitId,
            kind: 'drop',
            path: `M ${anchor.x} ${busY} L ${anchor.x} ${anchor.y}`,
            involvedUnitIds: [node.unit.unitId, anchor.unitId],
          });
        }
      }
    }

    for (const child of node.visibleChildren) {
      emitNode(child);
    }
  };

  for (const root of rootWorkNodes) {
    emitNode(root);
  }

  return {
    units: positionedUnits,
    cardsByMemberId,
    unitsById,
    spouseSegments,
    connectors,
    rootGroupHeaders,
    width: totalWidth,
    height: totalHeight,
    visibleUnitCount: positionedUnits.length,
    visibleMemberCount,
  };
}

/**
 * Returns all ancestor unit IDs of a given unit (cycle-safe), so focusing a member
 * can automatically expand any collapsed ancestor branches.
 */
export function getAncestorUnitIds(
  graph: FamilyGraph,
  unitId: string,
): string[] {
  const ancestors: string[] = [];
  const visited = new Set<string>([unitId]);
  let current = graph.unitsById.get(unitId)?.parentUnitId ?? null;

  while (current && !visited.has(current)) {
    visited.add(current);
    ancestors.push(current);
    current = graph.unitsById.get(current)?.parentUnitId ?? null;
  }

  return ancestors;
}

/**
 * Collects unit IDs that should be collapsed when showing up to `maxVisibleGeneration`
 * (e.g. "收合至第2代" collapses all gen-2 units that have children).
 */
export function getCollapseToGenerationUnitIds(
  graph: FamilyGraph,
  branch: BranchName | 'ALL',
  maxVisibleGeneration: number,
): Set<string> {
  const collapsed = new Set<string>();
  const rootIds = graph.getBranchRootUnitIds(branch);
  const visited = new Set<string>();
  const queue = [...rootIds];

  while (queue.length > 0) {
    const unitId = queue.shift();
    if (!unitId || visited.has(unitId)) {
      continue;
    }
    visited.add(unitId);

    const unit = graph.unitsById.get(unitId);
    if (!unit) {
      continue;
    }

    if (unit.generation >= maxVisibleGeneration && unit.childUnitIds.length > 0) {
      collapsed.add(unit.unitId);
      continue;
    }

    for (const childId of unit.childUnitIds) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }
  }

  return collapsed;
}
