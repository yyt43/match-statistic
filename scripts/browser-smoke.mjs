import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import * as XLSX from 'xlsx';
import { findBrowser } from './browserPath.mjs';

const root = resolve(import.meta.dirname, '..');
const appPort = 4173;
const appUrl = `http://127.0.0.1:${appPort}/`;
const browserPath = findBrowser();
const desktopViewport = { width: 1280, height: 900 };
const setupSections = { format: 'Format', players: 'Players', data: 'Prepare' };
const runningSections = { matches: 'Matches', ranking: 'Ranking', settings: 'Manage', exports: 'Export' };

if (!browserPath) {
  console.log('Browser smoke test skipped: set BROWSER_PATH to Chrome or Edge.');
  process.exit(0);
}

if (!existsSync(join(root, 'dist', 'index.html'))) {
  throw new Error('dist/index.html not found. Run npm run build first.');
}

const browserDataDir = mkdtempSync(join(tmpdir(), 'match-statistic-smoke-'));
const rosterFile = join(browserDataDir, 'roster.xlsx');
const rosterWorkbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  rosterWorkbook,
  XLSX.utils.aoa_to_sheet([
    ['游戏昵称', '选手编号', 'UID', 'QQ'],
    ['Alice', 'A01', '810000001', '81000001'],
    ['Bob', 'A02', '810000002', '81000002'],
    ['Charlie', 'A03', '810000003', '81000003'],
    ['Diana', 'A04', '810000004', '81000004'],
  ]),
  '小组01'
);
writeFileSync(
  rosterFile,
  XLSX.write(rosterWorkbook, { type: 'buffer', bookType: 'xlsx' })
);
const server = spawn(process.execPath, [
  join(root, 'node_modules', 'vite', 'bin', 'vite.js'),
  'preview',
  '--host',
  '127.0.0.1',
  '--port',
  String(appPort),
  '--strictPort',
], {
  cwd: root,
  stdio: 'inherit',
});

