import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

const SCREENSHOT_DIR = resolve(process.cwd(), '.swarm/screenshots');

// Use pre-installed Google Chrome to guarantee zero Playwright binary version mismatch
test.use({
  launchOptions: {
    executablePath: '/usr/bin/google-chrome',
  },
});

async function waitForAppReady(page: Page) {
  await page.waitForSelector('[data-testid="tree-viewport"]', { timeout: 15_000 });
  await page.waitForSelector('.tree-card', { timeout: 15_000 });
}

async function setTheme(page: Page, desired: 'paper' | 'projection') {
  const current = await page.evaluate(() =>
    document.documentElement.getAttribute('data-theme'),
  );
  if (current !== desired) {
    const topbarThemeBtn = page.locator('.app-theme-btn');
    if (await topbarThemeBtn.isVisible()) {
      await topbarThemeBtn.click();
    } else {
      await page.locator('.showcase-controls button[aria-pressed]').last().click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', desired);
  }
}

async function assertNoHorizontalPageOverflow(page: Page, contextLabel: string) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `[${contextLabel}] Horizontal page overflow: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function assertButtonsMeetTouchTarget(
  page: Page,
  selector: string,
  contextLabel: string,
) {
  const violations = await page.evaluate((sel) => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(sel));
    const issues: string[] = [];
    for (const el of els) {
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.width < 43.5 || rect.height < 43.5) {
        issues.push(
          `${el.tagName}.${el.className} ("${(el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30)}") = ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`,
        );
      }
    }
    return issues;
  }, selector);

  expect(
    violations,
    `[${contextLabel}] Buttons below 44x44px touch target:\n${violations.join('\n')}`,
  ).toEqual([]);
}

test.describe('Pan Family Genealogy — Full Adversarial E2E Audit', () => {
  test('Audit #3E: Offline fallback indicator within 5s & Admin JSON preview upload', async ({
    page,
  }) => {
    // Intercept any external Google Sheets request with an abort/failure
    await page.route('**/*google*/**', (route) => route.abort('failed'));
    await page.setViewportSize({ width: 1920, height: 1080 });

    const start = Date.now();
    await page.goto('/');
    await waitForAppReady(page);
    const elapsed = Date.now() - start;

    expect(elapsed).toBeLessThan(5000);
    await expect(page.locator('.app-status-pill')).toContainText('離線備援');
    await expect(page.locator('.app-topbar__subtitle')).toContainText('148 位成員');

    // Open Admin -> Health & Backup tab -> verify offline status & test JSON upload
    await page.locator('.app-status-pill').click();
    await page.getByRole('tab', { name: /資料健檢與永續備份/ }).click();
    await expect(page.locator('.admin-badge', { hasText: '離線本地備份模式' })).toBeVisible();

    // Build a valid backup JSON from the real CSV via export or fixture upload
    const csvText = readFileSync(
      resolve(process.cwd(), 'public/data/pan-family-backup.csv'),
      'utf-8',
    );
    expect(csvText.length).toBeGreaterThan(100);

    // Download JSON using browser download event, then re-upload it to test real round-trip UI
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /一鍵下載永續 JSON 備份/ }).click(),
    ]);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();

    await page.locator('#admin-json-upload').setInputFiles(downloadPath!);
    await expect(page.getByText(/已成功試載本機備份檔/)).toBeVisible();
    await expect(page.locator('.app-status-pill')).toContainText('本機匯入');

    // Recover back to live/local-backup reload
    await page.getByRole('button', { name: /重新嘗試同步線上資料/ }).click();
    await expect(page.locator('.app-status-pill')).toContainText('離線備援');
  });

  test('Audit #5: Long Name & Rare Hanzi Stress Test + Zero Card Overlap Across ALL Branches', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForAppReady(page);

    const stressTargets = [
      { id: 'P104', name: '佬祖.魯魯安.達拉拔丹', altName: '', query: '佬祖.魯魯安.達拉拔丹' },
      { id: 'P141', name: '朴給荲安·伐夫勒安', altName: '', query: '朴給荲安·伐夫勒安' },
      { id: 'P101', name: '涂憲政', altName: 'Lavakau pakedavai', query: 'Lavakau' },
      { id: 'P099', name: '王明賢', altName: 'Paqerilas vencilj', query: 'Paqerilas' },
      { id: 'P005', name: '潘㨗明', altName: '', query: '潘㨗明' },
    ];

    // 1. Check Tree cards & pairwise overlap across ALL branches in BOTH themes
    for (const theme of ['paper', 'projection'] as const) {
      await setTheme(page, theme);

      // Check 5 stress targets in ALL view
      await page.getByRole('tab', { name: /全族總覽/ }).click();
      await page.waitForTimeout(150);

      for (const target of stressTargets) {
        const cardCheck = await page.evaluate((id) => {
          const card = document.querySelector<HTMLElement>(
            `.tree-card[data-member-id="${id}"]`,
          );
          if (!card) return { found: false as const };
          const nameEl = card.querySelector<HTMLElement>('.tree-card__name');
          const altEl = card.querySelector<HTMLElement>('.tree-card__alt-name');
          const nameStyle = nameEl ? window.getComputedStyle(nameEl) : null;
          return {
            found: true as const,
            nameText: nameEl?.textContent?.trim() ?? '',
            nameScrollW: nameEl?.scrollWidth ?? 0,
            nameClientW: nameEl?.clientWidth ?? 0,
            nameEllipsis: nameStyle?.textOverflow ?? '',
            altText: altEl?.textContent?.trim() ?? '',
            altScrollW: altEl?.scrollWidth ?? 0,
            altClientW: altEl?.clientWidth ?? 0,
          };
        }, target.id);

        expect(cardCheck.found, `[${theme}] Card ${target.id} not found`).toBe(true);
        if (cardCheck.found) {
          expect(cardCheck.nameText).toBe(target.name);
          expect(
            cardCheck.nameScrollW,
            `[${theme}] Tree card name clipped for ${target.id} (${target.name}): scrollW=${cardCheck.nameScrollW} > clientW=${cardCheck.nameClientW}`,
          ).toBeLessThanOrEqual(cardCheck.nameClientW + 2);
          expect(cardCheck.nameEllipsis).not.toBe('ellipsis');

          if (target.altName) {
            expect(cardCheck.altText).toBe(target.altName);
            expect(
              cardCheck.altScrollW,
              `[${theme}] Tree card altName clipped for ${target.id} (${target.altName}): scrollW=${cardCheck.altScrollW} > clientW=${cardCheck.altClientW}`,
            ).toBeLessThanOrEqual(cardCheck.altClientW + 2);
          }
        }
      }

      // Check ZERO pairwise bounding-box overlaps across ALL 7 branch tabs
      const branchTabs = page.locator('.tree-branches [role="tab"]');
      const branchCount = await branchTabs.count();
      expect(branchCount).toBe(7);

      for (let i = 0; i < branchCount; i += 1) {
        const tab = branchTabs.nth(i);
        const tabName = (await tab.innerText()).replace(/\s+/g, ' ').trim();
        await tab.click();
        await page.waitForTimeout(120);

        const overlaps = await page.evaluate(() => {
          const cards = Array.from(document.querySelectorAll<HTMLElement>('.tree-card'));
          const rects = cards.map((el) => ({
            id: el.dataset.memberId || '',
            name: el.querySelector('.tree-card__name')?.textContent?.trim() || '',
            rect: el.getBoundingClientRect(),
          }));
          const found: string[] = [];
          for (let a = 0; a < rects.length; a += 1) {
            for (let b = a + 1; b < rects.length; b += 1) {
              const ra = rects[a].rect;
              const rb = rects[b].rect;
              // Tolerance 1px for fractional transform subpixel rounding
              const overlapX = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
              const overlapY = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
              if (overlapX > 1 && overlapY > 1) {
                found.push(
                  `${rects[a].id}(${rects[a].name}) <-> ${rects[b].id}(${rects[b].name}) overlap=${overlapX.toFixed(1)}x${overlapY.toFixed(1)}px`,
                );
              }
            }
          }
          return { totalCards: rects.length, found };
        });

        expect(overlaps.totalCards).toBeGreaterThan(0);
        expect(
          overlaps.found,
          `[${theme}][${tabName}] Overlapping sibling/tree cards:\n${overlaps.found.join('\n')}`,
        ).toEqual([]);
      }
    }

    // Reset to ALL & paper for search + drawer + showcase stress tests
    await setTheme(page, 'paper');
    await page.getByRole('tab', { name: /全族總覽/ }).click();

    // 2. Search dropdown & Member Detail Drawer check for all 5 targets
    const searchInput = page.locator('#tree-member-search');
    for (const target of stressTargets) {
      await searchInput.fill(target.query);
      const optionBtn = page.locator(`#tree-search-option-${target.id} button`);
      await expect(optionBtn).toBeVisible();

      const searchMetrics = await optionBtn.evaluate((el) => {
        const nameEl = el.querySelector<HTMLElement>('.tree-search__option-name');
        const altEl = el.querySelector<HTMLElement>('.tree-search__option-alt');
        return {
          nameScrollW: nameEl?.scrollWidth ?? 0,
          nameClientW: nameEl?.clientWidth ?? 0,
          altScrollW: altEl?.scrollWidth ?? 0,
          altClientW: altEl?.clientWidth ?? 0,
        };
      });
      expect(searchMetrics.nameScrollW).toBeLessThanOrEqual(searchMetrics.nameClientW + 2);
      if (target.altName) {
        expect(searchMetrics.altScrollW).toBeLessThanOrEqual(searchMetrics.altClientW + 2);
      }

      // Click search option to open Detail Drawer
      await optionBtn.click({ timeout: 5000 });
      const drawer = page.getByTestId('member-detail-drawer');
      await expect(drawer).toBeVisible();
      await expect(drawer.locator('.tree-drawer__name')).toHaveText(target.name);

      const drawerMetrics = await drawer.evaluate((el) => {
        const nameEl = el.querySelector<HTMLElement>('.tree-drawer__name');
        const altEl = el.querySelector<HTMLElement>('.tree-drawer__alt-name');
        const proseTexts = Array.from(el.querySelectorAll<HTMLElement>('.tree-drawer__prose')).map(
          (p) => p.textContent?.trim() ?? '',
        );
        return {
          nameScrollW: nameEl?.scrollWidth ?? 0,
          nameClientW: nameEl?.clientWidth ?? 0,
          altText: altEl?.textContent?.trim() ?? '',
          altScrollW: altEl?.scrollWidth ?? 0,
          altClientW: altEl?.clientWidth ?? 0,
          proseTexts,
        };
      });

      expect(drawerMetrics.nameScrollW).toBeLessThanOrEqual(drawerMetrics.nameClientW + 2);
      if (target.altName) {
        expect(drawerMetrics.altText).toBe(target.altName);
        expect(drawerMetrics.altScrollW).toBeLessThanOrEqual(drawerMetrics.altClientW + 2);
      }
      // Ensure raw CSV punctuation artifacts like "," or "],[" never leak into bio/note prose
      for (const prose of drawerMetrics.proseTexts) {
        expect(prose).not.toBe(',');
        expect(prose).not.toBe('],[');
      }
    }

    // 3. Showcase Mode (Plan A) check: default flow (branches, memorial, cultural) + optional portrait slides
    await page.getByRole('button', { name: '關閉成員詳情面板' }).click();
    await page.locator('.app-topbar__nav button', { hasText: '聚會展演' }).click();
    const showcase = page.locator('.showcase-root');
    await expect(showcase).toBeVisible();

    // 3a. Default flow has NO member portrait close-up slides (人像特寫 aria-pressed="false")
    const portraitToggleBtn = page.locator('.showcase-controls button', { hasText: '人像特寫' });
    await expect(portraitToggleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.showcase-pill-btn', { hasText: '世代故事' })).toHaveCount(0);

    // 3b. Click through 六大支系 (6 branches) & verify zero text clipping
    await page.locator('.showcase-pill-btn', { hasText: '六大支系' }).click();
    const expectedBranches = [
      '潘進財支系',
      '潘春花支系',
      '黃榮造陳美女支系',
      '潘春桃支系',
      '潘春菊支系',
      '潘春蓮支系',
    ];
    const seenBranches: string[] = [];
    const seenShowcaseAllText: string[] = [];

    for (let i = 0; i < expectedBranches.length; i += 1) {
      await expect(showcase).toHaveAttribute('data-slide-type', 'branch');
      const branchAudit = await page.evaluate(() => {
        const titleEl = document.querySelector<HTMLElement>('.showcase-branch__title');
        const textSelectors = [
          '.showcase-branch__title',
          '.showcase-founder-card__name',
          '.showcase-unit-card__primary',
          '.showcase-gen3-item__name',
          '.showcase-gen4-chip',
          '.showcase-person-alt',
        ];
        const clipped: Array<{ text: string; scrollW: number; clientW: number }> = [];
        for (const sel of textSelectors) {
          for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
            if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
              clipped.push({
                text: el.textContent?.trim() ?? '',
                scrollW: el.scrollWidth,
                clientW: el.clientWidth,
              });
            }
          }
        }
        return {
          title: titleEl?.textContent?.trim() ?? '',
          fullText: document.querySelector('.showcase-slide--branch')?.textContent ?? '',
          clipped,
        };
      });
      seenBranches.push(branchAudit.title);
      seenShowcaseAllText.push(branchAudit.fullText);
      expect(
        branchAudit.clipped,
        `Branch slide ${branchAudit.title} has clipped text: ${JSON.stringify(branchAudit.clipped)}`,
      ).toEqual([]);
      await page.getByRole('button', { name: '下一頁' }).click();
    }
    expect(seenBranches).toEqual(expectedBranches);

    // 3c. Next slide is 追思牆 (memorial, 13 deceased members)
    await expect(showcase).toHaveAttribute('data-slide-type', 'memorial');
    const memorialAudit = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll<HTMLElement>('.showcase-memorial-card'));
      const clipped: Array<{ text: string; scrollW: number; clientW: number }> = [];
      for (const sel of [
        '.showcase-memorial-card__name',
        '.showcase-memorial-card__alt',
        '.showcase-memorial-card__bio',
      ]) {
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
          if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
            clipped.push({
              text: el.textContent?.trim() ?? '',
              scrollW: el.scrollWidth,
              clientW: el.clientWidth,
            });
          }
        }
      }
      return {
        cardCount: cards.length,
        fullText: document.querySelector('.showcase-slide--memorial')?.textContent ?? '',
        clipped,
      };
    });
    expect(memorialAudit.cardCount).toBe(13);
    expect(
      memorialAudit.clipped,
      `Memorial slide has clipped text: ${JSON.stringify(memorialAudit.clipped)}`,
    ).toEqual([]);
    seenShowcaseAllText.push(memorialAudit.fullText);

    // 3d. Next slide is 文化印記 (cultural: 9 bilingual altName + long/rare-Hanzi names)
    await page.getByRole('button', { name: '下一頁' }).click();
    await expect(showcase).toHaveAttribute('data-slide-type', 'cultural');
    const culturalAudit = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll<HTMLElement>('.showcase-cultural-card'));
      const altCount = document.querySelectorAll('.showcase-cultural-card__alt').length;
      const clipped: Array<{ text: string; scrollW: number; clientW: number }> = [];
      for (const sel of ['.showcase-cultural-card__name', '.showcase-cultural-card__alt']) {
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
          if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2) {
            clipped.push({
              text: el.textContent?.trim() ?? '',
              scrollW: el.scrollWidth,
              clientW: el.clientWidth,
            });
          }
        }
      }
      return {
        cardCount: cards.length,
        altCount,
        fullText: document.querySelector('.showcase-slide--cultural')?.textContent ?? '',
        clipped,
      };
    });
    expect(culturalAudit.altCount).toBe(9);
    expect(culturalAudit.cardCount).toBeGreaterThanOrEqual(9);
    expect(
      culturalAudit.clipped,
      `Cultural slide has clipped text: ${JSON.stringify(culturalAudit.clipped)}`,
    ).toEqual([]);
    seenShowcaseAllText.push(culturalAudit.fullText);

    const combinedShowcaseText = seenShowcaseAllText.join('\n');
    for (const targetName of [
      '佬祖.魯魯安.達拉拔丹',
      '朴給荲安·伐夫勒安',
      '涂憲政',
      'Lavakau pakedavai',
      '王明賢',
      'Paqerilas vencilj',
      '潘㨗明',
    ]) {
      expect(
        culturalAudit.fullText,
        `Cultural slide missing ${targetName}`,
      ).toContain(targetName);
      expect(combinedShowcaseText).toContain(targetName);
    }

    // 3e. Toggle 人像特寫 ON -> verify member slides render cleanly with zero clipping
    await portraitToggleBtn.click();
    await expect(portraitToggleBtn).toHaveAttribute('aria-pressed', 'true');
    const storyPill = page.locator('.showcase-pill-btn', { hasText: '世代故事' });
    await expect(storyPill).toBeVisible();
    await storyPill.click();

    const seenShowcaseNames = new Set<string>();
    for (let step = 0; step < 16; step += 1) {
      const slideCheck = await page.evaluate(() => {
        const root = document.querySelector('.showcase-root');
        if (root?.getAttribute('data-slide-type') !== 'member') {
          return null;
        }
        const nameEl = document.querySelector<HTMLElement>('.showcase-member__name');
        const altEl = document.querySelector<HTMLElement>('.showcase-member__alt-name');
        const bioEl = document.querySelector<HTMLElement>('.showcase-member__bio');
        return {
          name: nameEl?.textContent?.trim() ?? '',
          nameScrollW: nameEl?.scrollWidth ?? 0,
          nameClientW: nameEl?.clientWidth ?? 0,
          altScrollW: altEl?.scrollWidth ?? 0,
          altClientW: altEl?.clientWidth ?? 0,
          bio: bioEl?.textContent?.trim() ?? '',
        };
      });
      if (!slideCheck) break;
      seenShowcaseNames.add(slideCheck.name);
      expect(
        slideCheck.nameScrollW,
        `Showcase name clipped for ${slideCheck.name}`,
      ).toBeLessThanOrEqual(slideCheck.nameClientW + 2);
      if (slideCheck.altClientW > 0) {
        expect(slideCheck.altScrollW).toBeLessThanOrEqual(slideCheck.altClientW + 2);
      }
      expect(slideCheck.bio).not.toBe(',');
      expect(slideCheck.bio).not.toBe('],[');
      await page.getByRole('button', { name: '下一頁' }).click();
    }
    // Verify curated showcase includes representative long/bilingual/rare-hanzi members
    expect(seenShowcaseNames.size).toBeGreaterThanOrEqual(8);
  });

  test('Audit #6: Dual-Device RWD (1920x1080 & 390x844), Projector Legibility & Screenshots', async ({
    page,
  }) => {
    // ===== Desktop / 16:9 Projector (1920x1080) =====
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForAppReady(page);

    // 1. Tree - Paper 1920x1080
    await setTheme(page, 'paper');
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '1920x1080 tree paper');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'tree-paper-1920x1080.png'),
    });

    // 2. Tree - Projection 1920x1080
    await setTheme(page, 'projection');
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '1920x1080 tree projection');

    const projCardFontSize = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('.tree-card__name');
      return el ? parseFloat(window.getComputedStyle(el).fontSize) : 0;
    });
    expect(
      projCardFontSize,
      `Projection mode card name font-size (${projCardFontSize}px) must be >= 20px`,
    ).toBeGreaterThanOrEqual(20);

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'tree-projection-1920x1080.png'),
    });

    // 3. Showcase - Projection 1920x1080 (Welcome + Branch Panorama + Ambient Mode + Optional Story)
    await page.locator('.app-topbar__nav button', { hasText: '聚會展演' }).click();
    await expect(page.locator('.showcase-root')).toBeVisible();
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '1920x1080 showcase welcome projection');

    const heroFontSize = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('.showcase-welcome__title');
      return el ? parseFloat(window.getComputedStyle(el).fontSize) : 0;
    });
    expect(heroFontSize).toBeGreaterThanOrEqual(36);

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'showcase-projection-1920x1080.png'),
    });

    // Switch to Branch Panorama slide (潘進財支系)
    await page.locator('.showcase-pill-btn', { hasText: '六大支系' }).click();
    await expect(page.locator('.showcase-slide--branch')).toBeVisible();
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '1920x1080 showcase branch projection');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'showcase-branch-1920x1080.png'),
    });

    // Toggle Ambient Mode (餐敘輪播) ON -> verify minimal corner pill & zero overflow
    await page.locator('.showcase-controls button', { hasText: '餐敘輪播' }).click();
    await expect(page.locator('.showcase-root')).toHaveAttribute('data-ambient-mode', 'true');
    await expect(page.locator('.showcase-controls__ambient-bar')).toBeVisible();
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '1920x1080 showcase ambient projection');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'showcase-ambient-1920x1080.png'),
    });
    await page.getByRole('button', { name: '結束餐敘輪播模式' }).click();
    await expect(page.locator('.showcase-root')).toHaveAttribute('data-ambient-mode', 'false');

    // Toggle 人像特寫 ON and verify Generation Story slide
    await page.locator('.showcase-controls button', { hasText: '人像特寫' }).click();
    await expect(page.locator('.showcase-slide--member')).toBeVisible();
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '1920x1080 showcase story projection');

    const storyMetrics = await page.evaluate(() => {
      const nameEl = document.querySelector<HTMLElement>('.showcase-member__name');
      const bioEl = document.querySelector<HTMLElement>('.showcase-member__bio');
      return {
        nameSize: nameEl ? parseFloat(window.getComputedStyle(nameEl).fontSize) : 0,
        bioSize: bioEl ? parseFloat(window.getComputedStyle(bioEl).fontSize) : 0,
      };
    });
    expect(storyMetrics.nameSize).toBeGreaterThanOrEqual(32);
    expect(storyMetrics.bioSize).toBeGreaterThanOrEqual(18);

    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'showcase-story-1920x1080.png'),
    });

    // Exit showcase -> Admin Paper 1920x1080
    await page.getByRole('button', { name: '返回互動族譜' }).click();
    await setTheme(page, 'paper');
    await page.locator('.app-topbar__nav button', { hasText: '維護與備份' }).click();
    await expect(page.locator('.admin-portal')).toBeVisible();
    await page.waitForTimeout(250);
    await assertNoHorizontalPageOverflow(page, '1920x1080 admin helper paper');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'admin-paper-1920x1080.png'),
    });

    // Also verify no overflow on Admin Health & Guide tabs in projection too
    await page.getByRole('tab', { name: /資料健檢與永續備份/ }).click();
    await assertNoHorizontalPageOverflow(page, '1920x1080 admin health paper');
    await page.getByRole('tab', { name: /家族更新教學/ }).click();
    await assertNoHorizontalPageOverflow(page, '1920x1080 admin guide paper');

    await setTheme(page, 'projection');
    await assertNoHorizontalPageOverflow(page, '1920x1080 admin guide projection');

    // ===== Mobile (390x844) =====
    await page.setViewportSize({ width: 390, height: 844 });
    await setTheme(page, 'paper');

    // 4. Tree - Mobile 390x844
    await page.locator('.app-topbar__nav button', { hasText: '互動族譜' }).click();
    await waitForAppReady(page);
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '390x844 tree paper');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'tree-mobile-390x844.png'),
    });

    // Check Tree mobile in projection mode too
    await setTheme(page, 'projection');
    await assertNoHorizontalPageOverflow(page, '390x844 tree projection');

    // 5. Showcase - Mobile 390x844 (Welcome + Branch Panorama)
    await page.locator('.app-topbar__nav button', { hasText: '聚會展演' }).click();
    await expect(page.locator('.showcase-root')).toBeVisible();
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '390x844 showcase welcome projection');
    await page.locator('.showcase-pill-btn', { hasText: '六大支系' }).click();
    await expect(page.locator('.showcase-slide--branch')).toBeVisible();
    await page.waitForTimeout(300);
    await assertNoHorizontalPageOverflow(page, '390x844 showcase branch projection');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'showcase-mobile-390x844.png'),
    });

    // 6. Admin - Mobile 390x844
    await page.getByRole('button', { name: '返回互動族譜' }).click();
    await setTheme(page, 'paper');
    await page.locator('.app-topbar__nav button', { hasText: '維護與備份' }).click();
    await expect(page.locator('.admin-portal')).toBeVisible();
    await page.waitForTimeout(250);
    await assertNoHorizontalPageOverflow(page, '390x844 admin helper paper');
    await page.screenshot({
      path: resolve(SCREENSHOT_DIR, 'admin-mobile-390x844.png'),
    });

    await page.getByRole('tab', { name: /資料健檢與永續備份/ }).click();
    await assertNoHorizontalPageOverflow(page, '390x844 admin health paper');
    await page.getByRole('tab', { name: /家族更新教學/ }).click();
    await assertNoHorizontalPageOverflow(page, '390x844 admin guide paper');
  });

  test('Audit #7: Accessibility, IME Composition Guard, Showcase Auto-Pause & 44x44px Touch Targets', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForAppReady(page);

    // 1. IME Composition Guard on #tree-member-search
    const searchInput = page.locator('#tree-member-search');
    await searchInput.click();
    await searchInput.fill('潘㨗明');
    await expect(page.locator('#tree-search-option-P005')).toBeVisible();

    // Simulate CJK IME compositionstart + Enter while composing (isComposing: true / keyCode: 229)
    await searchInput.evaluate((input) => {
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '潘' }));
      const kd = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
        isComposing: true,
      });
      Object.defineProperty(kd, 'keyCode', { value: 229 });
      input.dispatchEvent(kd);
    });

    // Drawer MUST NOT open during IME composition!
    await expect(page.getByTestId('member-detail-drawer')).toHaveCount(0);

    // Finish composition, then press real Enter -> Drawer MUST open for 潘㨗明
    await searchInput.evaluate((input) => {
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '潘㨗明' }));
    });
    await searchInput.press('Enter');
    await expect(page.getByTestId('member-detail-drawer')).toBeVisible();
    await expect(page.getByTestId('member-detail-drawer').locator('.tree-drawer__name')).toHaveText(
      '潘㨗明',
    );
    await page.getByRole('button', { name: '關閉成員詳情面板' }).click();

    // 2. Touch target audit (>= 44x44px) on Desktop Tree
    await assertButtonsMeetTouchTarget(page, '.app-topbar button', 'Desktop Topbar');
    await assertButtonsMeetTouchTarget(page, '.tree-toolbar button', 'Desktop Tree Toolbar');
    await assertButtonsMeetTouchTarget(page, '.tree-controls button', 'Desktop Tree Controls');

    // 3. Showcase Auto-Pause (Hover, Focus-Within, Reduced-Motion) + Touch Targets
    await page.locator('.app-topbar__nav button', { hasText: '聚會展演' }).click();
    const showcase = page.locator('.showcase-root');
    await expect(showcase).toBeVisible();

    await assertButtonsMeetTouchTarget(
      page,
      '.showcase-controls button',
      'Desktop Showcase Controls',
    );

    // 3a. Hover auto-pause
    await showcase.hover({ position: { x: 400, y: 300 } });
    await expect(showcase).toHaveAttribute('data-showcase-paused', 'true');
    await expect(showcase).toHaveAttribute('data-pause-reason', 'hover');

    // 3b. Leave hover & verify focus-within auto-pause
    await showcase.evaluate((el) => {
      el.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
    });
    await page.keyboard.press('Tab');
    await expect(showcase).toHaveAttribute('data-showcase-paused', 'true');
    await expect(showcase).toHaveAttribute('data-pause-reason', 'focus');

    // 3c. Reduced motion auto-pause
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(showcase).toHaveAttribute('data-showcase-paused', 'true');
    await expect(showcase).toHaveAttribute('data-pause-reason', 'reduced-motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 3d. Ambient mode (餐敘輪播) MUST NOT pause on hover
    await page.locator('.showcase-controls button', { hasText: '餐敘輪播' }).click();
    await expect(showcase).toHaveAttribute('data-ambient-mode', 'true');
    await showcase.hover({ position: { x: 400, y: 300 } });
    await expect(showcase).toHaveAttribute('data-showcase-paused', 'false');
    await expect(showcase).toHaveAttribute('data-pause-reason', 'playing');
    await assertButtonsMeetTouchTarget(
      page,
      '.showcase-controls button',
      'Desktop Showcase Ambient Controls',
    );
    await page.getByRole('button', { name: '結束餐敘輪播模式' }).click();
    await expect(showcase).toHaveAttribute('data-ambient-mode', 'false');

    // 4. Admin touch targets (Desktop & Mobile)
    await page.getByRole('button', { name: '返回互動族譜' }).click();
    await page.locator('.app-topbar__nav button', { hasText: '維護與備份' }).click();
    await assertButtonsMeetTouchTarget(page, '.admin-tablist button', 'Desktop Admin Tabs');
    await assertButtonsMeetTouchTarget(page, '.admin-btn', 'Desktop Admin Buttons');

    // Mobile 390x844 touch targets check
    await page.setViewportSize({ width: 390, height: 844 });
    await assertButtonsMeetTouchTarget(page, '.app-topbar button', 'Mobile Topbar');
    await assertButtonsMeetTouchTarget(page, '.admin-tablist button', 'Mobile Admin Tabs');
    await page.locator('.app-topbar__nav button', { hasText: '互動族譜' }).click();
    await waitForAppReady(page);
    await assertButtonsMeetTouchTarget(page, '.tree-toolbar button', 'Mobile Tree Toolbar');
    await assertButtonsMeetTouchTarget(page, '.tree-controls button', 'Mobile Tree Controls');
  });
});
