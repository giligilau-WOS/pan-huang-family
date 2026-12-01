import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildFamilyGraph,
  exportBackupJson,
  exportMembersCsv,
  getNextMemberId,
  memberDraftToTsvRow,
  normalizeMembers,
  parseBackupJson,
  parseCsvRows,
} from '../src/data';
import type { FamilyMember } from '../src/types/family';

const CSV_PATH = resolve(process.cwd(), 'public/data/pan-family-backup.csv');

const EXPECTED_BRANCHES: Record<string, number> = {
  潘進財支系: 72,
  潘春花支系: 45,
  黃榮造陳美女支系: 15,
  潘春桃支系: 6,
  潘春菊支系: 5,
  潘春蓮支系: 5,
};

const EXPECTED_GENERATIONS: Record<number, number> = {
  1: 12,
  2: 35,
  3: 60,
  4: 41,
};

const failures: string[] = [];

function assertEqual<T>(label: string, actual: T, expected: T): void {
  const same = JSON.stringify(actual) === JSON.stringify(expected);
  if (!same) {
    failures.push(
      `[FAIL] ${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

function assertTrue(label: string, condition: boolean, detail?: string): void {
  if (!condition) {
    failures.push(`[FAIL] ${label}${detail ? `: ${detail}` : ''}`);
  }
}

function main(): void {
  console.log(`Validating dataset: ${CSV_PATH}`);
  const csvText = readFileSync(CSV_PATH, 'utf8');
  const rawRows = parseCsvRows(csvText);
  const members = normalizeMembers(rawRows);
  const graph = buildFamilyGraph(members);

  // 1. SPEC benchmark counts
  assertEqual('Total rows (including P000)', graph.stats.totalRows, 149);
  assertEqual('Real members (excluding P000)', graph.stats.totalRealMembers, 148);
  assertEqual('Deceased count (excluding P000)', graph.stats.deceasedCount, 13);
  assertEqual('AltName count', graph.stats.altNameCount, 9);
  assertEqual('Max generation', graph.stats.maxGeneration, 4);

  // 2. Branch counts
  assertEqual('Branch count', graph.stats.branches.length, 6);
  const actualBranchCounts: Record<string, number> = {};
  for (const stat of graph.stats.branches) {
    actualBranchCounts[stat.branch] = stat.total;
  }
  for (const [branch, expectedCount] of Object.entries(EXPECTED_BRANCHES)) {
    assertEqual(`Branch ${branch}`, actualBranchCounts[branch], expectedCount);
  }

  // 3. Generation counts
  for (const [genStr, expectedCount] of Object.entries(EXPECTED_GENERATIONS)) {
    const gen = Number(genStr);
    assertEqual(`Generation ${gen}`, graph.stats.byGeneration[gen], expectedCount);
  }

  // 4. Validation report on clean real dataset
  assertEqual('Validation isValid', graph.validation.isValid, true);
  assertEqual('Validation errorCount', graph.validation.errorCount, 0);
  assertEqual('Validation warningCount', graph.validation.warningCount, 0);

  // 5. Dual-root structure & branch roots
  assertEqual('Root unit IDs', graph.rootUnitIds, ['unit-P000', 'unit-P134']);
  assertEqual('Branch root (ALL)', graph.getBranchRootUnitIds('ALL'), [
    'unit-P000',
    'unit-P134',
  ]);
  assertEqual('Branch root (潘進財支系)', graph.getBranchRootUnitIds('潘進財支系'), [
    'unit-P001',
  ]);
  assertEqual(
    'Branch root (黃榮造陳美女支系)',
    graph.getBranchRootUnitIds('黃榮造陳美女支系'),
    ['unit-P134'],
  );

  // 6. Verify every member belongs to exactly one unit & no unit duplicates couples
  let totalMembersInUnits = 0;
  for (const unit of graph.unitsById.values()) {
    totalMembersInUnits += 1 + unit.spouseIds.length;
  }
  assertEqual('All 149 members accounted for in units', totalMembersInUnits, 149);
  assertEqual('memberToUnitId size', graph.memberToUnitId.size, 149);

  // 7. Single-parent units (P108, P120, P126)
  assertEqual(
    'Single parent P108 children count',
    graph.getChildren('P108').length,
    4,
  );
  assertEqual(
    'Single parent P120 children count',
    graph.getChildren('P120').length,
    2,
  );
  assertEqual(
    'Single parent P126 children count',
    graph.getChildren('P126').length,
    2,
  );

  // 8. RFC 4180 quoted fields (P031 has "," and "],[")
  const p031 = graph.byId.get('P031');
  assertTrue('P031 exists', Boolean(p031));
  assertEqual('P031 bio preserves RFC 4180 comma', p031?.bio, ',');
  assertEqual('P031 note preserves RFC 4180 brackets', p031?.note, '],[');

  // 9. Lossless CSV & JSON round-trip
  const exportedCsv = exportMembersCsv(members);
  const roundTripCsvMembers = normalizeMembers(parseCsvRows(exportedCsv));
  assertEqual('CSV lossless round-trip', roundTripCsvMembers, members);

  const exportedJson = exportBackupJson(members);
  const parsedBackup = parseBackupJson(exportedJson);
  assertEqual('JSON lossless round-trip', parsedBackup.members, members);

  // 10. Search & helpers
  assertEqual('getNextMemberId', getNextMemberId(members), 'P149');
  assertEqual(
    'Bilingual search "Lavakau"',
    graph.searchMembers({ query: 'Lavakau' }).map((m) => m.id),
    ['P101'],
  );
  assertEqual(
    'Combined search "涂憲政 Lavakau pakedavai"',
    graph.searchMembers({ query: '涂憲政 Lavakau pakedavai' }).map((m) => m.id),
    ['P101'],
  );
  const tsvRow = memberDraftToTsvRow({
    id: 'P149',
    name: '測試成員',
    altName: 'Test',
    generation: 4,
    branch: '潘進財支系',
    parentIds: ['P021', 'P022'],
    spouseIds: [],
    isDeceased: false,
    gender: '男',
    birthYear: '2025',
    photoFile: 'P149.jpg',
    bio: '測試\n簡介',
    note: '測試\t備註',
  });
  assertEqual('TSV row column count', tsvRow.split('\t').length, 13);

  // 11. Adversarial malicious cycle / duplicate / broken ref / asymmetric spouse guard
  const malicious: FamilyMember[] = [
    {
      id: 'A',
      name: '甲',
      altName: '',
      generation: 1,
      branch: '測試支系',
      parentIds: ['B'],
      spouseIds: ['C'],
      isDeceased: false,
      gender: '',
      birthYear: '',
      photoFile: '',
      bio: '',
      note: '',
      isVirtualRoot: false,
    },
    {
      id: 'B',
      name: '乙',
      altName: '',
      generation: 2,
      branch: '測試支系',
      parentIds: ['A'],
      spouseIds: [],
      isDeceased: false,
      gender: '',
      birthYear: '',
      photoFile: '',
      bio: '',
      note: '',
      isVirtualRoot: false,
    },
    {
      id: 'C',
      name: '丙',
      altName: '',
      generation: 1,
      branch: '測試支系',
      parentIds: ['MISSING_PARENT'],
      spouseIds: [],
      isDeceased: false,
      gender: '',
      birthYear: '',
      photoFile: '',
      bio: '',
      note: '',
      isVirtualRoot: false,
    },
    {
      id: 'A',
      name: '重複甲',
      altName: '',
      generation: 1,
      branch: '測試支系',
      parentIds: [],
      spouseIds: [],
      isDeceased: false,
      gender: '',
      birthYear: '',
      photoFile: '',
      bio: '',
      note: '',
      isVirtualRoot: false,
    },
  ];
  const maliciousGraph = buildFamilyGraph(malicious);
  const codes = new Set(maliciousGraph.validation.issues.map((i) => i.code));
  assertTrue('Detects ANCESTOR_CYCLE', codes.has('ANCESTOR_CYCLE'));
  assertTrue('Detects DUPLICATE_ID', codes.has('DUPLICATE_ID'));
  assertTrue('Detects MISSING_PARENT_REF', codes.has('MISSING_PARENT_REF'));
  assertTrue('Detects ASYMMETRIC_SPOUSE', codes.has('ASYMMETRIC_SPOUSE'));
  assertTrue(
    'Malicious cycle produces acyclic rootUnitIds',
    maliciousGraph.rootUnitIds.length >= 1,
  );

  // Print summary
  console.log('\n=== Pan Family CSV Validation Summary ===');
  console.log(`Total Rows       : ${graph.stats.totalRows} (P000 + ${graph.stats.totalRealMembers} real members)`);
  console.log(`Generations      : ${JSON.stringify(graph.stats.byGeneration)} (max: ${graph.stats.maxGeneration})`);
  console.log(`Branches         : ${graph.stats.branches.map((b) => `${b.branch}=${b.total}`).join(', ')}`);
  console.log(`Deceased (real)  : ${graph.stats.deceasedCount}`);
  console.log(`AltName (real)   : ${graph.stats.altNameCount}`);
  console.log(`Units / Roots    : ${graph.unitsById.size} units, roots=${JSON.stringify(graph.rootUnitIds)}`);
  console.log(`Validation       : valid=${graph.validation.isValid}, errors=${graph.validation.errorCount}, warnings=${graph.validation.warningCount}`);
  console.log(`Next Member ID   : ${getNextMemberId(members)}`);

  if (graph.validation.issues.length > 0) {
    console.log('\nValidation Issues:');
    for (const issue of graph.validation.issues) {
      console.log(`  [${issue.severity.toUpperCase()}] ${issue.code} (${issue.memberId}): ${issue.message}`);
    }
  }

  if (failures.length > 0) {
    console.error('\nVerification FAILED:');
    for (const msg of failures) {
      console.error(`  ${msg}`);
    }
    process.exit(1);
  }

  console.log('\nAll SPEC benchmarks, round-trips, and adversarial checks PASSED!');
}

main();