let browser;
try {
  await waitForPreview(server);

  browser = await chromium.launch({
    executablePath: browserPath,
    headless: true,
    args: [
      '--disable-gpu',
      '--disable-gpu-compositing',
      '--disable-software-rasterizer',
      '--no-sandbox',
      '--disable-dev-shm-usage',
    ],
  });
  const context = await browser.newContext({ viewport: desktopViewport });
  const page = await context.newPage();
  await preparePage(page);
  await openSetup(page);
  await assertResponsiveLayouts(page, setupSections, 'format', ['format', 'players', 'data']);
  await importRosterProfiles(page);
  await waitForRosterValues(page, ['Alice', '810000001', '81000001']);
  if (
    await page.getByText('Leaderboard', { exact: true }).count() > 0
    || await page.getByText('Match list', { exact: true }).count() > 0
  ) {
    throw new Error('The pre-start screen still renders ranking or match-table content.');
  }
  const format = workspacePanel(page, 'format');
  const formatManagement = format.getByRole('heading', { name: 'Format', exact: true });
  const playerManagement = workspacePanel(page, 'players').getByRole('heading', { name: 'Players', exact: true });
  const eventManagement = workspacePanel(page, 'data').getByRole('heading', { name: 'Start preparation', exact: true });
  await formatManagement.waitFor({ state: 'visible' });
  await playerManagement.waitFor({ state: 'visible' });
  await eventManagement.waitFor({ state: 'visible' });
  const [formatBox, playerBox] = await Promise.all([
    formatManagement.boundingBox(),
    playerManagement.boundingBox(),
  ]);
  if (!formatBox || !playerBox) {
    throw new Error('A management heading disappeared after roster import.');
  }
  if (playerBox.y - formatBox.y > 60) {
    throw new Error('Management headings have an excessive gap after roster import.');
  }
  const firstPlayerBox = await workspacePanel(page, 'players')
    .locator('input')
    .evaluateAll(inputs => {
      const input = inputs.find(element => element.value === 'Alice');
      if (!input) return null;
      const rect = input.getBoundingClientRect();
      return { top: rect.top, bottom: rect.bottom };
    });
  if (!firstPlayerBox || firstPlayerBox.top < playerBox.y + playerBox.height) {
    throw new Error('Player rows are not positioned below the player management heading.');
  }
  const settingsScrollerHeight = await page
    .getByTestId('player-management-scroll')
    .first()
    .evaluate(scroller => scroller.clientHeight);
  if (settingsScrollerHeight < 180) {
    throw new Error(`Player list area is too short: ${settingsScrollerHeight}px`);
  }
  const startAllGroupsButton = workspacePanel(page, 'data').getByRole('button', { name: 'Start all groups', exact: true });
  const startButtonInScroller = await startAllGroupsButton.evaluate(button =>
    Boolean(button.closest('.overflow-y-auto.p-4.space-y-4'))
  );
  if (startButtonInScroller) {
    throw new Error('The start button is still inside the scrolling settings area.');
  }

  await format.getByRole('button', { name: 'BO3', exact: true }).click();
  const applyCurrent = format.getByRole('button', { name: 'Apply to this group' });
  const applyAll = format.getByRole('button', { name: 'Apply to all groups' });
  await applyCurrent.waitFor({ state: 'visible' });
  await applyAll.waitFor({ state: 'visible' });
  await applyCurrent.click();

  await startEvent(page, 'click');
  await waitForText(page, 'Round 1 match list');
  if (await page.getByRole('button', { name: /^Groups/ }).count() > 0) {
    throw new Error('Group management is still visible after the event starts.');
  }
  await page.getByRole('button', { name: /^Round 1/ }).waitFor();
  await waitForText(page, 'W = Win');

  await assertResponsiveLayouts(page, runningSections, 'matches', ['ranking', 'matches', 'settings']);
  await workspacePanel(page, 'ranking').getByRole('heading', { name: 'Leaderboard', exact: true }).waitFor();
  await workspacePanel(page, 'matches').getByText('Round 1 match list', { exact: true }).waitFor();
  await workspacePanel(page, 'settings').getByRole('heading', { name: 'Tournament settings', exact: true }).waitFor();

  const importResultsButton = page.getByRole('button', { name: 'Import results' });
  const quickScoreButton = page.getByRole('button', { name: 'Quick score entry' });
  for (const button of [importResultsButton, quickScoreButton]) {
    const isInsideScroller = await button.evaluate(element =>
      Boolean(element.closest('.overflow-y-auto.p-4.space-y-4'))
    );
    if (isInsideScroller) {
      throw new Error('A match action button is still inside the scrolling settings area.');
    }
  }

  await importResultsButton.click();
  await waitForText(page, 'Import and verify match results');
  const importResultDialog = page.getByRole('dialog').filter({ hasText: 'Import and verify match results' });
  await importResultDialog.getByRole('button', { name: 'Close' }).click();

  await quickScoreButton.click();
  await waitForText(page, 'Quick score entry');
  await waitForText(page, '1 groups');
  const quickScoreDialog = page.getByRole('dialog').filter({ hasText: 'Quick score entry' });
  const [left20, left21, right20, right21] = await Promise.all([
    quickScoreDialog.getByRole('button', { name: /^Left 2-0/ }).boundingBox(),
    quickScoreDialog.getByRole('button', { name: /^Left 2-1/ }).boundingBox(),
    quickScoreDialog.getByRole('button', { name: /^Right 2-0/ }).boundingBox(),
    quickScoreDialog.getByRole('button', { name: /^Right 2-1/ }).boundingBox(),
  ]);
  if (!left20 || !left21 || !right20 || !right21) {
    throw new Error('Detailed result options are missing for BO3.');
  }
  if (Math.abs(left20.x - left21.x) > 1 || Math.abs(right20.x - right21.x) > 1) {
    throw new Error('Win options are not grouped into their matching side columns.');
  }
  if (left20.x >= right20.x || left21.x >= right21.x) {
    throw new Error('Left-win options must stay left of right-win options.');
  }
  await page.keyboard.press('3');
  await waitForText(page, '1 pending');
  await waitForText(page, 'Left win 2-1');
  // 精确匹配底部的 Close 按钮：图标按钮另有独立 aria-label（Dismiss quick score entry），
  // 这里用 exact 防止再出现同名可访问名时触发 strict mode violation。
  await quickScoreDialog.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Clear round 1 results' }).click();
  const undoDialog = page.getByRole('dialog').filter({ hasText: 'Confirm undo' });
  await undoDialog.getByRole('button', { name: 'Undo now' }).click();
  await waitForText(page, 'Round 1 match list');
  if (await page.getByText('Tournament has not started yet').count() > 0) {
    throw new Error('Undoing round one removed the match list or ranking workspace.');
  }
  await waitForText(page, 'Pending');

  await page.getByRole('button', { name: 'Storage health' }).click();
  await waitForText(page, 'Storage health');
  const healthDialog = page.getByRole('dialog').filter({ hasText: 'Storage health' });
  // 存储健康时不再允许无意义的重写（只有损坏或镜像漂移才启用），因此这里断言具体的检查项：
  // 结构校验、主/备记录、版本一致、镜像一致，以及“无需重写”的提示。
  // 注意：此时还没有任何快照，level 会是 “Needs attention”，这是预期行为，不是错误。
  await healthDialog.getByText('Structure and field validation passed.').waitFor();
  await healthDialog.getByText('Valid primary record found in indexeddb-main.').waitFor();
  await healthDialog.getByText('Valid backup record found in indexeddb-backup.').waitFor();
  await healthDialog.getByText('All stored records use the current version.').waitFor();
  const rewriteButton = healthDialog.getByRole('button', { name: 'Rewrite storage' });
  if (await rewriteButton.isEnabled()) {
    throw new Error('Rewrite storage should be disabled when no repair is recommended.');
  }
  await healthDialog.getByText('Nothing needs rewriting').waitFor();
  await healthDialog.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Export Excel' }).click();
  await page.getByRole('button', { name: 'Match table' }).click();
  await page.getByRole('button', { name: 'Download Excel' }).click();
  const excel = await readCapturedBlob(page, 0);
  if (
    excel.size === 0
    || !excel.fileName.endsWith('.xlsx')
    || !excel.signature.startsWith('504b0304')
  ) {
    throw new Error(`Excel export produced an invalid file: ${JSON.stringify(excel)}`);
  }
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: 'Export image' }).click();
  await page.getByRole('button', { name: 'Match table' }).click();
  await page.getByRole('button', { name: 'Download image' }).click();
  const image = await readCapturedBlob(page, 1);
  if (image.size === 0 || !image.fileName.endsWith('.png') || image.signature !== '89504e470d0a1a0a') {
    throw new Error(`Image export produced an invalid file: ${JSON.stringify(image)}`);
  }
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.reload({ waitUntil: 'networkidle' });
  await waitForText(page, 'Round 1 match list');

  const undoButton = page.getByTitle('Undo last action');
  if (await undoButton.isDisabled()) {
    throw new Error('Persistent history was not restored after reload.');
  }
  await page.getByRole('button', { name: 'Operation history' }).click();
  const historyDialog = page.getByRole('dialog').filter({ hasText: 'Operation history' });
  await historyDialog.getByRole('button', { name: 'Restore before' }).first().waitFor();
  await historyDialog.getByRole('button', { name: 'Close' }).click();

  const indexedDbReady = await page.evaluate(() => new Promise(resolve => {
    const request = indexedDB.open('match-statistic-storage');
    request.onsuccess = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('key-value')) {
        resolve(false);
        return;
      }
      const transaction = database.transaction('key-value', 'readonly');
      const get = transaction.objectStore('key-value').get('swiss_tournament_data');
      get.onsuccess = () => resolve(Boolean(get.result));
      get.onerror = () => resolve(false);
    };
    request.onerror = () => resolve(false);
  }));

  if (!indexedDbReady) {
    throw new Error('IndexedDB did not receive the tournament snapshot.');
  }

  const secondPage = await context.newPage();
  await secondPage.addInitScript(() => localStorage.setItem('tournament-onboarding-v1', '1'));
  await secondPage.goto(`${appUrl}#/workspace`, { waitUntil: 'networkidle' });
  await waitForText(secondPage, 'This tab is read-only');
  await secondPage.close();

  await page.getByTitle('Help & instructions').click();
  const help = page.getByRole('dialog').filter({ has: page.locator('a[href="mailto:2845850691@qq.com"]') });
  await help.waitFor();
  assert.match(await help.locator('a[href="mailto:2845850691@qq.com"]').innerText(), /Developer email/);
  await help.getByRole('heading', { name: 'Keyboard shortcuts' }).waitFor();
  await help.getByText('Ctrl/Cmd + Shift + S', { exact: true }).waitFor();
  await help.getByText('Quick score entry dialog (only while open)').waitFor();
  assert.equal(await help.locator('a[href$="/shortcuts"]').count(), 0);
  await page.keyboard.press('Escape');
  await help.waitFor({ state: 'hidden' });
  assert.equal(new URL(page.url()).hash, '#/workspace');
  await page.getByTitle('Switch to Chinese').click();
  await workspacePanel(page, 'matches').getByRole('heading', { name: '第 1 轮对阵表', exact: true }).waitFor();

  for (const viewport of [{ width: 320, height: 700 }, { width: 390, height: 844 }]) {
    await runTouchWorkspaceSmoke(browser, viewport);
  }

  await runSetupPageSmoke(browser);
  await runDoubleEliminationSmoke(browser);
  await runCustomBracketSmoke(browser);

  console.log('Browser smoke test passed: entry and multi-stage setup, desktop and tablet layouts, 320px and 390px touch navigation, roster import, start event, scoring, JSON/Excel/PNG exports, persistence, tab lock, language switching.');
} finally {
  await browser?.close();
  server.kill();
  await waitForExit(server);
  try {
    rmSync(browserDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // Browser profiles can remain briefly locked on Windows after process exit.
  }
}

async function preparePage(page) {
  page.on('pageerror', error => console.error('[browser error]', error.message));
  page.on('console', message => {
    if (message.type() === 'error') console.error('[browser console]', message.text());
  });
  await page.addInitScript(() => {
    localStorage.setItem('tournament-onboarding-v1', '1');
    window.__capturedDownloads = [];
    // CSP 收紧到 connect-src 'self' 后，页面内不能再 fetch(blob:)。
    // 在创建 blob URL 时就把 Blob 本身存进 Map，后续直接用 blob.arrayBuffer() 读字节。
    window.__capturedBlobs = new Map();
    const originalCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = function (object) {
      const url = originalCreateObjectURL.call(URL, object);
      try {
        if (object instanceof Blob) window.__capturedBlobs.set(url, object);
      } catch {
        // 非 Blob 参数保持原生行为。
      }
      return url;
    };
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download && this.href.startsWith('blob:')) {
        window.__capturedDownloads.push({ name: this.download, href: this.href });
        return;
      }
      originalClick.call(this);
    };
  });
}

