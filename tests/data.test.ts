import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildFamilyGraph,
  normalizeMembers,
  parseCsvRows,
  validateFamilyMembers,
} from '../src/data';
import { DISPLAY_BRANCH_ORDER, VIRTUAL_ROOT_ID } from '../src/types/family';

const CSV_PATH = resolve(process.cwd(), 'public/data/pan-family-backup.csv');
const RAW_CSV = readFileSync(CSV_PATH, 'utf-8');

describe('Audit #1: Real 148-Member Dataset Accuracy', () => {
  const rows = parseCsvRows(RAW_CSV);
  const members = normalizeMembers(rows);
  const graph = buildFamilyGraph(members);

  it('loads exact 149 rows (P000 + 148 real members) with zero validation errors/warnings', () => {
    expect(rows).toHaveLength(149);
    expect(members).toHaveLength(149);
    expect(graph.members).toHaveLength(149);
    expect(graph.realMembers).toHaveLength(148);
    expect(graph.stats.totalRows).toBe(149);
    expect(graph.stats.totalRealMembers).toBe(148);

    const p000 = graph.byId.get(VIRTUAL_ROOT_ID);
    expect(p000).toBeDefined();
    expect(p000?.isVirtualRoot).toBe(true);
    expect(p000?.generation).toBe(0);
    expect(p000?.branch).toBe('潘家主幹');

    const report = validateFamilyMembers(members);
    expect(report.isValid).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.issues).toHaveLength(0);
  });

  it('matches exact 6 branch counts summing to 148 real members', () => {
    const expectedBranches: Record<string, number> = {
      潘進財支系: 72,
      潘春花支系: 45,
      黃榮造陳美女支系: 15,
      潘春桃支系: 6,
      潘春菊支系: 5,
      潘春蓮支系: 5,
    };

    expect(graph.stats.branches).toHaveLength(6);
    const actualMap = Object.fromEntries(
      graph.stats.branches.map((b) => [b.branch, b.total]),
    );
    expect(actualMap).toEqual(expectedBranches);

    const sum = Object.values(actualMap).reduce((acc, n) => acc + n, 0);
    expect(sum).toBe(148);
  });

  it('matches exact 4 generation counts (12 / 35 / 60 / 41)', () => {
    expect(graph.stats.maxGeneration).toBe(4);
    expect(graph.stats.byGeneration).toEqual({
      1: 12,
      2: 35,
      3: 60,
      4: 41,
    });
    expect(12 + 35 + 60 + 41).toBe(148);
  });

  it('matches exact deceased (13 excl P000) and altName (9) counts', () => {
    expect(graph.stats.deceasedCount).toBe(13);
    const deceasedReal = graph.realMembers.filter((m) => m.isDeceased);
    expect(deceasedReal).toHaveLength(13);

    expect(graph.stats.altNameCount).toBe(9);
    const altNameMembers = graph.realMembers.filter((m) => m.altName.trim() !== '');
    expect(altNameMembers).toHaveLength(9);
    expect(altNameMembers.map((m) => `${m.id}:${m.altName}`)).toEqual([
      'P077:Cemdas',
      'P078:Araui',
      'P081:Langpau',
      'P098:Selep',
      'P099:Paqerilas vencilj',
      'P100:Ljavaus kaluvung',
      'P101:Lavakau pakedavai',
      'P102:Kui kaluvung',
      'P103:Zepulj kaluvung',
    ]);
  });

  it('preserves dual roots (unit-P000 and unit-P134 with P135 spouse) and branch roots', () => {
    expect(graph.rootUnitIds).toEqual(['unit-P000', 'unit-P134']);

    const huangUnit = graph.unitsById.get('unit-P134');
    expect(huangUnit).toBeDefined();
    expect(huangUnit?.primaryId).toBe('P134');
    expect(huangUnit?.spouseIds).toEqual(['P135']);
    expect(huangUnit?.isRootUnit).toBe(true);
    expect(huangUnit?.parentUnitId).toBeNull();

    expect(graph.getBranchRootUnitIds('ALL')).toEqual(['unit-P000', 'unit-P134']);
    for (const branch of DISPLAY_BRANCH_ORDER) {
      const roots = graph.getBranchRootUnitIds(branch);
      expect(roots.length).toBeGreaterThan(0);
    }
    expect(graph.getBranchRootUnitIds('黃榮造陳美女支系')).toEqual(['unit-P134']);
  });

  it('handles single-parent subtrees (P108, P120, P126) without dropping children', () => {
    expect(graph.getChildren('P108').map((m) => m.id)).toEqual([
      'P109',
      'P110',
      'P111',
      'P112',
    ]);
    expect(graph.getChildren('P120').map((m) => m.id)).toEqual(['P121', 'P122']);
    expect(graph.getChildren('P126').map((m) => m.id)).toEqual(['P127', 'P128']);

    // Verify tree unit linkage for single-parent units
    const p108UnitId = graph.memberToUnitId.get('P108')!;
    const p108Unit = graph.unitsById.get(p108UnitId)!;
    expect(p108Unit.spouseIds).toEqual([]);
    expect(p108Unit.childUnitIds).toHaveLength(4);

    const p120UnitId = graph.memberToUnitId.get('P120')!;
    expect(graph.unitsById.get(p120UnitId)!.childUnitIds).toHaveLength(2);

    const p126UnitId = graph.memberToUnitId.get('P126')!;
    expect(graph.unitsById.get(p126UnitId)!.childUnitIds).toHaveLength(2);
  });

  it('verifies bidirectional spouses and zero missing parent/child/spouse connections', () => {
    for (const member of graph.members) {
      for (const pid of member.parentIds) {
        expect(graph.byId.has(pid)).toBe(true);
        const parentChildren = graph.getChildren(pid).map((c) => c.id);
        expect(parentChildren).toContain(member.id);
      }
      for (const sid of member.spouseIds) {
        expect(graph.byId.has(sid)).toBe(true);
        const spouse = graph.byId.get(sid)!;
        expect(spouse.spouseIds).toContain(member.id);
      }
      // Every member must map to a valid unit in unitsById
      const unitId = graph.memberToUnitId.get(member.id);
      expect(unitId).toBeDefined();
      expect(graph.unitsById.has(unitId!)).toBe(true);
    }
  });

  it('parses RFC 4180 quoted CSV edge cases ("," and "],[") without column shift', () => {
    const quotedRows: Array<{ id: string; bio: string; note: string }> = [
      { id: 'P031', bio: ',', note: '],[' },
      { id: 'P049', bio: ',', note: '],[' },
      { id: 'P064', bio: ',', note: '],[' },
      { id: 'P099', bio: ',', note: '],[' },
      { id: 'P127', bio: ',', note: '],[' },
      { id: 'P120', bio: ',', note: '' },
      { id: 'P121', bio: ',', note: '' },
      { id: 'P122', bio: ',', note: '' },
      { id: 'P143', bio: ',', note: '' },
    ];

    for (const expected of quotedRows) {
      const m = graph.byId.get(expected.id);
      expect(m).toBeDefined();
      expect(m?.bio).toBe(expected.bio);
      expect(m?.note).toBe(expected.note);
    }
  });

  it('supports search across long names, rare Hanzi, and indigenous altNames', () => {
    expect(graph.searchMembers({ query: '佬祖.魯魯安.達拉拔丹' }).map((m) => m.id)).toEqual([
      'P104',
    ]);
    expect(graph.searchMembers({ query: '朴給荲安·伐夫勒安' }).map((m) => m.id)).toEqual([
      'P141',
    ]);
    expect(graph.searchMembers({ query: 'Lavakau' }).map((m) => m.id)).toEqual(['P101']);
    expect(graph.searchMembers({ query: 'Paqerilas' }).map((m) => m.id)).toEqual(['P099']);
    expect(graph.searchMembers({ query: '潘㨗明' }).map((m) => m.id)).toEqual(['P005']);
  });
});
