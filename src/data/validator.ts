import type {
  FamilyMember,
  ValidationIssue,
  ValidationReport,
} from '../types/family';

const INDEPENDENT_ROOT_NOTE_PATTERN = /獨立|根節點|先祖|始祖/;

function hasExplicitRootNote(member: FamilyMember): boolean {
  return INDEPENDENT_ROOT_NOTE_PATTERN.test(member.note);
}

/**
 * 家族資料健檢引擎。
 * 檢查項目：
 * - DUPLICATE_ID (error)
 * - EMPTY_NAME (error)
 * - SELF_REFERENCE (error)
 * - MISSING_PARENT_REF (error)
 * - MISSING_SPOUSE_REF (error)
 * - ASYMMETRIC_SPOUSE (warning)
 * - ANCESTOR_CYCLE (error, 3-color DFS 確保永不無窮迴圈)
 * - GENERATION_MISMATCH (warning)
 * - ORPHAN_NODE (warning, 妥善放行 P000、獨立支系根節點如 P134/P135 與嫁娶入籍配偶)
 */
export function validateFamilyMembers(
  members: FamilyMember[],
): ValidationReport {
  const issues: ValidationIssue[] = [];
  const byId = new Map<string, FamilyMember>();
  const idOccurrences = new Map<string, number>();

  // Pass 1: 收集索引並偵測重複 ID 與空白姓名
  for (const member of members) {
    const id = member.id;
    const count = (idOccurrences.get(id) ?? 0) + 1;
    idOccurrences.set(id, count);

    if (!id) {
      issues.push({
        code: 'DUPLICATE_ID',
        severity: 'error',
        memberId: '(空白ID)',
        memberName: member.name || '(未命名)',
        message: '發現缺少 id 的成員資料列，請補填唯一編號（例如 P149）。',
      });
    } else if (count === 1) {
      byId.set(id, member);
    } else {
      issues.push({
        code: 'DUPLICATE_ID',
        severity: 'error',
        memberId: id,
        memberName: member.name || '(未命名)',
        message: `成員編號「${id}」重複出現（第 ${count} 次），請確保每位成員擁有唯一 id。`,
        relatedIds: [id],
      });
    }

    if (member.name.trim() === '') {
      issues.push({
        code: 'EMPTY_NAME',
        severity: 'error',
        memberId: id || '(空白ID)',
        memberName: '(空白姓名)',
        message: `成員「${id || '(無編號)'}」的姓名欄為空，請補填中文姓名。`,
      });
    }
  }

  // 建立有效子女計數表（供獨立根節點與孤立節點判別）
  const childrenCountById = new Map<string, number>();
  for (const member of byId.values()) {
    for (const pid of member.parentIds) {
      if (pid !== member.id && byId.has(pid)) {
        childrenCountById.set(pid, (childrenCountById.get(pid) ?? 0) + 1);
      }
    }
  }

  // Pass 2: 逐成員檢查自我參照、失效參照、單向配偶、世代落差與孤立節點
  for (const member of byId.values()) {
    const { id, name } = member;

    // 2.1 父母參照檢查
    for (const pid of member.parentIds) {
      if (pid === id) {
        issues.push({
          code: 'SELF_REFERENCE',
          severity: 'error',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」在父母 id 欄位參照了自己。`,
          relatedIds: [id],
        });
        continue;
      }

      const parent = byId.get(pid);
      if (!parent) {
        issues.push({
          code: 'MISSING_PARENT_REF',
          severity: 'error',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」的父母 id「${pid}」不存在於資料表中。`,
          relatedIds: [pid],
        });
        continue;
      }

      if (member.generation !== parent.generation + 1) {
        issues.push({
          code: 'GENERATION_MISMATCH',
          severity: 'warning',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」世代為第 ${member.generation} 代，與父母「${parent.name}（${parent.id}，第 ${parent.generation} 代）」不相鄰。`,
          relatedIds: [parent.id],
        });
      }
    }

    // 2.2 配偶參照檢查
    for (const sid of member.spouseIds) {
      if (sid === id) {
        issues.push({
          code: 'SELF_REFERENCE',
          severity: 'error',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」在配偶 id 欄位參照了自己。`,
          relatedIds: [id],
        });
        continue;
      }

      const spouse = byId.get(sid);
      if (!spouse) {
        issues.push({
          code: 'MISSING_SPOUSE_REF',
          severity: 'error',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」的配偶 id「${sid}」不存在於資料表中。`,
          relatedIds: [sid],
        });
        continue;
      }

      if (!spouse.spouseIds.includes(id)) {
        issues.push({
          code: 'ASYMMETRIC_SPOUSE',
          severity: 'warning',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」已填寫配偶「${spouse.name}（${spouse.id}）」，但對方未回填「${id}」。`,
          relatedIds: [spouse.id],
        });
      }
    }

    // 2.3 孤立節點檢查（放行虛擬根節點、獨立支系根節點與嫁娶配偶）
    if (!member.isVirtualRoot && member.parentIds.length === 0) {
      const hasBloodlineSpouse = member.spouseIds.some((sid) => {
        if (sid === id) return false;
        const spouse = byId.get(sid);
        return (
          spouse !== undefined &&
          spouse.parentIds.some((pid) => pid !== spouse.id && byId.has(pid))
        );
      });

      const isValidIndependentRoot =
        member.generation <= 1 &&
        ((childrenCountById.get(id) ?? 0) > 0 ||
          hasExplicitRootNote(member) ||
          member.spouseIds.some((sid) => {
            if (sid === id) return false;
            const spouse = byId.get(sid);
            return (
              spouse !== undefined &&
              ((childrenCountById.get(spouse.id) ?? 0) > 0 ||
                hasExplicitRootNote(spouse))
            );
          }));

      if (!hasBloodlineSpouse && !isValidIndependentRoot) {
        issues.push({
          code: 'ORPHAN_NODE',
          severity: 'warning',
          memberId: id,
          memberName: name,
          message: `成員「${name}（${id}）」未連結父母、血親配偶或獨立根節點，可能為孤立節點。`,
        });
      }
    }
  }

  // Pass 3: 3-color DFS 祖先循環參照偵測（O(V + E)，永不無窮迴圈）
  const UNVISITED = 0;
  const VISITING = 1;
  const VISITED = 2;
  const state = new Map<string, number>();
  const stack: string[] = [];
  const stackIndex = new Map<string, number>();
  const reportedCycles = new Set<string>();

  const dfs = (currentId: string): void => {
    state.set(currentId, VISITING);
    stackIndex.set(currentId, stack.length);
    stack.push(currentId);

    const current = byId.get(currentId);
    if (current) {
      for (const pid of current.parentIds) {
        if (pid === currentId || !byId.has(pid)) {
          continue;
        }
        const nextState = state.get(pid) ?? UNVISITED;
        if (nextState === VISITING) {
          const cycleStart = stackIndex.get(pid) ?? 0;
          const cycleNodes = stack.slice(cycleStart);
          const signature = [...cycleNodes].sort().join('|');
          if (!reportedCycles.has(signature)) {
            reportedCycles.add(signature);
            const cyclePath = [...cycleNodes, pid];
            const firstMember = byId.get(cycleNodes[0]);
            const pathLabels = cyclePath
              .map((cid) => {
                const m = byId.get(cid);
                return m ? `${m.name}(${cid})` : cid;
              })
              .join(' → ');
            issues.push({
              code: 'ANCESTOR_CYCLE',
              severity: 'error',
              memberId: cycleNodes[0],
              memberName: firstMember?.name ?? cycleNodes[0],
              message: `偵測到祖先循環參照：${pathLabels}，系統已自動切斷循環以防畫面卡死。`,
              relatedIds: cyclePath,
            });
          }
        } else if (nextState === UNVISITED) {
          dfs(pid);
        }
      }
    }

    stack.pop();
    stackIndex.delete(currentId);
    state.set(currentId, VISITED);
  };

  for (const id of byId.keys()) {
    if ((state.get(id) ?? UNVISITED) === UNVISITED) {
      dfs(id);
    }
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const issue of issues) {
    if (issue.severity === 'error') {
      errorCount++;
    } else {
      warningCount++;
    }
  }

  return {
    isValid: errorCount === 0,
    errorCount,
    warningCount,
    issues,
    checkedAt: new Date().toISOString(),
  };
}