async function openSetup(page, activate = 'click') {
  await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
  await page.getByTitle('Switch to English')[activate]();
  await page.getByRole('heading', { name: 'Poetic · Tournament Results System', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Open setup' }).first()[activate]();
  await workspacePanel(page, 'format').getByRole('heading', { name: 'Format', exact: true }).waitFor();
}

function workspacePanel(page, section) {
  return page.locator('#workspace-' + section);
}

function workspaceNavigation(page) {
  return page.getByRole('navigation', { name: 'Workspace sections', exact: true });
}

async function importRosterProfiles(page) {
  await workspacePanel(page, 'data').locator('input[type="file"][accept=".xlsx,.xls,.csv"]').setInputFiles(rosterFile);
  await waitForText(page, 'Imported 4 player profiles across 1 group.');
}

async function waitForRosterValues(page, values) {
  await page.waitForFunction(expected => {
    const values = Array.from(document.querySelectorAll('#workspace-players input'), input => input.value);
    return expected.every(value => values.includes(value));
  }, values);
}

async function startEvent(page, activate) {
  await workspacePanel(page, 'data').getByRole('button', { name: 'Start all groups', exact: true })[activate]();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Confirm tournament information' });
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /\bBO3\b/, 'The applied BO3 format is missing from start confirmation');
  await dialog.getByRole('button', { name: 'Confirm and start', exact: true })[activate]();
  await workspacePanel(page, 'matches').getByText('Round 1 match list', { exact: true }).waitFor();
}

async function assertResponsiveLayouts(page, sections, active, columns) {
  for (const width of [768, 1279]) {
    await page.setViewportSize({ width, height: 1024 });
    await assertCompactWorkspace(page, sections, active);
  }

  await page.setViewportSize(desktopViewport);
  assert.equal(await workspaceNavigation(page).count(), 0, '1280px: bottom navigation is still visible');
  assert.equal(await page.getByRole('tablist', { name: 'Tournament workspace', exact: true }).count(), 0);
  const boxes = [];
  for (const section of columns) {
    const panel = workspacePanel(page, section);
    await panel.waitFor();
    const box = await panel.boundingBox();
    assert.ok(box, '1280px: workspace-' + section + ' has no visible bounds');
    boxes.push(box);
  }
  assert.ok(boxes.every(box => Math.abs(box.y - boxes[0].y) <= 1), '1280px: workspace panels do not share a row');
  for (let i = 1; i < boxes.length; i++) {
    assert.ok(boxes[i - 1].x + boxes[i - 1].width <= boxes[i].x + 1, '1280px: workspace panels overlap or are out of order');
  }
  await assertNoHorizontalOverflow(page, 'desktop workspace');
}

async function assertCompactWorkspace(page, sections, active) {
  const { width, height } = page.viewportSize();
  const context = width + 'px workspace/' + active;
  const nav = workspaceNavigation(page);
  await nav.waitFor();
  assert.equal(await nav.count(), 1, context + ': expected one visible Workspace sections navigation');
  assert.equal(await page.getByRole('tablist', { name: 'Tournament workspace', exact: true }).count(), 0,
    context + ': the old workspace tabs are still visible');

  const navBox = await nav.boundingBox();
  assert.ok(navBox && Math.abs(navBox.y + navBox.height - height) <= 1,
    context + ': workspace navigation is not at the bottom of the viewport');
  const targets = await nav.getByRole('button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-controls')));
  assert.deepEqual(targets, Object.keys(sections).map(section => 'workspace-' + section), context + ': navigation targets');
  assert.equal(await nav.locator('button[aria-current="true"]').count(), 1, context + ': expected exactly one current button');

  for (const [section, label] of Object.entries(sections)) {
    const button = nav.getByRole('button', { name: label, exact: true });
    const current = await button.getAttribute('aria-current');
    const selected = section === active;
    assert.ok(selected ? current === 'true' : current === null || current === 'false',
      context + ': unexpected aria-current for ' + label + ': ' + current);
    const box = await button.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44 && box.x >= -1 && box.x + box.width <= width + 1,
      context + ': touch target is too small or outside the viewport: ' + label);
    const panel = workspacePanel(page, section);
    assert.equal(await panel.count(), 1, context + ': expected one workspace-' + section + ' panel');
    await panel.waitFor({ state: selected ? 'visible' : 'hidden' });
  }
  await assertNoHorizontalOverflow(page, context);
}

