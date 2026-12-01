import {
  DISPLAY_BRANCH_ORDER,
  type BranchName,
  type BranchStat,
  type FamilyGraph,
  type FamilyMember,
  type FamilyStats,
  type FamilyUnitNode,
  type MemberSearchFilter,
} from '../types/family';
import { validateFamilyMembers } from './validator';

function computeStats(
  members: FamilyMember[],
  realMembers: FamilyMember[],
): FamilyStats {
  let deceasedCount = 0;
  let altNameCount = 0;
  let maxGeneration = 0;
  const byGeneration: Record<number, number> = {};
  const branchMap = new Map<
    BranchName,
    { total: number; byGeneration: Record<number, number>; deceasedCount: number }
  >();

  for (const member of realMembers) {
    if (member.isDeceased) {
      deceasedCount++;
    }
    if (member.altName.trim().length > 0) {
      altNameCount++;
    }
    if (member.generation > maxGeneration) {
      maxGeneration = member.generation;
    }

    byGeneration[member.generation] =
      (byGeneration[member.generation] ?? 0) + 1;

    const branchKey = member.branch || '未分類支系';
    let entry = branchMap.get(branchKey);
    if (!entry) {
      entry = { total: 0, byGeneration: {}, deceasedCount: 0 };
      branchMap.set(branchKey, entry);
    }
    entry.total++;
    entry.byGeneration[member.generation] =
      (entry.byGeneration[member.generation] ?? 0) + 1;
    if (member.isDeceased) {
      entry.deceasedCount++;
    }
  }

  const orderedBranches: BranchStat[] = [];
  const added = new Set<string>();

  for (const branch of DISPLAY_BRANCH_ORDER) {
    const entry = branchMap.get(branch);
    if (entry) {
      orderedBranches.push({
        branch,
        total: entry.total,
        byGeneration: entry.byGeneration,
        deceasedCount: entry.deceasedCount,
      });
      added.add(branch);
    }
  }

  // 若未來新增未列於 DISPLAY_BRANCH_ORDER 的支系，依人數降冪附加在後
  const extraBranches = [...branchMap.entries()]
    .filter(([branch]) => !added.has(branch))
    .sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));

  for (const [branch, entry] of extraBranches) {
    orderedBranches.push({
      branch,
      total: entry.total,
      byGeneration: entry.byGeneration,
      deceasedCount: entry.deceasedCount,
    });
  }

  return {
    totalRealMembers: realMembers.length,
    totalRows: members.length,
    deceasedCount,
    altNameCount,
    maxGeneration,
    byGeneration,
    branches: orderedBranches,
  };
}

/**
 * 檢查若將 `unitId` 掛到 `candidateParentUnitId` 之下，是否會形成循環。
 * 內建 visited 防護，確保即使面對惡意資料也能 O(depth) 安全終止。
 */
function wouldCreateUnitCycle(
  unitId: string,
  candidateParentUnitId: string,
  unitsById: Map<string, FamilyUnitNode>,
): boolean {
  if (unitId === candidateParentUnitId) {
    return true;
  }
  const visited = new Set<string>([unitId]);
  let cursor: string | null = candidateParentUnitId;
  while (cursor !== null) {
    if (visited.has(cursor)) {
      return true;
    }
    visited.add(cursor);
    const node = unitsById.get(cursor);
    cursor = node ? node.parentUnitId : null;
  }
  return false;
}

/**
 * 建立完整的家族關聯圖、家庭節點單元（夫妻並排＋單親＋雙根樹）與統計查詢引擎。
 * 對惡意資料（重複 ID、失效參照、單向配偶、祖先循環）具備完整防呆，永不無窮迴圈。
 */
