import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { findBrowser } from './browserPath.mjs';

const executablePath = findBrowser();
assert.ok(executablePath, 'Set BROWSER_PATH to Chrome or Edge');
const dist = resolve('dist');
let browser;
try {
  browser = await chromium.launch({ executablePath, headless: true, timeout: 60000, args: ['--disable-gpu', '--disable-gpu-compositing', '--disable-software-rasterizer', '--disable-dev-shm-usage'] });
  for (const preset of [false, true]) {
    const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => { console.error(error); process.exitCode = 1; });
    await page.addInitScript(() => localStorage.setItem('tournament-onboarding-v1', '1'));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      const path = resolve(dist, '.' + url.pathname.replace(/^.*\/assets\//, '/assets/'));
      if (url.origin !== 'http://localhost' || (path !== dist && !path.startsWith(dist + sep))) return route.abort();
      if (path === dist) return route.fulfill({ contentType: 'text/html', body: await readFile(resolve(dist, 'index.html')) });
      await route.fulfill({ path }).catch(() => route.abort());
    });
    await page.goto('http://localhost/#/multi-stage');
    if (preset) {
      const entry = (await readdir(resolve(dist, 'assets'))).find(name => /^jsonImportWorker-.*\.js$/.test(name));
      assert.ok(entry);
      const result = await page.evaluate(name => new Promise((ok, fail) => {
        const worker = new Worker(`/assets/${name}`, { type: 'module' });
        const timer = setTimeout(() => fail(new Error('Worker timeout')), 10000);
        worker.onmessage = ({ data }) => { clearTimeout(timer); worker.terminate(); ok(data.error?.code); };
        worker.onerror = event => fail(new Error(event.message));
        worker.postMessage({ id: 'check', type: 'parse-backup', file: new File(['{'], 'bad.json') });
      }), entry);
      assert.equal(result, 'invalid-json');
    }
    const click = name => page.getByRole('button', { name, exact: true }).click();
    if (preset) {
      await click('诗意杯 S4 预设');
      const stageCards = page.locator('section[id^="stage-card-"]');
      assert.equal(await stageCards.count(), 3, 'S4 setup should render three stage cards');
      await click('展开第1赛段');
      await click('展开第2赛段');
      await click('展开第3赛段');
      await page.getByText(/22 场标准双败对阵/).waitFor();
      assert.equal(
        await stageCards.nth(2).getByRole('button', { name: /添加场次/ }).count(),
        0,
        'S4 standard double-elimination routes should stay read-only'
      );
      assert.ok(await stageCards.nth(2).getByText('逐轮局数', { exact: true }).count() > 0);
      assert.equal(await page.getByLabel('固定签位第2位的场次来源').inputValue(), 'winner:M12');
      assert.ok(await page.getByLabel('同战绩跨线需加赛').first().isChecked());
    } else {
      await click('双败淘汰');
      await page.getByText(/场标准双败对阵/).waitFor();
      await page.getByText('根据签表计算', { exact: false }).waitFor();
      await page.getByText('逐轮局数', { exact: true }).click();
      await page.getByText('胜者组每轮局数', { exact: true }).waitFor();
      await page.getByText('败者组每轮局数', { exact: true }).waitFor();
      const mode = page.getByLabel('总决赛', {exact:false}).first();
      await mode.selectOption('reset');
      await mode.selectOption('advantage');
      await page.getByLabel('A 起始比分').waitFor();
      await mode.selectOption('single');
    }
    await click('进入赛事设置');
    await page.waitForFunction(() => location.hash === '#/workspace' || document.querySelector('[role=dialog]'));
    if (await page.getByRole('dialog', { name: '替换当前赛事？' }).isVisible()) await click('替换并继续');
    await page.waitForURL('**/#/workspace');
    await page.locator('#workspace-format').waitFor();
    if (!preset) {
      await click('全部小组同时开赛');
      await click('确认并开始比赛');
      const bracketDialog = page.getByRole('dialog').filter({ hasText: '设置双败淘汰签表' });
      await bracketDialog.waitFor();
      await bracketDialog.getByRole('button', { name: '确认并开始', exact: true }).click();
      await page.locator('[data-node=G1]').waitFor();
      await page.locator('[data-node=G1] [role="button"]').click();
      await click('左侧 2-0');
      await page.locator('[data-node=G1]').getByText('已完成', { exact: true }).waitFor();
      const card = page.locator('[data-node=G1]');
      await click('双负（0:0）');
      await card.getByText('双负', { exact: true }).waitFor();
      await click('左侧弃赛');
      await card.getByText('弃赛', { exact: true }).waitFor();
      await page.getByRole('button', { name: /弃赛管理.*1人已退赛/ }).click();
      await click('恢复');
      await card.getByText('待进行', { exact: true }).waitFor();
      await click('右侧弃赛');
      await click('撤回赛果');
      await card.getByText('左侧 2-0', { exact: true }).waitFor();
    }
    console.log(preset ? 'S4 preset creation passed' : 'Blank double elimination and scoring passed');
    await page.close();
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await Promise.all(browser?.contexts().map(context => context.close()) ?? []);
  // Windows may keep the browser pipe open after all isolated contexts are closed.
  const guard = setTimeout(() => {
    console.warn('Browser close timeout after context cleanup');
    process.exit(process.exitCode ?? 0);
  }, 15000);
  await browser?.close();
  clearTimeout(guard);
}
