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

/** Builds a valid binary GLB containing one triangle mesh so GLTFLoader renders a real 3D scene. */
function buildMinimalGlb() {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0.5, 1, 0.5]);
  const binRaw = Buffer.from(positions.buffer);
  const binPad = (4 - (binRaw.length % 4)) % 4;
  const binChunk = Buffer.concat([binRaw, Buffer.alloc(binPad)]);

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: binRaw.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: binRaw.length, target: 34962 }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: 3,
        type: 'VEC3',
        min: [0, 0, 0],
        max: [1, 1, 0.5],
      },
    ],
  };
  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // JSON

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // BIN

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

const step = async (name, run) => {
  await run();
  console.log(`ok - ${name}`);
};

const cards = (page) => page.locator('main article');
const viewerReady = (page) => page.getByText(/ × .+ (mm|m)/).waitFor({ timeout: 60000 });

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

  await step('dynamic category filter, sort, and live search combine via /api/projects', async () => {
    await page.getByRole('navigation', { name: '按分类筛选' }).getByRole('link', { name: /电子/ }).click();
    await page.waitForURL(/category=electronics/);
    await page.getByLabel('排序方式').selectOption('cost');
    await page.waitForURL(/sort=cost/);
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

  await step('REST /api/projects and /api/projects/[slug] return no-store dynamic data', async () => {
    const res = await fetch(`${BASE}/api/projects?sort=cost&limit=5`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    const data = await res.json();
    assert.ok(Array.isArray(data.projects) && data.projects.length > 0);
    assert.ok(data.counts && typeof data.total === 'number');

    const slug = data.projects[0].slug;
    const detail = await fetch(`${BASE}/api/projects/${slug}`);
    assert.equal(detail.status, 200);
    assert.match(detail.headers.get('cache-control') || '', /no-store/);
    const detailJson = await detail.json();
    assert.equal(detailJson.project.slug, slug);
    assert.ok(Array.isArray(detailJson.forks));

    // Path traversal on /assets is blocked
    const bad1 = await fetch(`${BASE}/assets/thumbs/..%2F..%2Fpackage.json`);
    assert.notEqual(bad1.status, 200);
    const bad2 = await fetch(`${BASE}/assets/db/guild.db`);
    assert.notEqual(bad2.status, 200);
  });

  await step('project page shows STL model, phases, parts and guide', async () => {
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

  await step('MCP reads and whoami work, writes need token, and >10 MB triggers 413', async () => {
    assert.ok((await rpc('list_projects', {})).result.total >= 8);
    assert.equal((await rpc('get_project', { project: 'round-bear-plush' })).result.project.category, 'plush');
    assert.equal((await rpc('whoami', {})).result.authenticated, false);
    assert.equal((await rpc('create_project', { title_en: 'x', category: 'plush' })).error.code, -32001);
    assert.equal((await fetch(`${BASE}/mcp`)).status, 405);
    assert.equal((await fetch(`${BASE}/mcp`, { method: 'POST', body: '{oops' })).status, 400);
    if (!readOnly) {
      const oversized = await fetch(`${BASE}/mcp`, { method: 'POST', body: 'x'.repeat(10 * 1024 * 1024 + 64) });
      assert.equal(oversized.status, 413);
    }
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

    await step('publisher credential, /agents whoami UI, multipart + MCP asset upload, GLB preview, and dynamic refresh', async () => {
      // Issue publisher token via admin
      const issued = (
        await rpc(
          'issue_credential',
          { label: 'e2e-maker', author_name: 'E2E Maker Studio', role: 'publisher' },
          'e2e-token',
        )
      ).result;
      assert.ok(issued.token.startsWith('cg_live_'));

      // Verify on /zh/agents WhoamiTester UI
      await page.goto(`${BASE}/zh/agents`);
      await page.getByLabel('测试我的凭据（whoami）').fill(issued.token);
      await page.getByRole('button', { name: '验证凭据' }).click();
      await page.getByText('E2E Maker Studio', { exact: true }).waitFor();
      await shot(page, '11-agents-whoami');

      // Upload thumbnail via MCP upload_asset
      const pngBase64 =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=';
      const thumbRes = (
        await rpc('upload_asset', { kind: 'thumb', filename: 'e2e-cover.png', content_base64: pngBase64 }, issued.token)
      ).result;
      assert.match(thumbRes.url, /^\/assets\/thumbs\//);
      const thumbFetch = await fetch(`${BASE}${thumbRes.url}`);
      assert.equal(thumbFetch.status, 200);
      assert.equal(thumbFetch.headers.get('access-control-allow-origin'), '*');

      // Upload GLB model via POST /api/assets multipart (unauthenticated -> 401, authenticated -> 201)
      const glbBuf = buildMinimalGlb();
      const unauthForm = new FormData();
      unauthForm.set('kind', 'model');
      unauthForm.set('file', new Blob([glbBuf], { type: 'model/gltf-binary' }), 'prism.glb');
      assert.equal((await fetch(`${BASE}/api/assets`, { method: 'POST', body: unauthForm })).status, 401);

      const authForm = new FormData();
      authForm.set('kind', 'model');
      authForm.set('file', new Blob([glbBuf], { type: 'model/gltf-binary' }), 'prism.glb');
      const uploadRes = await fetch(`${BASE}/api/assets`, {
        method: 'POST',
        headers: { authorization: `Bearer ${issued.token}` },
        body: authForm,
      });
      assert.equal(uploadRes.status, 201);
      const modelAsset = await uploadRes.json();
      assert.match(modelAsset.url, /^\/assets\/models\/.*\.glb$/);

      // Open /zh BEFORE publishing, then upsert_project and click Refresh (no full page reload)
      await page.goto(`${BASE}/zh`);
      const upsert = (
        await rpc(
          'upsert_project',
          {
            slug: 'e2e-glb-prism',
            title_zh: '动态 GLB 三棱锥',
            title_en: 'Dynamic GLB Prism',
            description_zh: '通过 MCP 动态发布并附带 GLB 预览。',
            category: 'papercraft',
            license: 'CC-BY-4.0',
            thumbnail: thumbRes.url,
            phases: [{ key: 'design', status: 'done', summary_zh: 'GLB 模型已上传', model_url: modelAsset.url }],
          },
          issued.token,
        )
      ).result;
      assert.equal(upsert.created, true);
      await page.getByRole('button', { name: '刷新' }).click();
      await page.getByRole('link', { name: '动态 GLB 三棱锥' }).waitFor();

      // Open detail page and confirm GLB 3D preview renders + author + license show
      await page.goto(`${BASE}/zh/projects/e2e-glb-prism`);
      await viewerReady(page);
      await page.getByText('E2E Maker Studio').waitFor();
      await page.getByText(/CC-BY-4\.0/).waitFor();
      await shot(page, '12-project-glb-preview');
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

  // Verify Canvas 2D software 3D fallback when WebGL / WebGL2 is completely disabled.
  await step('Canvas 2D software 3D fallback renders and rotates STL/GLB without WebGL', async () => {
    const noGlBrowser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-webgl', '--disable-webgl2'],
    });
    const noGlProblems = [];
    try {
      const ctx = await noGlBrowser.newContext({ viewport: { width: 1360, height: 900 }, locale: 'zh-CN' });
      const p = await ctx.newPage();
      p.on('pageerror', (error) => noGlProblems.push(`${p.url()} ${error.message}`));
      p.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning') {
          noGlProblems.push(`${p.url()} [${message.type()}] ${message.text()}`);
        }
      });

      const targetSlugs = readOnly
        ? ['modular-robot-chassis', 'mechanical-gear-clock']
        : ['esp32-desk-climate-monitor', 'e2e-glb-prism'];

      for (const slug of targetSlugs) {
        await p.goto(`${BASE}/zh/projects/${slug}`);
        await viewerReady(p);
        assert.equal(await p.getByText('模型载入失败').count(), 0, `${slug} should not show model error`);
        const canvas = p.locator('canvas').first();
        assert.equal(await canvas.getAttribute('data-renderer'), 'software-2d', `${slug} should use software-2d`);
        const before = await canvas.screenshot();
        assert.ok(before.length > 2500, `${slug} software-2d canvas should render non-empty model`);
        const box = await canvas.boundingBox();
        assert.ok(box && box.width > 100 && box.height > 100);
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await p.mouse.down();
        await p.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 40, { steps: 6 });
        await p.mouse.up();
        await p.waitForTimeout(150);
        const after = await canvas.screenshot();
        assert.notDeepEqual(after, before, `${slug} software-2d drag should rotate model`);
        await p.getByRole('button', { name: '线框' }).click();
        assert.equal(await p.getByRole('button', { name: '线框' }).getAttribute('aria-pressed'), 'true');
        if (SHOTS) {
          await p.screenshot({ path: path.join(SHOTS, `13-fallback-2d-${slug}.png`) });
        }
      }
      assert.deepEqual(noGlProblems, [], 'no-webgl console/page errors');
      await ctx.close();
    } finally {
      await noGlBrowser.close();
    }
  });

  console.log('all steps passed');
} finally {
  await browser.close();
}