export function buildFamilyGraph(members: FamilyMember[]): FamilyGraph {
  const realMembers = members.filter((m) => !m.isVirtualRoot);
  const validation = validateFamilyMembers(members);
  const stats = computeStats(members, realMembers);

  // O(1) 成員查詢表與 CSV 順序索引（重複 ID 時保留首次出現，確保圖結構穩定）
  const byId = new Map<string, FamilyMember>();
  const csvOrderById = new Map<string, number>();
  const uniqueMembers: FamilyMember[] = [];

  members.forEach((member, index) => {
    if (!member.id || byId.has(member.id)) {
      return;
    }
    byId.set(member.id, member);
    csvOrderById.set(member.id, index);
    uniqueMembers.push(member);
  });

  // 預先建立父母 -> 子女索引
  const childrenByParentId = new Map<string, FamilyMember[]>();
  for (const member of uniqueMembers) {
    for (const pid of member.parentIds) {
      if (pid === member.id || !byId.has(pid)) {
        continue;
      }
      let list = childrenByParentId.get(pid);
      if (!list) {
        list = [];
        childrenByParentId.set(pid, list);
      }
      list.push(member);
    }
  }

  const hasValidParent = (member: FamilyMember): boolean =>
    member.parentIds.some((pid) => pid !== member.id && byId.has(pid));

  // Pass 1: 建立 FamilyUnitNode（合併夫妻、避免重複計算、支援單親與雙根樹）
  const unitsById = new Map<string, FamilyUnitNode>();
  const memberToUnitId = new Map<string, string>();
  const assigned = new Set<string>();

  const createUnitForPrimary = (primary: FamilyMember): void => {
    if (assigned.has(primary.id)) {
      return;
    }
    const unitId = `unit-${primary.id}`;
    const pairedSpouseIds: string[] = [];

    assigned.add(primary.id);
    memberToUnitId.set(primary.id, unitId);

    for (const sid of primary.spouseIds) {
      if (sid === primary.id || assigned.has(sid)) {
        continue;
      }
      const spouse = byId.get(sid);
      if (!spouse) {
        continue;
      }
      // 僅在配偶沒有自己血親父母時併入同一家庭單元，避免未來跨支系聯姻造成雙父節點衝突
      if (!hasValidParent(spouse)) {
        pairedSpouseIds.push(sid);
        assigned.add(sid);
        memberToUnitId.set(sid, unitId);
      }
    }

    unitsById.set(unitId, {
      unitId,
      primaryId: primary.id,
      spouseIds: pairedSpouseIds,
      parentUnitId: null,
      childUnitIds: [],
      generation: primary.generation,
      branch: primary.branch,
      isRootUnit: false,
    });
  };

  // 第一輪：優先為有血親父母者（以及非「嫁娶入籍且配偶為血親」者）建置單元
  for (const member of uniqueMembers) {
    if (assigned.has(member.id)) {
      continue;
    }
    if (!hasValidParent(member)) {
      // 若此人為嫁娶配偶，且其配偶擁有血親父母並雙向互指，先延後由血親配偶作主建立單元
      const hasUnassignedBloodlinePartner = member.spouseIds.some((sid) => {
        if (sid === member.id || assigned.has(sid)) return false;
        const spouse = byId.get(sid);
        return (
          spouse !== undefined &&
          hasValidParent(spouse) &&
          spouse.spouseIds.includes(member.id)
        );
      });
      if (hasUnassignedBloodlinePartner) {
        continue;
      }
    }
    createUnitForPrimary(member);
  }

  // 第二輪：收尾剩餘尚未分配的成員（例如獨立支系根節點夫妻 P134/P135 或異常單向配偶）
  for (const member of uniqueMembers) {
    if (!assigned.has(member.id)) {
      createUnitForPrimary(member);
    }
  }

  // Pass 2: 連結 parentUnitId 與 childUnitIds（含嚴格循環防護）
  for (const unit of unitsById.values()) {
    const primary = byId.get(unit.primaryId);
    if (!primary) {
      continue;
    }

    let chosenParentUnitId: string | null = null;
    for (const pid of primary.parentIds) {
      if (pid === primary.id) {
        continue;
      }
      const candidate = memberToUnitId.get(pid);
      if (
        candidate &&
        !wouldCreateUnitCycle(unit.unitId, candidate, unitsById)
      ) {
        chosenParentUnitId = candidate;
        break;
      }
    }

    if (chosenParentUnitId !== null) {
      unit.parentUnitId = chosenParentUnitId;
      const parentUnit = unitsById.get(chosenParentUnitId);
      if (parentUnit && !parentUnit.childUnitIds.includes(unit.unitId)) {
        parentUnit.childUnitIds.push(unit.unitId);
      }
    }
  }

  // 依 CSV 原始順序整理 childUnitIds 與 rootUnitIds
  const getUnitOrder = (unitId: string): number => {
    const unit = unitsById.get(unitId);
    if (!unit) return Number.MAX_SAFE_INTEGER;
    return csvOrderById.get(unit.primaryId) ?? Number.MAX_SAFE_INTEGER;
  };

  const rootUnitIds: string[] = [];
  for (const unit of unitsById.values()) {
    unit.childUnitIds.sort((a, b) => getUnitOrder(a) - getUnitOrder(b));
    if (unit.parentUnitId === null) {
      unit.isRootUnit = true;
      rootUnitIds.push(unit.unitId);
    } else {
      unit.isRootUnit = false;
    }
  }
  rootUnitIds.sort((a, b) => getUnitOrder(a) - getUnitOrder(b));

  // 查詢方法實作
  const getParents = (memberId: string): FamilyMember[] => {
    const member = byId.get(memberId);
    if (!member) return [];
    const parents: FamilyMember[] = [];
    for (const pid of member.parentIds) {
      if (pid === memberId) continue;
      const parent = byId.get(pid);
      if (parent) {
        parents.push(parent);
      }
    }
    return parents;
  };

  const getSpouses = (memberId: string): FamilyMember[] => {
    const member = byId.get(memberId);
    if (!member) return [];
    const spouses: FamilyMember[] = [];
    for (const sid of member.spouseIds) {
      if (sid === memberId) continue;
      const spouse = byId.get(sid);
      if (spouse) {
        spouses.push(spouse);
      }
    }
    return spouses;
  };

  const getChildren = (memberId: string): FamilyMember[] => {
    const children = childrenByParentId.get(memberId);
    return children ? [...children] : [];
  };

  const getSiblings = (memberId: string): FamilyMember[] => {
    const member = byId.get(memberId);
    if (!member || member.parentIds.length === 0) {
      return [];
    }
    const siblingMap = new Map<string, FamilyMember>();
    for (const pid of member.parentIds) {
      if (pid === memberId) continue;
      const children = childrenByParentId.get(pid);
      if (!children) continue;
      for (const child of children) {
        if (child.id !== memberId && !siblingMap.has(child.id)) {
          siblingMap.set(child.id, child);
        }
      }
    }
    return [...siblingMap.values()].sort(
      (a, b) =>
        (csvOrderById.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (csvOrderById.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
  };

  const searchMembers = (filter: MemberSearchFilter): FamilyMember[] => {
    const source = filter.includeVirtualRoot ? members : realMembers;
    const rawQuery = (filter.query ?? '').trim().toLowerCase();
    const tokens = rawQuery ? rawQuery.split(/\s+/).filter(Boolean) : [];

    return source.filter((member) => {
      if (filter.branch && filter.branch !== 'ALL') {
        if (member.branch !== filter.branch) {
          return false;
        }
      }

      if (filter.generation !== undefined && filter.generation !== 'ALL') {
        if (member.generation !== filter.generation) {
          return false;
        }
      }

      if (rawQuery) {
        const haystack =
          `${member.name} ${member.altName} ${member.branch} ${member.id}`.toLowerCase();
        if (!haystack.includes(rawQuery)) {
          if (
            tokens.length <= 1 ||
            !tokens.every((token) => haystack.includes(token))
          ) {
            return false;
          }
        }
      }

      return true;
    });
  };

  const getBranchRootUnitIds = (branch: BranchName | 'ALL'): string[] => {
    if (branch === 'ALL') {
      return [...rootUnitIds];
    }

    const result: string[] = [];
    for (const unit of unitsById.values()) {
      if (unit.branch !== branch) {
        continue;
      }
      if (unit.parentUnitId === null) {
        result.push(unit.unitId);
      } else {
        const parentUnit = unitsById.get(unit.parentUnitId);
        if (!parentUnit || parentUnit.branch !== branch) {
          result.push(unit.unitId);
        }
      }
    }
    result.sort((a, b) => getUnitOrder(a) - getUnitOrder(b));
    return result;
  };

  return {
    members,
    realMembers,
    byId,
    unitsById,
    memberToUnitId,
    rootUnitIds,
    stats,
    validation,
    getParents,
    getSpouses,
    getChildren,
    getSiblings,
    searchMembers,
    getBranchRootUnitIds,
  };
}