async function assertNoHorizontalOverflow(page, context) {
  const { width } = page.viewportSize();
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(scrollWidth <= width, context + ': page overflows horizontally (' + scrollWidth + 'px)');
}

async function tapWorkspaceSection(page, sections, section) {
  await workspaceNavigation(page).getByRole('button', { name: sections[section], exact: true }).tap();
  await assertCompactWorkspace(page, sections, section);
}

async function runSetupPageSmoke(browser) {
  const context = await browser.newContext({ viewport: desktopViewport });
  try {
    const page = await context.newPage();
    await preparePage(page);
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
    const entryButtons = page.getByRole('button', { name: '进入设置', exact: true });
    await entryButtons.first().waitFor();
    await page.waitForFunction(() => {
      const buttons = Array.from(document.querySelectorAll('main button'));
      return buttons.some(button => button.textContent.includes('进入设置') && !button.disabled);
    });
    const widths = [320, 390, 768, 1280];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page, width + 'px Chinese entry');
    }
    await page.getByTitle('Switch to English').click();
    await page.getByRole('heading', { name: 'Poetic · Tournament Results System', exact: true }).waitFor();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page, width + 'px English entry');
    }
    const singleCard = page.getByRole('region', { name: 'Single-stage event', exact: true });
    const multiCard = page.getByRole('region', { name: 'Multi-stage event', exact: true });
    const [singleBox, multiBox] = await Promise.all([singleCard.boundingBox(), multiCard.boundingBox()]);
    assert.ok(singleBox && multiBox && Math.abs(singleBox.y - multiBox.y) <= 1, 'Desktop entry cards should share a row');
    await multiCard.getByRole('button', { name: 'Open setup', exact: true }).click();
    await page.getByRole('heading', { name: 'Multi-stage rules', exact: true }).waitFor();

    const stageCards = page.locator('section[id^="stage-card-"]');
    const poetry = page.getByRole('button', { name: 'Poetry Cup S3 preset', exact: true });
    await poetry.click();
    assert.equal(await poetry.getAttribute('aria-pressed'), 'true');
    assert.equal(await stageCards.count(), 3);
    await page.getByRole('button', { name: 'Expand stage 1', exact: true }).click();
    const stageName = page.getByRole('textbox', { name: 'Stage 1 name', exact: true });
    await stageName.fill('Qualifying round');
    const forwardSummary = page.getByText('unpaired players advance', { exact: false });
    await forwardSummary.waitFor();
    await page.getByRole('button', { name: 'Expand stage 2', exact: true }).click();
    const fillPolicy = page.getByRole('combobox', { name: 'Where unpaired players go' });
    await fillPolicy.selectOption('bye');
    await page.getByText('unpaired players take a bye', { exact: false }).waitFor();
    await fillPolicy.selectOption('advance');
    await forwardSummary.waitFor();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page, width + 'px expanded Poetry preset');
    }
    await page.getByTitle('Switch to Chinese').click();
    assert.equal(await page.getByRole('textbox', { name: '第1赛段名称' }).inputValue(), 'Qualifying round');
    await page.getByText('配不成对直接晋级', { exact: false }).waitFor();
    await page.getByRole('button', { name: '共鸣杯预设', exact: true }).click();
    assert.equal(await stageCards.count(), 2);
    await page.getByRole('button', { name: '展开第2赛段', exact: true }).click();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await assertNoHorizontalOverflow(page, width + 'px expanded Resonance preset');
    }

    // Create an event through the real setup route, then verify the redesigned
    // entry page still resumes it and asks before replacing it.
    await page.getByRole('button', { name: '空白搭建', exact: true }).click();
    await page.getByRole('button', { name: '添加赛段', exact: true }).click();
    assert.equal(await stageCards.count(), 2);
    await stageCards.last().getByRole('button', { name: '删除赛段', exact: true }).click();
    assert.equal(await stageCards.count(), 1);
    await page.getByLabel('赛事名称', { exact: true }).fill('Multi-stage preview smoke');
    await page.getByRole('button', { name: '进入赛事设置', exact: true }).click();
    const setupReplace = page.getByRole('dialog', { name: '替换当前赛事？', exact: true });
    await page.waitForFunction(() => location.hash === '#/workspace' || Boolean(document.querySelector('[role="dialog"]')));
    if (await setupReplace.isVisible()) {
      await setupReplace.getByRole('button', { name: '替换并继续', exact: true }).click();
    }
    await page.waitForURL('**/#/workspace', { waitUntil: 'domcontentloaded' });
    await workspacePanel(page, 'format').waitFor();
    await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '继续当前赛事', exact: true }).waitFor();
    await page.getByText('Multi-stage preview smoke', { exact: true }).waitFor();
    await page.getByRole('button', { name: '进入设置', exact: true }).first().click();
    const replace = page.getByRole('dialog', { name: '替换当前赛事', exact: true });
    await replace.getByRole('button', { name: '取消', exact: true }).click();
    await page.getByRole('button', { name: '继续当前赛事', exact: true }).click();
    await page.waitForURL('**/#/workspace');
    await workspacePanel(page, 'format').waitFor();
    await checkLegacyBackupImport(page);
    console.log('Entry, multi-stage setup, and legacy backup import smoke passed.');
  } finally {
    await context.close();
  }
}

