import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { buildFamilyGraph, validateFamilyMembers } from '../src/data';
import { computeTreeLayout, FamilyTreeView } from '../src/components/Tree';
import { AdminPortal } from '../src/components/Admin';
import { ShowcaseMode } from '../src/components/Showcase';
import type { DataLoadResult, FamilyMember } from '../src/types/family';

function makeMember(partial: Partial<FamilyMember> & { id: string }): FamilyMember {
  return {
    id: partial.id,
    name: partial.name ?? `成員_${partial.id}`,
    altName: partial.altName ?? '',
    generation: partial.generation ?? 1,
    branch: partial.branch ?? '潘進財支系',
    parentIds: partial.parentIds ?? [],
    spouseIds: partial.spouseIds ?? [],
    isDeceased: partial.isDeceased ?? false,
    gender: partial.gender ?? '',
    birthYear: partial.birthYear ?? '',
    photoFile: partial.photoFile ?? '',
    bio: partial.bio ?? '',
    note: partial.note ?? '',
    isVirtualRoot: partial.isVirtualRoot ?? false,
  };
}

function buildMaliciousDataset(): FamilyMember[] {
  return [
    // Valid root
    makeMember({
      id: 'P000',
      name: '先祖',
      generation: 0,
      branch: '潘家主幹',
      isVirtualRoot: true,
    }),
    // Duplicate IDs
    makeMember({ id: 'DUP1', name: '重複一', generation: 1, parentIds: ['P000'] }),
    makeMember({ id: 'DUP1', name: '重複二', generation: 1, parentIds: ['P000'] }),
    // Empty name
    makeMember({ id: 'EMP1', name: '   ', generation: 1, parentIds: ['P000'] }),
    // 2-node ancestor cycle: CYC2A -> CYC2B -> CYC2A
    makeMember({ id: 'CYC2A', name: '雙節點環A', generation: 2, parentIds: ['CYC2B'] }),
    makeMember({ id: 'CYC2B', name: '雙節點環B', generation: 2, parentIds: ['CYC2A'] }),
    // 3-node ancestor cycle: CYC3A -> CYC3B -> CYC3C -> CYC3A
    makeMember({ id: 'CYC3A', name: '三節點環A', generation: 2, parentIds: ['CYC3C'] }),
    makeMember({ id: 'CYC3B', name: '三節點環B', generation: 3, parentIds: ['CYC3A'] }),
    makeMember({ id: 'CYC3C', name: '三節點環C', generation: 4, parentIds: ['CYC3B'] }),
    // Self-reference parent & self-reference spouse
    makeMember({
      id: 'SELF1',
      name: '自我參照者',
      generation: 2,
      parentIds: ['SELF1'],
      spouseIds: ['SELF1'],
    }),
    // Missing parent ID & missing spouse ID
    makeMember({
      id: 'MISS1',
      name: '斷鏈父母與配偶',
      generation: 2,
      parentIds: ['NO_SUCH_PARENT'],
      spouseIds: ['NO_SUCH_SPOUSE'],
    }),
    // Asymmetric spouse: ASYM1 points to ASYM2, but ASYM2 does not point back
    makeMember({
      id: 'ASYM1',
      name: '單向配偶甲',
      generation: 1,
      parentIds: ['P000'],
      spouseIds: ['ASYM2'],
    }),
    makeMember({
      id: 'ASYM2',
      name: '單向配偶乙',
      generation: 1,
      parentIds: ['P000'],
      spouseIds: [],
    }),
    // Generation mismatch: child generation <= parent generation
    makeMember({ id: 'GENP', name: '高世代父', generation: 3, parentIds: ['P000'] }),
    makeMember({ id: 'GENC', name: '低世代子', generation: 2, parentIds: ['GENP'] }),
  ];
}

