import type {
  BranchName,
  FamilyGraph,
  FamilyMember,
} from '../../types/family';
import type { PositionedUnit, TreeLayoutResult } from '../Tree/treeLayout';
import {
  computeBoundingBoxFromUnits,
  computeCameraForBox,
  type BoundingBox,
  type CameraState,
  type ViewportSize,
} from './tourCamera';

export type TourChapter = 'overview' | 'branches' | 'cultural' | 'stats';

export type TourStopType =
  | 'welcome'
  | 'founders'
  | 'branch'
  | 'cultural'
  | 'memorial'
  | 'stats';

export interface TourStop {
  id: string;
  index: number;
  type: TourStopType;
  chapter: TourChapter;
  badgeLabel: string;
  title: string;
  subtitle: string;
  story: string;
  camera: CameraState;
  highlightUnitIds: Set<string>;
  highlightMemberIds: Set<string>;
  featuredMembers: FamilyMember[];
  primaryFocusMember: FamilyMember | null;
}

const RARE_HANZI_PATTERN = /[㨗荲姷蓒姸琹]/;

function getFullTreeBox(layout: TreeLayoutResult): BoundingBox {
  const fromUnits = computeBoundingBoxFromUnits(layout.units);
  if (fromUnits) return fromUnits;
  return {
    minX: 0,
    minY: 0,
    maxX: Math.max(800, layout.width),
    maxY: Math.max(600, layout.height),
  };
}

function collectUnitsByIds(
  layout: TreeLayoutResult,
  unitIds: string[],
): PositionedUnit[] {
  const found: PositionedUnit[] = [];
  for (const id of unitIds) {
    const u = layout.unitsById.get(id);
    if (u) found.push(u);
  }
  return found;
}

function collectUnitsByMemberIds(
  layout: TreeLayoutResult,
  memberIds: string[],
): PositionedUnit[] {
  const seen = new Set<string>();
  const found: PositionedUnit[] = [];
  for (const mid of memberIds) {
    const card = layout.cardsByMemberId.get(mid);
    if (card && !seen.has(card.unitId)) {
      const u = layout.unitsById.get(card.unitId);
      if (u) {
        seen.add(u.unit.unitId);
        found.push(u);
      }
    }
  }
  return found;
}

function collectUnitsByBranchAndGen(
  layout: TreeLayoutResult,
  branches: BranchName[],
  generations?: number[],
): PositionedUnit[] {
  const branchSet = new Set<string>(branches);
  const genSet = generations ? new Set(generations) : null;
  return layout.units.filter((u) => {
    if (!branchSet.has(u.unit.branch)) return false;
    if (genSet && !genSet.has(u.unit.generation)) return false;
    return true;
  });
}

function getMembersByIds(
  graph: FamilyGraph,
  ids: string[],
): FamilyMember[] {
  const result: FamilyMember[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    const m = graph.byId.get(id);
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      result.push(m);
    }
  }
  return result;
}

function getCulturalMembers(graph: FamilyGraph): FamilyMember[] {
  const list: FamilyMember[] = [];
  const seen = new Set<string>();

  // 1. All bilingual altName members
  for (const m of graph.realMembers) {
    if (m.altName.trim().length > 0 && !seen.has(m.id)) {
      seen.add(m.id);
      list.push(m);
    }
  }

  // 2. Long names (>= 6 chars) or rare Hanzi
  for (const m of graph.realMembers) {
    if (seen.has(m.id)) continue;
    if (
      Array.from(m.name.trim()).length >= 6 ||
      RARE_HANZI_PATTERN.test(m.name)
    ) {
      seen.add(m.id);
      list.push(m);
    }
  }

  return list;
}

function getDeceasedMembers(graph: FamilyGraph): FamilyMember[] {
  return [...graph.realMembers]
    .filter((m) => m.isDeceased)
    .sort((a, b) => a.generation - b.generation || a.id.localeCompare(b.id, 'en'));
}

function buildHighlightsFromUnits(units: PositionedUnit[]): {
  unitIds: Set<string>;
  memberIds: Set<string>;
} {
  const unitIds = new Set<string>();
  const memberIds = new Set<string>();
  for (const u of units) {
    unitIds.add(u.unit.unitId);
    for (const c of u.cards) {
      if (!c.member.isVirtualRoot) {
        memberIds.add(c.member.id);
      }
    }
  }
  return { unitIds, memberIds };
}

/**
 * Builds the 11 curated Prezi-style Guided Canvas Tour stops from the real FamilyGraph & TreeLayout.
 * Gracefully falls back to dynamic branch/generation bounding boxes if custom/test data lacks specific IDs.
 */