async function checkLegacyBackupImport(page) {
  await page.goto(appUrl + '#/multi-stage', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '诗意杯 S3 预设', exact: true }).click();
  await page.getByRole('button', { name: '进入赛事设置', exact: true }).click();
  const setupReplace = page.getByRole('dialog', { name: '替换当前赛事？', exact: true });
  await setupReplace.getByRole('button', { name: '替换并继续', exact: true }).click();
  await page.waitForURL('**/#/workspace');
  await workspacePanel(page, 'format').waitFor();
  await page.keyboard.press('Control+Shift+S');
  const { json: backup } = await readCapturedBlob(page, 0, true);
  const rankPaired = backup.data.stages.find(stage => stage.seating?.sameGroup === 'rankPairs');
  assert.ok(rankPaired, 'Poetry Cup S3 backup should include a rank-paired stage');
  delete rankPaired.seating.fillPolicy;
  const legacy = { version: 8, data: { ...backup.data, name: 'Legacy backup smoke' } };

  await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '继续当前赛事', exact: true }).waitFor();
  await page.locator('input[type="file"][accept=".json"]').setInputFiles({
    name: 'legacy-smoke.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacy)),
  });
  const confirm = page.getByRole('dialog', { name: '替换当前赛事', exact: true });
  await confirm.getByText('落单选手将按直接晋级下一赛段处理', { exact: false }).waitFor();
  await confirm.getByRole('button', { name: '继续', exact: true }).click();
  await page.waitForURL('**/#/workspace');
  await page.getByRole('alert').getByText('已按「直接晋级下一赛段」导入', { exact: false }).waitFor();
}

