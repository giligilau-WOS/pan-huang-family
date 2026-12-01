import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function collectFiles(dir: string, exts: Set<string>): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.has(extname(entry))) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source: string): string {
  // Remove block comments and single-line // comments (preserving :// URLs)
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

// ---------- WCAG 2.2 Color Math ----------
interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseColor(value: string): RgbaColor | null {
  const v = value.trim();
  const hexMatch = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1];
    if (raw.length === 3) {
      return {
        r: parseInt(raw[0] + raw[0], 16),
        g: parseInt(raw[1] + raw[1], 16),
        b: parseInt(raw[2] + raw[2], 16),
        a: 1,
      };
    }
    return {
      r: parseInt(raw.slice(0, 2), 16),
      g: parseInt(raw.slice(2, 4), 16),
      b: parseInt(raw.slice(4, 6), 16),
      a: 1,
    };
  }
  const rgbaMatch = v.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i,
  );
  if (rgbaMatch) {
    return {
      r: Number(rgbaMatch[1]),
      g: Number(rgbaMatch[2]),
      b: Number(rgbaMatch[3]),
      a: rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    };
  }
  return null;
}

function compositeOver(fg: RgbaColor, bg: RgbaColor): RgbaColor {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function relativeLuminance(c: RgbaColor): number {
  const toLinear = (ch: number) => {
    const s = ch / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(c.r) + 0.7152 * toLinear(c.g) + 0.0722 * toLinear(c.b);
}

function contrastRatio(fgVal: string, bgVal: string, baseBgVal?: string): number {
  const fgRaw = parseColor(fgVal);
  const bgRaw = parseColor(bgVal);
  if (!fgRaw || !bgRaw) {
    throw new Error(`Unable to parse color pair: fg=${fgVal}, bg=${bgVal}`);
  }
  const baseBg = baseBgVal ? parseColor(baseBgVal) : null;
  const resolvedBg = bgRaw.a < 1 && baseBg ? compositeOver(bgRaw, baseBg) : bgRaw;
  const resolvedFg = fgRaw.a < 1 ? compositeOver(fgRaw, resolvedBg) : fgRaw;

  const L1 = relativeLuminance(resolvedFg);
  const L2 = relativeLuminance(resolvedBg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseThemeTokens(cssText: string): {
  paper: Record<string, string>;
  projection: Record<string, string>;
} {
  const clean = stripComments(cssText);
  const extractVars = (block: string): Record<string, string> => {
    const vars: Record<string, string> = {};
    const re = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(block)) !== null) {
      vars[m[1]] = m[2].trim();
    }
    return vars;
  };

  const paperStart = clean.indexOf("[data-theme='paper']");
  const projStart = clean.indexOf("[data-theme='projection']");
  const resetStart = clean.indexOf('@media (prefers-reduced-motion: reduce)');
  if (paperStart < 0 || projStart < 0) {
    throw new Error('Could not locate paper and projection blocks in tokens.css');
  }

  const paperBlock = clean.slice(paperStart, projStart);
  const projBlock = clean.slice(projStart, resetStart > projStart ? resetStart : undefined);

  const paper = extractVars(paperBlock);
  const projection = { ...paper, ...extractVars(projBlock) };
  return { paper, projection };
}

describe('Audit #4: Hardcoded Color, Prohibited Emoji & Dual-Theme WCAG Contrast Audit', () => {
  it('finds ZERO hardcoded #hex / rgb() / rgba() / hsl() / hsla() colors outside tokens.css', () => {
    const exts = new Set(['.ts', '.tsx', '.css']);
    const targetFiles = [
      ...collectFiles(resolve(ROOT, 'src/components/Tree'), exts),
      ...collectFiles(resolve(ROOT, 'src/components/Admin'), exts),
      ...collectFiles(resolve(ROOT, 'src/components/Showcase'), exts),
      resolve(ROOT, 'src/App.tsx'),
      resolve(ROOT, 'src/App.css'),
      resolve(ROOT, 'src/styles/global.css'),
    ];

    const colorRegex = /(#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\()/g;
    const violations: string[] = [];

    for (const file of targetFiles) {
      const content = stripComments(readFileSync(file, 'utf-8'));
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        // Ignore SVG url(#id) or href="#main-content" anchor links
        const sanitizedLine = line
          .replace(/href=["']#[a-zA-Z0-9_-]+["']/g, '')
          .replace(/url\(#[^)]+\)/g, '');
        const matches = sanitizedLine.match(colorRegex);
        if (matches) {
          violations.push(
            `${relative(ROOT, file)}:${idx + 1} -> ${matches.join(', ')} | ${line.trim()}`,
          );
        }
      });
    }

    expect(violations, `Hardcoded color violations:\n${violations.join('\n')}`).toEqual([]);
  });

  it('finds ZERO prohibited Emoji UI icons across all src/ files', () => {
    const exts = new Set(['.ts', '.tsx', '.css']);
    const allSrcFiles = collectFiles(resolve(ROOT, 'src'), exts);
    // Match emoji symbols (Pictographs, Dingbats, Misc Symbols, Supplemental Symbols)
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu;
    const violations: string[] = [];

    for (const file of allSrcFiles) {
      const content = readFileSync(file, 'utf-8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        const matches = line.match(emojiRegex);
        if (matches) {
          violations.push(
            `${relative(ROOT, file)}:${idx + 1} -> ${matches.join(' ')} | ${line.trim()}`,
          );
        }
      });
    }

    expect(violations, `Prohibited Emoji UI icons found:\n${violations.join('\n')}`).toEqual([]);
  });

  it('verifies WCAG 2.2 contrast ratios (>= 4.5:1 text, >= 3:1 connectors/borders) in BOTH paper and projection themes', () => {
    const tokensCss = readFileSync(resolve(ROOT, 'src/styles/tokens.css'), 'utf-8');
    const themes = parseThemeTokens(tokensCss);

    const textPairs: Array<[string, string, string?]> = [
      ['--text-primary', '--bg-surface'],
      ['--text-primary', '--bg-canvas'],
      ['--text-primary', '--bg-surface-muted'],
      ['--text-secondary', '--bg-surface'],
      ['--text-secondary', '--bg-canvas'],
      ['--text-secondary', '--bg-surface-muted'],
      ['--text-muted', '--bg-surface'],
      ['--text-muted', '--bg-canvas'],
      ['--text-on-accent', '--color-accent'],
      ['--text-on-accent', '--color-accent-hover'],
      ['--color-accent', '--color-accent-soft', '--bg-surface'],
      ['--color-success', '--color-success-bg', '--bg-surface'],
      ['--color-warning', '--color-warning-bg', '--bg-surface'],
      ['--color-danger', '--color-danger-bg', '--bg-surface'],
      ['--color-info', '--color-info-bg', '--bg-surface'],
      ['--gen-0-fg', '--gen-0-bg', '--bg-surface'],
      ['--gen-1-fg', '--gen-1-bg', '--bg-surface'],
      ['--gen-2-fg', '--gen-2-bg', '--bg-surface'],
      ['--gen-3-fg', '--gen-3-bg', '--bg-surface'],
      ['--gen-4-fg', '--gen-4-bg', '--bg-surface'],
      ['--deceased-fg', '--deceased-bg', '--bg-surface'],
      ['--stat-number', '--stat-surface'],
      ['--stat-label', '--stat-surface'],
    ];

    const nonTextPairs: Array<[string, string]> = [
      ['--connector-stroke', '--bg-canvas'],
      ['--connector-spouse', '--bg-canvas'],
      ['--connector-active', '--bg-canvas'],
      ['--border-strong', '--bg-canvas'],
      ['--ornament-primary', '--bg-canvas'],
      ['--ornament-secondary', '--bg-canvas'],
    ];

    const failures: string[] = [];

    for (const themeName of ['paper', 'projection'] as const) {
      const vars = themes[themeName];
      for (const [fgKey, bgKey, baseBgKey] of textPairs) {
        const ratio = contrastRatio(
          vars[fgKey],
          vars[bgKey],
          baseBgKey ? vars[baseBgKey] : undefined,
        );
        if (ratio < 4.5) {
          failures.push(
            `[${themeName}] TEXT ${fgKey} (${vars[fgKey]}) on ${bgKey} (${vars[bgKey]}) = ${ratio.toFixed(2)}:1 (< 4.5:1)`,
          );
        }
      }
      for (const [fgKey, bgKey] of nonTextPairs) {
        const ratio = contrastRatio(vars[fgKey], vars[bgKey]);
        if (ratio < 3.0) {
          failures.push(
            `[${themeName}] UI/CONNECTOR ${fgKey} (${vars[fgKey]}) on ${bgKey} (${vars[bgKey]}) = ${ratio.toFixed(2)}:1 (< 3.0:1)`,
          );
        }
      }
    }

    expect(failures, `WCAG 2.2 contrast failures:\n${failures.join('\n')}`).toEqual([]);
  });
});