export function buildTourStops(
  graph: FamilyGraph,
  layout: TreeLayoutResult,
  viewport: ViewportSize,
): TourStop[] {
  const fullBox = getFullTreeBox(layout);
  const fullCamera = computeCameraForBox(fullBox, viewport, {
    maxScale: 0.9,
  });

  const branchCount = graph.stats.branches.length;
  const maxGen = graph.stats.maxGeneration;
  const totalReal = graph.stats.totalRealMembers;

  // --- Stop 0: Welcome (Full-tree eagle-eye) ---
  const welcomeFeatured = getMembersByIds(graph, ['P001', 'P073', 'P134']).concat(
    graph.realMembers.filter((m) => m.generation === 1).slice(0, 6),
  );
  const dedupWelcome = Array.from(
    new Map(welcomeFeatured.map((m) => [m.id, m])).values(),
  ).slice(0, 6);

  const stop0: TourStop = {
    id: 'tour-welcome',
    index: 0,
    type: 'welcome',
    chapter: 'overview',
    badgeLabel: '全景開場',
    title: '潘家家族祖譜・跨世代記憶巡禮',
    subtitle: `${totalReal} 位家族成員・${maxGen} 個世代・${branchCount} 大支系・雙根樹脈絡`,
    story:
      '從系統先祖「潘家主幹」與「黃榮造／陳美女獨立支系」雙根啟程，鏡頭將沿著真實族譜畫布飛越六大支系，細讀族語原名、追思長輩與四代傳承的連結。',
    camera: fullCamera,
    highlightUnitIds: new Set(
      collectUnitsByIds(layout, ['unit-P000', 'unit-P134']).map((u) => u.unit.unitId),
    ),
    highlightMemberIds: new Set(['P000', 'P134', 'P135']),
    featuredMembers: dedupWelcome,
    primaryFocusMember: dedupWelcome[0] ?? graph.realMembers[0] ?? null,
  };

  // --- Stop 1: Founders (P000 + Gen 1 five siblings) ---
  const founderUnitsRaw = collectUnitsByIds(layout, [
    'unit-P000',
    'unit-P001',
    'unit-P073',
    'unit-P118',
    'unit-P123',
    'unit-P129',
  ]);
  const founderUnits =
    founderUnitsRaw.length > 0
      ? founderUnitsRaw
      : layout.units.filter((u) => u.unit.generation <= 1);
  const founderBox = computeBoundingBoxFromUnits(founderUnits) ?? fullBox;
  const founderHighlights = buildHighlightsFromUnits(founderUnits);
  const founderMembers = getMembersByIds(graph, [
    'P001',
    'P073',
    'P118',
    'P123',
    'P129',
  ]);
  const stop1Featured =
    founderMembers.length > 0
      ? founderMembers
      : graph.realMembers.filter((m) => m.generation === 1).slice(0, 5);

  const stop1: TourStop = {
    id: 'tour-founders',
    index: 1,
    type: 'founders',
    chapter: 'overview',
    badgeLabel: '第一站・主幹源頭',
    title: '潘家先祖與第一代五位手足',
    subtitle: '潘進財、潘春花、潘春菊、潘春桃、潘春蓮',
    story:
      '由系統先祖（P000）向下開展五支手足脈絡，奠定潘家開枝散葉的根基；每一條正交連線，都串起跨世代的家族守望。',
    camera: computeCameraForBox(founderBox, viewport, { maxScale: 0.72 }),
    highlightUnitIds: founderHighlights.unitIds,
    highlightMemberIds: founderHighlights.memberIds,
    featuredMembers: stop1Featured,
    primaryFocusMember: stop1Featured[0] ?? null,
  };

  // --- Stop 2: 潘進財支系 (72人) Gen 1-2 ---
  const jincaiGen12Raw = collectUnitsByBranchAndGen(layout, ['潘進財支系'], [1, 2]);
  const jincaiGen12 =
    jincaiGen12Raw.length > 0
      ? jincaiGen12Raw
      : collectUnitsByIds(layout, ['unit-P001']);
  const jincaiGen12Box = computeBoundingBoxFromUnits(jincaiGen12) ?? fullBox;
  const jincaiGen12HL = buildHighlightsFromUnits(jincaiGen12);
  const jincaiBranchStat = graph.stats.branches.find(
    (b) => b.branch === '潘進財支系',
  );
  const jincaiCount = jincaiBranchStat?.total ?? 72;
  const jincaiGen12Featured = graph.realMembers
    .filter((m) => m.branch === '潘進財支系' && m.generation <= 2)
    .slice(0, 6);

  const stop2: TourStop = {
    id: 'tour-branch-jincai-12',
    index: 2,
    type: 'branch',
    chapter: 'branches',
    badgeLabel: '支系飛行・第一至二代',
    title: `潘進財支系（全支共 ${jincaiCount} 人）`,
    subtitle: '潘家最繁盛的主支脈絡・第 1 至 2 代家庭單元',
    story:
      '飛入潘進財長輩一脈（unit-P001）與第二代各家庭單元，見證從核心長輩延伸至開枝散葉的龐大家庭網絡。',
    camera: computeCameraForBox(jincaiGen12Box, viewport, { maxScale: 0.78 }),
    highlightUnitIds: jincaiGen12HL.unitIds,
    highlightMemberIds: jincaiGen12HL.memberIds,
    featuredMembers: jincaiGen12Featured,
    primaryFocusMember:
      graph.byId.get('P001') ?? jincaiGen12Featured[0] ?? null,
  };

  // --- Stop 3: 潘進財支系 Gen 3-4 (潘㨗明、張朵姷、張琹宥等) ---
  const jincaiGen34Raw = collectUnitsByBranchAndGen(layout, ['潘進財支系'], [3, 4]);
  const jincaiGen34Priority = collectUnitsByMemberIds(layout, [
    'P021',
    'P036',
    'P037',
    'P038',
    'P051',
    'P052',
    'P065',
  ]);
  const jincaiGen34Units =
    jincaiGen34Priority.length > 0
      ? jincaiGen34Priority
      : jincaiGen34Raw.slice(0, 12);
  const jincaiGen34Box = computeBoundingBoxFromUnits(jincaiGen34Units) ?? jincaiGen12Box;
  const jincaiGen34HL = buildHighlightsFromUnits(
    jincaiGen34Raw.length > 0 ? jincaiGen34Raw : jincaiGen34Units,
  );
  const rareNameMatches = graph.realMembers.filter(
    (m) => m.branch === '潘進財支系' && RARE_HANZI_PATTERN.test(m.name),
  );
  const jincaiGen34Featured = Array.from(
    new Map(
      [
        ...rareNameMatches,
        ...graph.realMembers.filter(
          (m) => m.branch === '潘進財支系' && m.generation >= 3,
        ),
      ].map((m) => [m.id, m]),
    ).values(),
  ).slice(0, 6);

  const stop3: TourStop = {
    id: 'tour-branch-jincai-34',
    index: 3,
    type: 'branch',
    chapter: 'branches',
    badgeLabel: '支系飛行・第三至四代',
    title: '潘進財支系・新生代與典藏異體字姓名',
    subtitle: '第 3 至 4 代延續脈絡・潘㨗明、張朵姷、張琹宥',
    story:
      '鏡頭滑行至潘進財支系第三、四代，完整保留繁體異體字（㨗、姷、琹）與雙行無裁切排版，讓每位晚輩的名字都被好好記住。',
    camera: computeCameraForBox(jincaiGen34Box, viewport, { maxScale: 0.88 }),
    highlightUnitIds: jincaiGen34HL.unitIds,
    highlightMemberIds: jincaiGen34HL.memberIds,
    featuredMembers: jincaiGen34Featured,
    primaryFocusMember:
      rareNameMatches[0] ?? jincaiGen34Featured[0] ?? null,
  };

  // --- Stop 4: 潘春花支系 (45人) ---
  const chunhuaUnitsRaw = collectUnitsByBranchAndGen(layout, ['潘春花支系'], [1, 2]);
  const chunhuaUnits =
    chunhuaUnitsRaw.length > 0
      ? chunhuaUnitsRaw
      : collectUnitsByIds(layout, ['unit-P073']);
  const chunhuaBox = computeBoundingBoxFromUnits(chunhuaUnits) ?? fullBox;
  const chunhuaHL = buildHighlightsFromUnits(
    collectUnitsByBranchAndGen(layout, ['潘春花支系']),
  );
  const chunhuaCount =
    graph.stats.branches.find((b) => b.branch === '潘春花支系')?.total ?? 45;
  const chunhuaFeatured = graph.realMembers
    .filter((m) => m.branch === '潘春花支系')
    .slice(0, 6);

  const stop4: TourStop = {
    id: 'tour-branch-chunhua',
    index: 4,
    type: 'branch',
    chapter: 'branches',
    badgeLabel: '支系飛行・第二大支脈',
    title: `潘春花支系（全支共 ${chunhuaCount} 人）`,
    subtitle: '潘春花 × 李進國・橫越主幹線的家族守望',
    story:
      '鏡頭飛越主幹匯流線來到潘春花長輩（unit-P073）與李進國家庭單元，串連四個世代 45 位親屬與排灣族語文化印記。',
    camera: computeCameraForBox(chunhuaBox, viewport, { maxScale: 0.82 }),
    highlightUnitIds: chunhuaHL.unitIds,
    highlightMemberIds: chunhuaHL.memberIds,
    featuredMembers: chunhuaFeatured,
    primaryFocusMember:
      graph.byId.get('P073') ?? chunhuaFeatured[0] ?? null,
  };

  // --- Stop 5: Cultural (unit-P098 & 9 bilingual altName + long names) ---
  const culturalAll = getCulturalMembers(graph);
  const culturalAnchorIds = ['P098', 'P099', 'P100', 'P101', 'P102', 'P105'];
  const culturalUnitsRaw = collectUnitsByMemberIds(layout, culturalAnchorIds);
  const culturalUnits =
    culturalUnitsRaw.length > 0
      ? culturalUnitsRaw
      : collectUnitsByMemberIds(
          layout,
          culturalAll.slice(0, 6).map((m) => m.id),
        );
  const culturalBox = computeBoundingBoxFromUnits(culturalUnits) ?? chunhuaBox;
  const culturalHL = buildHighlightsFromUnits(culturalUnits);
  for (const m of culturalAll) {
    culturalHL.memberIds.add(m.id);
  }

  const stop5: TourStop = {
    id: 'tour-cultural',
    index: 5,
    type: 'cultural',
    chapter: 'cultural',
    badgeLabel: '文化印記・族語原名',
    title: '族語原名與文化印記',
    subtitle: `全族 ${graph.stats.altNameCount} 位雙語羅馬拼音成員與典藏長姓名`,
    story:
      '聚焦李秀金（Selep）× 王明賢（Paqerilas vencilj）與後代涂憲政（Lavakau pakedavai）、佬祖.魯魯安.達拉拔丹等人，並列呈現中文姓名與族語羅馬拼音，延續部落與家族的文化根源。',
    camera: computeCameraForBox(culturalBox, viewport, { maxScale: 0.96 }),
    highlightUnitIds: culturalHL.unitIds,
    highlightMemberIds: culturalHL.memberIds,
    featuredMembers: culturalAll,
    primaryFocusMember:
      graph.byId.get('P098') ?? culturalAll[0] ?? null,
  };

  // --- Stop 6: 潘春菊 & 潘春桃支系 ---
  const jvTaoUnits = collectUnitsByBranchAndGen(layout, [
    '潘春菊支系',
    '潘春桃支系',
  ]);
  const jvTaoBox = computeBoundingBoxFromUnits(jvTaoUnits) ?? fullBox;
  const jvTaoHL = buildHighlightsFromUnits(jvTaoUnits);
  const jvTaoFeatured = graph.realMembers
    .filter(
      (m) => m.branch === '潘春菊支系' || m.branch === '潘春桃支系',
    )
    .slice(0, 8);

  const stop6: TourStop = {
    id: 'tour-branch-jv-tao',
    index: 6,
    type: 'branch',
    chapter: 'branches',
    badgeLabel: '支系飛行・雙支並列',
    title: '潘春菊支系與潘春桃支系',
    subtitle: '單親家庭單元（P120、P126）與新生代 潘姸心',
    story:
      '飛往潘春菊（unit-P118）與潘春桃（unit-P123）兩支姐妹支系，清楚呈現單親家庭單元與跨代照應的親情脈絡。',
    camera: computeCameraForBox(jvTaoBox, viewport, { maxScale: 0.92 }),
    highlightUnitIds: jvTaoHL.unitIds,
    highlightMemberIds: jvTaoHL.memberIds,
    featuredMembers: jvTaoFeatured,
    primaryFocusMember:
      graph.byId.get('P118') ??
      graph.byId.get('P123') ??
      jvTaoFeatured[0] ??
      null,
  };

  // --- Stop 7: 潘春蓮支系 (5人) ---
  const chunlianUnits = collectUnitsByBranchAndGen(layout, ['潘春蓮支系']);
  const chunlianBox = computeBoundingBoxFromUnits(chunlianUnits) ?? fullBox;
  const chunlianHL = buildHighlightsFromUnits(chunlianUnits);
  const chunlianFeatured = graph.realMembers.filter(
    (m) => m.branch === '潘春蓮支系',
  );

  const stop7: TourStop = {
    id: 'tour-branch-chunlian',
    index: 7,
    type: 'branch',
    chapter: 'branches',
    badgeLabel: '支系飛行・小巧溫馨脈絡',
    title: `潘春蓮支系（共 ${chunlianFeatured.length || 5} 人）`,
    subtitle: '潘春蓮 × 梁克成・精實凝聚的家庭單元',
    story:
      '聚焦潘春蓮長輩（unit-P129）與配偶梁克成及子女，無論支系人數多寡，每一份親情都在族譜畫布上佔有一席之地。',
    camera: computeCameraForBox(chunlianBox, viewport, { maxScale: 0.98 }),
    highlightUnitIds: chunlianHL.unitIds,
    highlightMemberIds: chunlianHL.memberIds,
    featuredMembers: chunlianFeatured,
    primaryFocusMember:
      graph.byId.get('P129') ?? chunlianFeatured[0] ?? null,
  };

  // --- Stop 8: 黃榮造陳美女支系 (獨立根樹 15人) ---
  const huangUnits = collectUnitsByBranchAndGen(layout, ['黃榮造陳美女支系']);
  const huangBox = computeBoundingBoxFromUnits(huangUnits) ?? fullBox;
  const huangHL = buildHighlightsFromUnits(huangUnits);
  const huangCount =
    graph.stats.branches.find((b) => b.branch === '黃榮造陳美女支系')?.total ?? 15;
  const huangFeatured = graph.realMembers
    .filter((m) => m.branch === '黃榮造陳美女支系')
    .slice(0, 8);

  const stop8: TourStop = {
    id: 'tour-branch-huang',
    index: 8,
    type: 'branch',
    chapter: 'branches',
    badgeLabel: '跨樹飛躍・獨立支系根節點',
    title: `黃榮造陳美女支系（獨立根樹 ${huangCount} 人）`,
    subtitle: '黃榮造 × 陳美女（unit-P134）・朴給荲安·伐夫勒安、靼努峇克·伐夫勒安',
    story:
      '鏡頭大幅拉高並飛越畫布右側，降落於獨立根節點「黃榮造 × 陳美女」，以雙根樹架構完整收錄姻親獨立支系與獨特名字。',
    camera: computeCameraForBox(huangBox, viewport, { maxScale: 0.85 }),
    highlightUnitIds: huangHL.unitIds,
    highlightMemberIds: huangHL.memberIds,
    featuredMembers: huangFeatured,
    primaryFocusMember:
      graph.byId.get('P134') ?? huangFeatured[0] ?? null,
  };

  // --- Stop 9: Memorial (永遠懷念・13位已歿長輩) ---
  const deceasedAll = getDeceasedMembers(graph);
  const deceasedUnits = collectUnitsByMemberIds(
    layout,
    deceasedAll.map((m) => m.id),
  );
  const deceasedHL = buildHighlightsFromUnits(deceasedUnits);
  // Override memberIds to highlight specifically the deceased members
  deceasedHL.memberIds = new Set(deceasedAll.map((m) => m.id));

  const stop9: TourStop = {
    id: 'tour-memorial',
    index: 9,
    type: 'memorial',
    chapter: 'cultural',
    badgeLabel: '追思紀念・慎終追遠',
    title: `永遠懷念・${deceasedAll.length} 位已歿長輩`,
    subtitle: '以低調追思光環致敬開拓與守護家族的先行者',
    story:
      '從全景俯瞰畫布上所有佩帶追思光環的長輩節點，感謝他們一生的辛勞與愛護，讓後代子孫得以在聚會中齊聚一堂。',
    camera: fullCamera,
    highlightUnitIds: deceasedHL.unitIds,
    highlightMemberIds: deceasedHL.memberIds,
    featuredMembers: deceasedAll,
    primaryFocusMember: deceasedAll[0] ?? null,
  };

  // --- Stop 10: Stats (全族統計與世代傳承) ---
  const stop10: TourStop = {
    id: 'tour-stats',
    index: 10,
    type: 'stats',
    chapter: 'stats',
    badgeLabel: '全景統計・四代同堂',
    title: '全族統計與世代傳承總覽',
    subtitle: `${totalReal} 位實名成員・六大支系分布・四代同堂規模`,
    story:
      '鏡頭再次拉遠至全族畫布全景，一覽六大支系與四個世代的人數分布，期許潘家與黃家後代持續書寫下一段家族故事。',
    camera: fullCamera,
    highlightUnitIds: new Set<string>(),
    highlightMemberIds: new Set<string>(),
    featuredMembers: [],
    primaryFocusMember: graph.realMembers[0] ?? null,
  };

  return [
    stop0,
    stop1,
    stop2,
    stop3,
    stop4,
    stop5,
    stop6,
    stop7,
    stop8,
    stop9,
    stop10,
  ];
}