async function runTouchWorkspaceSmoke(browser, viewport) {
  const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await preparePage(page);
    await openSetup(page, 'tap');
    await assertCompactWorkspace(page, setupSections, 'format');

    await tapWorkspaceSection(page, setupSections, 'data');
    await importRosterProfiles(page);
    await tapWorkspaceSection(page, setupSections, 'format');
    const format = workspacePanel(page, 'format');
    const draftRounds = format.getByText('Set rounds', { exact: true }).locator('..').getByRole('textbox');
    await draftRounds.fill('7');
    await format.getByRole('button', { name: 'BO3', exact: true }).tap();

    await tapWorkspaceSection(page, setupSections, 'players');
    await waitForRosterValues(page, ['Alice', '810000001', '81000001']);
    const search = workspacePanel(page, 'players').getByRole('searchbox', { name: 'Search players by name, code, UID or QQ' });
    await search.fill('Alice');
    await tapWorkspaceSection(page, setupSections, 'data');
    await tapWorkspaceSection(page, setupSections, 'players');
    assert.equal(await search.inputValue(), 'Alice', 'Roster search was reset by navigation');
    await tapWorkspaceSection(page, setupSections, 'format');
    assert.equal(await draftRounds.inputValue(), '7', 'Unapplied round count was reset by navigation');
    await format.getByRole('button', { name: 'Apply to this group', exact: true }).tap();

    await tapWorkspaceSection(page, setupSections, 'data');
    await startEvent(page, 'tap');
    await assertCompactWorkspace(page, runningSections, 'matches');
    await tapWorkspaceSection(page, runningSections, 'ranking');
    await workspacePanel(page, 'ranking').getByRole('heading', { name: 'Leaderboard', exact: true }).waitFor();
    await tapWorkspaceSection(page, runningSections, 'settings');
    await workspacePanel(page, 'settings').getByRole('heading', { name: 'Tournament settings', exact: true }).waitFor();
    await tapWorkspaceSection(page, runningSections, 'exports');
    await workspacePanel(page, 'exports').getByRole('button', { name: 'Export JSON', exact: true }).tap();

    const backup = await readCapturedBlob(page, 0, true);
    assert.match(backup.fileName, /\.json$/i);
    assert.ok(backup.size > 0, 'Mobile JSON backup is empty');
    const [group] = backup.json.data.groups;
    assert.equal(group.status, 'in_progress');
    assert.equal(group.currentRound, 1);
    assert.equal(group.totalRounds, 7);
    assert.equal(group.matches.length, 2);
    assert.deepEqual(group.players.map(player => player.name).sort(), ['Alice', 'Bob', 'Charlie', 'Diana']);
    await tapWorkspaceSection(page, runningSections, 'matches');
  } catch (error) {
    throw new Error('Touch workspace smoke failed at ' + viewport.width + 'px: ' + error.message, { cause: error });
  } finally {
    await context.close();
  }
}