describe('Audit #2: Malicious Data Resilience & Anti-Cycle Safeguards', () => {
  const maliciousMembers = buildMaliciousDataset();

  it('validateFamilyMembers detects every injected defect with accurate issue codes', () => {
    const report = validateFamilyMembers(maliciousMembers);
    expect(report.isValid).toBe(false);
    expect(report.errorCount).toBeGreaterThan(0);

    const codes = new Set(report.issues.map((i) => i.code));
    expect(codes.has('DUPLICATE_ID')).toBe(true);
    expect(codes.has('EMPTY_NAME')).toBe(true);
    expect(codes.has('SELF_REFERENCE')).toBe(true);
    expect(codes.has('MISSING_PARENT_REF')).toBe(true);
    expect(codes.has('MISSING_SPOUSE_REF')).toBe(true);
    expect(codes.has('ASYMMETRIC_SPOUSE')).toBe(true);
    expect(codes.has('ANCESTOR_CYCLE')).toBe(true);
    expect(codes.has('GENERATION_MISMATCH')).toBe(true);

    // Ensure both 2-node and 3-node cycles were flagged
    const cycleMemberIds = new Set(
      report.issues
        .filter((i) => i.code === 'ANCESTOR_CYCLE')
        .flatMap((i) => [i.memberId, ...(i.relatedIds ?? [])]),
    );
    expect(cycleMemberIds.has('CYC2A') || cycleMemberIds.has('CYC2B')).toBe(true);
    expect(
      cycleMemberIds.has('CYC3A') ||
        cycleMemberIds.has('CYC3B') ||
        cycleMemberIds.has('CYC3C'),
    ).toBe(true);
  });

  it('buildFamilyGraph & computeTreeLayout terminate rapidly without throwing or infinite loops', () => {
    const startedAt = performance.now();
    const graph = buildFamilyGraph(maliciousMembers);
    expect(graph.unitsById.size).toBeGreaterThan(0);
    expect(graph.rootUnitIds.length).toBeGreaterThan(0);

    // Compute layout in both themes
    const paperLayout = computeTreeLayout(graph, {
      branch: 'ALL',
      collapsedUnitIds: new Set(),
      theme: 'paper',
    });
    const projLayout = computeTreeLayout(graph, {
      branch: 'ALL',
      collapsedUnitIds: new Set(),
      theme: 'projection',
    });

    const elapsedMs = performance.now() - startedAt;
    expect(elapsedMs).toBeLessThan(1000);
    expect(paperLayout.units.length).toBeGreaterThan(0);
    expect(projLayout.units.length).toBeGreaterThan(0);
    expect(Number.isFinite(paperLayout.width)).toBe(true);
    expect(Number.isFinite(paperLayout.height)).toBe(true);
  });

  it('FamilyTreeView, AdminPortal, and ShowcaseMode render malicious graph without crashing', () => {
    const graph = buildFamilyGraph(maliciousMembers);
    const dataResult: DataLoadResult = {
      graph,
      source: 'local-backup',
      fallbackReason: '惡意對抗測試注入',
      loadedAt: new Date().toISOString(),
    };

    // 1. FamilyTreeView
    const treeView = render(
      <FamilyTreeView
        graph={graph}
        theme="paper"
        onToggleTheme={vi.fn()}
        focusedMemberId={null}
      />,
    );
    expect(screen.getByTestId('tree-viewport')).toBeTruthy();
    treeView.unmount();

    // 2. AdminPortal (including switching to Health & Backup tab to render all validation issues)
    const adminView = render(
      <AdminPortal
        dataResult={dataResult}
        onImportJson={() => ({ ok: true })}
        onReloadLive={async () => {}}
        onFocusMemberInTree={vi.fn()}
      />,
    );
    const healthTab = screen.getByRole('tab', { name: /資料健檢與永續備份/ });
    fireEvent.click(healthTab);
    expect(screen.getAllByText(/祖先循環參照/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/重複成員編號/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/單向配偶未互填/).length).toBeGreaterThanOrEqual(1);
    adminView.unmount();

    // 3. ShowcaseMode
    const showcaseView = render(
      <ShowcaseMode
        graph={graph}
        theme="projection"
        onToggleTheme={vi.fn()}
        onFocusMemberInTree={vi.fn()}
        onExitShowcase={vi.fn()}
      />,
    );
    expect(screen.getByRole('heading', { name: /潘家家族祖譜/ })).toBeTruthy();
    showcaseView.unmount();
  });
});
