import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  buildFamilyGraph,
  exportBackupJson,
  exportMembersCsv,
  getNextMemberId,
  loadFamilyData,
  memberDraftToTsvRow,
  normalizeMembers,
  parseBackupJson,
  parseCsvRows,
} from '../src/data';
import { AdminPortal } from '../src/components/Admin';
import type { DataLoadResult, NewMemberDraft } from '../src/types/family';

const CSV_PATH = resolve(process.cwd(), 'public/data/pan-family-backup.csv');
const REAL_CSV_TEXT = readFileSync(CSV_PATH, 'utf-8');

describe('Audit #3: Offline Fallback & Sustainable Backup Round-Trip', () => {
  it('falls back to local backup when remote Google Sheets returns HTTP 500 or network error', async () => {
    const failingFetcher: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('docs.google.com')) {
        return new Response('Internal Server Error', { status: 500, statusText: 'Server Error' });
      }
      return new Response(REAL_CSV_TEXT, { status: 200 });
    });

    const result = await loadFamilyData({
      csvUrl: 'https://docs.google.com/spreadsheets/d/fake/export?format=csv',
      backupUrl: '/data/pan-family-backup.csv',
      fetcher: failingFetcher,
    });

    expect(result.source).toBe('local-backup');
    expect(result.fallbackReason).toContain('HTTP 500');
    expect(result.graph.stats.totalRealMembers).toBe(148);

    // Network abort / offline rejection
    const offlineFetcher: typeof fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('docs.google.com')) {
        throw new TypeError('Failed to fetch');
      }
      return new Response(REAL_CSV_TEXT, { status: 200 });
    });

    const offlineResult = await loadFamilyData({
      csvUrl: 'https://docs.google.com/spreadsheets/d/fake/export?format=csv',
      backupUrl: '/data/pan-family-backup.csv',
      fetcher: offlineFetcher,
    });

    expect(offlineResult.source).toBe('local-backup');
    expect(offlineResult.fallbackReason).toContain('Failed to fetch');
    expect(offlineResult.graph.stats.totalRealMembers).toBe(148);
  });

  it('aborts hanging >4s remote Google Sheets request and falls back within 5 seconds', async () => {
    let wasAborted = false;
    const hangingFetcher: typeof fetch = vi.fn((input, init) => {
      const url = String(input);
      if (url.includes('docs.google.com')) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            wasAborted = true;
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }
      return Promise.resolve(new Response(REAL_CSV_TEXT, { status: 200 }));
    });

    // Test with real default 4000ms timeout to verify < 5000ms SLA end-to-end
    const started = performance.now();
    const result = await loadFamilyData({
      csvUrl: 'https://docs.google.com/spreadsheets/d/hanging/export?format=csv',
      backupUrl: '/data/pan-family-backup.csv',
      timeoutMs: 4000,
      fetcher: hangingFetcher,
    });
    const elapsed = performance.now() - started;

    expect(wasAborted).toBe(true);
    expect(elapsed).toBeGreaterThanOrEqual(3900);
    expect(elapsed).toBeLessThan(5000);
    expect(result.source).toBe('local-backup');
    expect(result.fallbackReason).toContain('逾時');
    expect(result.graph.stats.totalRealMembers).toBe(148);
  }, 8000);

  it('guarantees 100% lossless JSON & CSV export/import round-trip on the real 149-row dataset', () => {
    const originalMembers = normalizeMembers(parseCsvRows(REAL_CSV_TEXT));
    expect(originalMembers).toHaveLength(149);

    // 1. JSON round-trip
    const jsonText = exportBackupJson(originalMembers);
    const parsedBackup = parseBackupJson(jsonText);
    expect(parsedBackup.schemaVersion).toBe('1.0.0');
    expect(parsedBackup.memberCount).toBe(149);
    expect(parsedBackup.members).toEqual(originalMembers);

    // 2. CSV round-trip (preserving RFC 4180 quoted "," and "],[")
    const exportedCsv = exportMembersCsv(originalMembers);
    const reparsedRows = parseCsvRows(exportedCsv);
    const reparsedMembers = normalizeMembers(reparsedRows);
    expect(reparsedMembers).toEqual(originalMembers);

    // 3. Next member ID & TSV helper
    expect(getNextMemberId(originalMembers)).toBe('P149');
    const draft: NewMemberDraft = {
      id: 'P149',
      name: '潘測試',
      altName: 'Test pwn',
      generation: 4,
      branch: '潘進財支系',
      parentIds: ['P021', 'P022'],
      spouseIds: [],
      isDeceased: false,
      gender: '男',
      birthYear: '2026',
      photoFile: 'P149.jpg',
      bio: '測試生平',
      note: '備註',
    };
    const tsv = memberDraftToTsvRow(draft);
    const cols = tsv.split('\t');
    expect(cols).toHaveLength(13);
    expect(cols[0]).toBe('P149');
    expect(cols[5]).toBe('P021;P022');
    expect(cols[7]).toBe('');
  });

  it('supports JSON upload preview in AdminPortal HealthBackupPanel (valid & invalid JSON)', async () => {
    const members = normalizeMembers(parseCsvRows(REAL_CSV_TEXT));
    const graph = buildFamilyGraph(members);
    const validJson = exportBackupJson(members);

    const onImportJson = vi.fn((text: string) => {
      try {
        parseBackupJson(text);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : '格式錯誤' };
      }
    });

    const dataResult: DataLoadResult = {
      graph,
      source: 'local-backup',
      fallbackReason: '測試離線備援',
      loadedAt: new Date().toISOString(),
    };

    const { container } = render(
      <AdminPortal
        dataResult={dataResult}
        onImportJson={onImportJson}
        onReloadLive={async () => {}}
        onFocusMemberInTree={vi.fn()}
      />,
    );

    // Switch to Health & Backup tab
    fireEvent.click(screen.getByRole('tab', { name: /資料健檢與永續備份/ }));
    const fileInput = container.querySelector('#admin-json-upload') as HTMLInputElement;
    expect(fileInput).not.toBeNull();

    // Valid JSON upload
    const validFile = new File([validJson], 'pan-family-backup-test.json', {
      type: 'application/json',
    });
    // Polyfill File.prototype.text in jsdom if missing
    if (typeof validFile.text !== 'function') {
      Object.defineProperty(validFile, 'text', { value: async () => validJson });
    }
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    await waitFor(() => {
      expect(onImportJson).toHaveBeenCalledWith(validJson);
      expect(screen.getByText(/已成功試載本機備份檔/)).toBeTruthy();
    });

    // Invalid JSON upload
    const badFile = new File(['{broken json'], 'broken.json', {
      type: 'application/json',
    });
    if (typeof badFile.text !== 'function') {
      Object.defineProperty(badFile, 'text', { value: async () => '{broken json' });
    }
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
  });
});