async function runDoubleEliminationSmoke(browser) {
  const context = await browser.newContext({ viewport: desktopViewport });
  try {
    const page = await context.newPage();
    await preparePage(page);
    await openSetup(page);
    await importRosterProfiles(page);
    await waitForRosterValues(page, ['Alice', '810000001', '81000001']);

    const format = workspacePanel(page, 'format');
    await format.getByRole('button', { name: 'Double elimination', exact: true }).click();
    const upperLengths = () => format
      .getByText('Winners bracket match length per round', { exact: true })
      .locator('..');
    const lowerLengths = () => format
      .getByText('Losers bracket match length per round', { exact: true })
      .locator('..');
    await upperLengths().getByRole('button', { name: 'BO1', exact: true }).first().click();
    await lowerLengths().getByRole('button', { name: 'BO7', exact: true }).first().click();
    if (
      await upperLengths().getByRole('button', { name: 'BO1', exact: true }).first().getAttribute('aria-pressed') !== 'true'
      || await lowerLengths().getByRole('button', { name: 'BO7', exact: true }).first().getAttribute('aria-pressed') !== 'true'
    ) {
      throw new Error('Winners and losers bracket match lengths were not set independently.');
    }
    await format.getByRole('button', { name: 'Apply to this group', exact: true }).click();
    await format.getByText('Double-elimination final rules', { exact: true }).waitFor();
    await format.getByText('Rounds (auto-calculated)', { exact: true }).waitFor();
    if (
      await upperLengths().getByRole('button', { name: 'BO1', exact: true }).first().getAttribute('aria-pressed') !== 'true'
      || await lowerLengths().getByRole('button', { name: 'BO7', exact: true }).first().getAttribute('aria-pressed') !== 'true'
    ) {
      throw new Error('Applied double-elimination settings lost the independent lane lengths.');
    }
    await lowerLengths().getByRole('button', { name: 'BO5', exact: true }).first().click();
    await format.getByRole('button', { name: 'Apply to this group', exact: true }).click();
    const players = workspacePanel(page, 'players');
    if (await players.locator('[data-testid="graph-bracket-tree"]').count() > 0) {
      throw new Error('The player-management panel still embeds a bracket preview.');
    }
    const uidIndex = await players.locator('input').evaluateAll(inputs =>
      inputs.findIndex(input => input.value === '810000001')
    );
    if (uidIndex < 0) {
      throw new Error('Double-elimination setup lost the imported UID value.');
    }
    const uidInput = players.locator('input').nth(uidIndex);
    if (!await uidInput.isEnabled()) {
      throw new Error('Double-elimination setup locked the UID field before the event started.');
    }
    await uidInput.fill('810000099');
    await uidInput.blur();
    await players.locator('input[value="Diana"]').fill('测试选手gyp');
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('#workspace-players input'))
        .some(input => input.value === '810000099')
    );

    await workspacePanel(page, 'data').getByRole('button', { name: 'Start all groups', exact: true }).click();
    const startDialog = page.getByRole('dialog').filter({ hasText: 'Confirm tournament information' });
    await startDialog.getByRole('button', { name: 'Confirm and start', exact: true }).click();
    const bracketDialog = page.getByRole('dialog').filter({ hasText: 'Set double-elimination bracket' });
    await bracketDialog.locator('[data-testid="graph-bracket-tree"]').waitFor();
    await bracketDialog.getByText('Cross-region progression and drop mapping', { exact: true }).waitFor();
    const slotButtons = bracketDialog.locator('[data-graph-slot]');
    const slotsBefore = await slotButtons.evaluateAll(buttons => buttons.map(button => button.textContent?.trim()));
    await slotButtons.nth(0).click();
    await slotButtons.nth(1).click();
    const slotsAfter = await slotButtons.evaluateAll(buttons => buttons.map(button => button.textContent?.trim()));
    if (JSON.stringify(slotsBefore) === JSON.stringify(slotsAfter)) {
      throw new Error('Double-elimination slot swap did not change the opening slots.');
    }
    await bracketDialog.getByRole('button', { name: 'Redraw', exact: true }).click();
    await bracketDialog.getByRole('button', { name: 'Confirm and start', exact: true }).click();
    const matches = workspacePanel(page, 'matches');
    await matches.getByRole('heading', { name: /Double elimination match list/, exact: false }).waitFor();
    await matches.getByText('UID 810000099', { exact: true }).first().waitFor();
    await matches.getByRole('button', { name: 'Bracket', exact: true }).click();
    await matches.locator('[data-testid="graph-bracket-tree"]').waitFor();
    await matches.getByText('Cross-region progression and drop mapping', { exact: true }).waitFor();
    const clipped = await matches.locator('[data-graph-node]').evaluateAll(nodes =>
      nodes.filter(node => {
        const box = node.getBoundingClientRect();
        return node.scrollHeight > node.clientHeight + 1
          || Array.from(node.querySelectorAll('button')).some(button => {
            const child = button.getBoundingClientRect();
            return child.top < box.top - 1 || child.bottom > box.bottom + 1;
          });
      }).length
    );
    if (clipped > 0) {
      throw new Error(`Double-elimination bracket has ${clipped} clipped match cards.`);
    }
    await matches.getByRole('button', { name: 'Match list', exact: true }).click();
    await matches.getByText('#G1', { exact: true }).waitFor();

    await page.getByRole('button', { name: 'Export image' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Bracket', exact: true }).click();
    const preview = page.locator('#bracket-image');
    await preview.locator('[data-graph-node]').first().waitFor();
    if (await preview.locator('table').count() > 0) {
      throw new Error('Double-elimination bracket export is still rendered as a table.');
    }
    const exportClipped = await preview.locator('[data-graph-node]').evaluateAll(nodes =>
      nodes.filter(node => node.scrollHeight > node.clientHeight + 1).length
    );
    if (exportClipped > 0) {
      throw new Error(`Double-elimination bracket PNG has ${exportClipped} clipped match cards.`);
    }
    await page.getByRole('button', { name: 'Download image' }).click();
    await readCapturedBlob(page, 0);
    await assertBracketText(preview);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  } finally {
    await context.close();
  }
}

