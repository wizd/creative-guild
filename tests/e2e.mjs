// Drives a running site in a real browser.
//   BASE_URL      default http://127.0.0.1:3000
//   CHROMIUM_PATH Chromium executable
//   READ_ONLY=1   skip the steps that create projects (use this against production)
//   SHOTS         directory for screenshots; none are taken when unset
// The write steps need a server started with GUILD_API_TOKEN=e2e-token and freshly seeded data.
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = (process.env.BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const { SHOTS } = process.env;
const readOnly = process.env.READ_ONLY === '1';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const problems = [];

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'zh-CN', ...options });
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`${page.url()} ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    // The 404 step makes the browser log the missing document itself.
    if (message.type() === 'error' && !text.includes('status of 404')) problems.push(`${page.url()} ${text}`);
  });
  return page;
}

async function shot(page, name, fullPage = true) {
  if (!SHOTS) return;
  if (fullPage) {
    for (const image of await page.locator('main img').all()) await image.scrollIntoViewIfNeeded();
    await page.evaluate(() => scrollTo(0, 0));
  }
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage });
}

async function noSideways(page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.equal(extra, 0, `${page.url()} scrolls sideways by ${extra}px`);
}

async function rpc(method, params, token) {
  const response = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return response.json();
}

const step = async (name, run) => {
  await run();
  console.log(`ok - ${name}`);
};

const cards = (page) => page.locator('main article');
const viewerReady = (page) => page.getByText(/ × .+ mm/).waitFor({ timeout: 60000 });

try {
  const page = await open();

  await step('/ follows the browser language', async () => {
    await page.goto(BASE);
    assert.equal(new URL(page.url()).pathname, '/zh');
    const english = await open({ locale: 'en-US' });
    await english.goto(BASE);
    assert.equal(new URL(english.url()).pathname, '/en');
    await english.context().close();
  });

  await step('home lists projects and every thumbnail loads', async () => {
    assert.ok((await cards(page).count()) >= 8);
    for (const image of await page.locator('main img').all()) await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll('main img')].every((i) => i.complete && i.naturalWidth));
    await shot(page, '01-home-zh-light');
  });

  await step('category filter and search combine', async () => {
    await page.getByRole('navigation', { name: '按分类筛选' }).getByRole('link', { name: /电子/ }).click();
    await page.waitForURL(/category=electronics/);
    await page.getByRole('searchbox').fill('温湿度');
    await page.keyboard.press('Enter');
    await page.waitForURL(/q=/);
    assert.match(page.url(), /category=electronics/);
    await page.getByRole('heading', { level: 1, name: /温湿度/ }).waitFor();
    assert.ok((await cards(page).count()) >= 1);
    await page.goto(`${BASE}/zh?q=zzzz-nothing`);
    await page.getByText('没有匹配的项目').waitFor();
    await shot(page, '08-empty-search');
  });

  await step('project page shows model, phases, parts and guide', async () => {
    await page.goto(`${BASE}/zh/projects/esp32-desk-climate-monitor`);
    await viewerReady(page);
    await page.getByText('88 × 58 × 28.4 mm').waitFor();
    for (const heading of ['制作阶段', '物料清单', '组装指南', '衍生版本']) {
      await page.getByRole('heading', { name: heading }).waitFor();
    }
    assert.equal(await page.getByRole('link', { name: '从此阶段 Fork' }).count(), 4);
    await shot(page, '02-project-zh-light');
    await page.getByRole('button', { name: '线框' }).click();
    assert.equal(await page.getByRole('button', { name: '线框' }).getAttribute('aria-pressed'), 'true');
    const canvas = page.locator('canvas');
    const before = await canvas.screenshot();
    const { x, y, width, height } = await canvas.boundingBox();
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 120, y + height / 2, { steps: 5 });
    await page.mouse.up();
    assert.notDeepEqual(await canvas.screenshot(), before, 'dragging should rotate the model');
  });

  await step('language switch keeps the page and is remembered', async () => {
    await page.getByRole('link', { name: 'English' }).click();
    await page.waitForURL(`${BASE}/en/projects/esp32-desk-climate-monitor`);
    await page.getByRole('heading', { name: 'Bill of materials' }).waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    await page.goto(BASE);
    assert.equal(new URL(page.url()).pathname, '/en');
  });

  await step('dark theme toggles and survives a reload', async () => {
    await page.getByRole('button', { name: 'Switch between light and dark' }).click();
    await page.reload();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await shot(page, '03-home-en-dark');
    await page.goto(`${BASE}/en/projects/hand-crank-gear-demo`);
    await viewerReady(page);
    await shot(page, '04-project-en-dark');
  });

  await step('unknown pages answer 404', async () => {
    for (const url of ['/zh/projects/nope', '/zh/nope/nope', '/fr']) {
      const response = await page.goto(BASE + url);
      assert.equal(response.status(), 404, url);
    }
  });

  await step('phone layout never scrolls sideways', async () => {
    const phone = await open({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
    for (const [url, name] of [
      ['/zh', '05-home-phone'],
      ['/zh/projects/automatic-plant-waterer', '06-project-phone'],
      ['/zh/projects/automatic-plant-waterer/fork?phase=prototype', '07-fork-phone'],
      ['/en/agents', '09-agents-phone'],
      ['/en/projects/esp32-co2-monitor', null],
    ]) {
      await phone.goto(BASE + url);
      if (/projects\/[^/]+$/.test(url)) await viewerReady(phone);
      await noSideways(phone);
      if (name) await shot(phone, name);
    }
    await phone.context().close();
  });

  await step('MCP reads work and writes need the token', async () => {
    assert.ok((await rpc('list_projects', {})).result.total >= 8);
    assert.equal((await rpc('get_project', { project: 'round-bear-plush' })).result.project.category, 'plush');
    assert.equal((await rpc('create_project', { title_en: 'x', category: 'plush' })).error.code, -32001);
    assert.equal((await fetch(`${BASE}/mcp`)).status, 405);
    assert.equal((await fetch(`${BASE}/mcp`, { method: 'POST', body: '{oops' })).status, 400);
    const oversized = await fetch(`${BASE}/mcp`, { method: 'POST', body: 'x'.repeat(600 * 1024) });
    assert.equal(oversized.status, 413);
  });

  if (!readOnly) {
    await step('forking from a phase creates a new project', async () => {
      await page.goto(`${BASE}/zh/projects/low-poly-paper-lamp`);
      await page.getByRole('link', { name: '从此阶段 Fork' }).nth(1).click();
      await page.waitForURL(/fork\?phase=prototype/);
      assert.ok(await page.getByRole('radio', { name: /原型/ }).isChecked());
      await page.getByLabel('版本名称').fill('月球纸灯');
      await page.getByLabel('你打算改什么').fill('加上陨石坑浮雕。');
      await page.getByLabel(/GitHub/).fill('https://example.com/x');
      await shot(page, '10-fork-desktop');
      await page.getByRole('button', { name: '创建 Fork' }).click();
      await page.getByRole('alert').filter({ hasText: 'github.com' }).waitFor();
      assert.equal(await page.getByLabel('版本名称').inputValue(), '月球纸灯');
      assert.ok(await page.getByRole('radio', { name: /原型/ }).isChecked());
      await page.getByLabel(/GitHub/).fill('https://github.com/example/moon-lamp');
      await page.getByRole('button', { name: '创建 Fork' }).click();
      await page.getByRole('heading', { level: 1, name: '月球纸灯' }).waitFor();
      await page.getByRole('link', { name: '低多边形纸灯罩' }).waitFor();
      assert.equal(await page.getByText('这个阶段还没有内容。').count(), 2);
      assert.equal(await page.getByRole('link', { name: '在 GitHub 查看' }).getAttribute('href'), 'https://github.com/example/moon-lamp');
    });

    await step('an agent creates a project that visitors can see, with markup shown as text', async () => {
      const title = 'Rig <img src=x onerror=alert(1)>';
      const { result } = await rpc('create_project', { title_en: title, category: 'mechanical' }, 'e2e-token');
      await page.goto(`${BASE}/en/projects/${result.project.slug}`);
      await page.getByRole('heading', { level: 1, name: title }).waitFor();
      await noSideways(page);
    });
  }

  assert.deepEqual(problems, [], 'console and page errors');
  console.log('all steps passed');
} finally {
  await browser.close();
}