async function assertBracketText(preview) {
  const lines = await preview.evaluate(async root => {
    const image = await createImageBitmap(window.__capturedBlobs.get(window.__capturedDownloads[0].href));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    image.close();
    const origin = root.getBoundingClientRect();
    const scale = canvas.width / root.offsetWidth;
    const meta = Array.from(root.querySelectorAll('[data-graph-node] div'))
      .filter(el => !el.children.length && el.textContent.includes('UID '));
    return meta.flatMap(el => [el.previousElementSibling, el]).map(line => {
      const rect = line.getBoundingClientRect();
      const style = getComputedStyle(line);
      ctx.font = `${style.fontWeight} ${parseFloat(style.fontSize) * scale}px ${style.fontFamily}`;
      const text = line.textContent;
      const metrics = ctx.measureText(text);
      const expected = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
      const pixels = ctx.getImageData(
        Math.round((rect.left - origin.left) * scale), Math.round((rect.top - origin.top) * scale),
        Math.round(rect.width * scale), Math.round(rect.height * scale)
      );
      // Measure the ink in the downloaded PNG, not just the preview's line box.
      const threshold = pixels.data[1] + 40; // Contrast against the card's dark background.
      let top = pixels.height;
      let bottom = -1;
      for (let i = 0; i < pixels.data.length; i += 4) {
        if (pixels.data[i + 1] < threshold) continue;
        const y = Math.floor(i / 4 / pixels.width);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return { text, expected, actual: Math.max(0, bottom - top + 1), top, bottom, height: pixels.height };
    });
  });
  assert.equal(lines.length, 8);
  assert.ok(lines.some(line => line.text.includes('测试选手gyp')));
  const clipped = lines.filter(line => line.actual < line.expected - 2 || line.bottom === line.height - 1 || line.top === 0);
  assert.deepEqual(clipped, [], 'Clipped bracket text in downloaded PNG');
}

async function runCustomBracketSmoke(browser) {
  const context = await browser.newContext({ viewport: desktopViewport });
  try {
    const page = await context.newPage();
    await preparePage(page);
    await openSetup(page);
    await importRosterProfiles(page);

    const format = workspacePanel(page, 'format');
    await format.getByRole('button', { name: 'Custom bracket', exact: true }).click();
    await format.getByRole('button', { name: 'Use double-elimination template', exact: true }).click();
    await format.getByRole('button', { name: 'Apply to this group', exact: true }).click();
    await workspacePanel(page, 'data').getByRole('button', { name: 'Start all groups', exact: true }).click();
    const startDialog = page.getByRole('dialog').filter({ hasText: 'Confirm tournament information' });
    await startDialog.getByRole('button', { name: 'Confirm and start', exact: true }).click();

    const bracketDialog = page.getByRole('dialog').filter({ hasText: 'Set custom bracket' });
    await bracketDialog.locator('[data-testid="graph-bracket-tree"]').waitFor();
    const slotButtons = bracketDialog.locator('[data-graph-slot]');
    const slotsBefore = await slotButtons.evaluateAll(buttons => buttons.map(button => button.textContent?.trim()));
    await slotButtons.nth(0).click();
    await slotButtons.nth(1).click();
    const slotsAfter = await slotButtons.evaluateAll(buttons => buttons.map(button => button.textContent?.trim()));
    if (JSON.stringify(slotsBefore) === JSON.stringify(slotsAfter)) {
      throw new Error('Custom-bracket slot swap did not change the opening slots.');
    }
    await bracketDialog.getByRole('button', { name: 'Confirm and start', exact: true }).click();
    const matches = workspacePanel(page, 'matches');
    await matches.getByRole('button', { name: 'Bracket', exact: true }).click();
    await matches.locator('[data-testid="graph-bracket-tree"]').waitFor();
    await matches.locator('[data-graph-node="G1"]').waitFor();
  } finally {
    await context.close();
  }
}

async function waitForText(page, text) {
  await page.waitForFunction(
    value => document.body.textContent?.includes(value),
    text,
    { timeout: 10000 }
  );
}

async function readCapturedBlob(page, index, decodeJson = false) {
  await page.waitForFunction(
    expected => (window.__capturedDownloads?.length ?? 0) > expected,
    index,
    { timeout: 30000 }
  );
  return page.evaluate(async ({ capturedIndex, decodeJson }) => {
    const captured = window.__capturedDownloads[capturedIndex];
    const blob = window.__capturedBlobs?.get(captured.href);
    if (!blob) throw new Error(`No captured blob for ${captured.name}`);
    const buffer = await blob.arrayBuffer();
    const signature = Array.from(new Uint8Array(buffer).slice(0, 8))
      .map(byte => byte.toString(16).padStart(2, '0'))
      .join('');
    return {
      fileName: captured.name,
      size: buffer.byteLength,
      signature,
      json: decodeJson ? JSON.parse(await blob.text()) : undefined,
    };
  }, { capturedIndex: index, decodeJson });
}

async function waitForPreview(server) {
  const deadline = Date.now() + 45000;
  let lastError;
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error(`Vite preview exited before ${appUrl} was ready.`);
    }
    try {
      const response = await fetch(appUrl, { signal: AbortSignal.timeout(5000) });
      if (response.ok) return;
      lastError = new Error(`Preview returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Vite preview was not ready at ${appUrl} within 45 seconds.`, { cause: lastError });
}

async function waitForExit(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await Promise.race([
    new Promise(resolve => child.once('exit', resolve)),
    new Promise(resolve => setTimeout(resolve, 3000)),
  ]);
}
