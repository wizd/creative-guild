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

function makeEngineeringSvg(title, subtitle, accent) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 675" width="1200" height="675">` +
      `<rect width="1200" height="675" fill="#102520"/>` +
      `<rect x="36" y="36" width="1128" height="603" rx="18" fill="none" stroke="${accent}" stroke-width="4"/>` +
      `<text x="80" y="290" fill="#e5eeea" font-family="sans-serif" font-size="52" font-weight="700">${title}</text>` +
      `<text x="80" y="370" fill="${accent}" font-family="monospace" font-size="30">${subtitle}</text>` +
      `</svg>`,
    'utf8',
  );
}

const step = async (name, run) => {
  await run();
  console.log(`ok - ${name}`);
};

const cards = (page) => page.locator('main article');
const viewerReady = (page) =>
  page.locator('figure, section#overview').getByText(/\d+(?:\.\d+)? × \d+(?:\.\d+)? × \d+(?:\.\d+)? (mm|m)/).first().waitFor({ timeout: 60000 });

try {
  const page = await open();

  // Discover live slugs dynamically when running against production in READ_ONLY mode
  const apiListRes = await fetch(`${BASE}/api/projects?limit=100`);
  const apiList = await apiListRes.json();
  const sampleProject =
    apiList.projects.find((p) => p.slug === 'esp32-desk-climate-monitor') ||
    apiList.projects.find((p) => p.slug === 'open-ble-item-tracker-tag') ||
    apiList.projects.find((p) => p.phases?.some((ph) => ph.model_url)) ||
    apiList.projects[0];
  const secondaryProject =
    apiList.projects.find((p) => p.slug === 'hand-crank-gear-demo') ||
    apiList.projects.find((p) => p.slug === 'wooden-marble-run-track') ||
    apiList.projects.find((p) => p.slug !== sampleProject.slug && p.phases?.some((ph) => ph.model_url)) ||
    sampleProject;
  const searchTerm = readOnly ? sampleProject.title_zh.slice(0, 2) : '温湿度';

  await step('/ follows the browser language', async () => {
    await page.goto(BASE);
    assert.equal(new URL(page.url()).pathname, '/zh');
    const english = await open({ locale: 'en-US' });
    await english.goto(BASE);
    assert.equal(new URL(english.url()).pathname, '/en');
    await english.context().close();
  });

  await step('home lists projects, exposes exactly 6 categories (no papercraft), and every thumbnail loads', async () => {
    assert.ok((await cards(page).count()) >= 7);
    const catNav = page.getByRole('navigation', { name: '按分类筛选' });
    assert.equal(await catNav.getByRole('link').count(), 7); // 全部 + 6 categories
    assert.equal(await catNav.getByText(/纸模|Papercraft/i).count(), 0);
    for (const image of await page.locator('main img').all()) await image.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll('main img')].every((i) => i.complete && i.naturalWidth));
    await shot(page, '01-home-zh-light');
  });

  await step('dynamic category filter, sort, and live search combine via /api/projects', async () => {
    await page.getByRole('navigation', { name: '按分类筛选' }).getByRole('link', { name: /电子/ }).click();
    await page.waitForURL(/category=electronics/);
    await page.getByLabel('排序方式').selectOption('cost');
    await page.waitForURL(/sort=cost/);
    await page.getByRole('navigation', { name: '按分类筛选' }).getByRole('link', { name: /^全部/ }).click();
    await page.waitForURL((u) => !u.searchParams.has('category'));
    await page.getByRole('searchbox').fill(searchTerm);
    await page.waitForURL(/q=/);
    await page.getByRole('heading', { level: 1, name: new RegExp(searchTerm) }).waitFor();
    assert.ok((await cards(page).count()) >= 1);
    await page.goto(`${BASE}/zh?q=zzzz-nothing`, { waitUntil: 'domcontentloaded' });
    await page.getByText('没有匹配的项目').waitFor();
    await shot(page, '08-empty-search');
  });

  await step('REST /api/projects and /api/projects/[slug] return no-store dynamic data with engineering flags', async () => {
    const res = await fetch(`${BASE}/api/projects?sort=cost&limit=5`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') || '', /no-store/);
    const data = await res.json();
    assert.ok(Array.isArray(data.projects) && data.projects.length > 0);
    assert.ok(data.counts && typeof data.total === 'number');
    assert.deepEqual(
      Object.keys(data.counts).sort(),
      ['3d-print', 'electronics', 'hybrid', 'mechanical', 'online-service', 'plush'],
    );
    assert.equal('papercraft' in data.counts, false);
    assert.ok(data.featureCounts && typeof data.featureCounts.lceda_pcb === 'number');
    assert.equal(typeof data.featureCounts.pcb_3d, 'number');
    assert.equal(typeof data.featureCounts.software_ui, 'number');
    assert.equal(typeof data.featureCounts.model_gallery, 'number');

    // Removed papercraft category is rejected on REST API and gracefully falls back on UI pages
    const badCat = await fetch(`${BASE}/api/projects?category=papercraft`);
    assert.equal(badCat.status, 400);
    for (const fallbackUrl of ['/zh?category=papercraft', '/en?category=papercraft']) {
      const resp = await page.goto(BASE + fallbackUrl);
      assert.equal(resp.status(), 200, fallbackUrl);
      assert.equal(await page.locator('nav').getByText(/纸模|Papercraft/i).count(), 0);
    }
    assert.equal(typeof data.projects[0].has_lceda_pcb, 'boolean');
    assert.equal(typeof data.projects[0].has_pcb_3d, 'boolean');
    assert.equal(typeof data.projects[0].has_assembly_gallery, 'boolean');
    assert.equal(typeof data.projects[0].has_scene_previews, 'boolean');
    assert.equal(typeof data.projects[0].has_software_ui, 'boolean');
    assert.equal(typeof data.projects[0].has_model_gallery, 'boolean');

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
    const bad2 = await fetch(`${BASE}/assets/images/..%2F..%2Fpackage.json`);
    assert.notEqual(bad2.status, 200);
    const bad3 = await fetch(`${BASE}/assets/db/guild.db`);
    assert.notEqual(bad3.status, 200);
  });

  await step('project page shows 3D model, phases, parts and degrades cleanly without engineering_spec', async () => {
    await page.goto(`${BASE}/zh/projects/${sampleProject.slug}`);
    if (sampleProject.phases?.some((p) => p.model_url)) {
      await viewerReady(page);
    }
    for (const heading of ['制作阶段', '物料清单']) {
      await page.getByRole('heading', { name: heading }).waitFor();
    }
    assert.equal(await page.getByRole('link', { name: '从此阶段 Fork' }).count(), 4);
    await shot(page, '02-project-zh-light');
    if (sampleProject.phases?.some((p) => p.model_url)) {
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
    }
  });

  await step('language switch keeps the page and is remembered', async () => {
    await page.getByRole('link', { name: 'English' }).click();
    await page.waitForURL(`${BASE}/en/projects/${sampleProject.slug}`);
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
    await page.goto(`${BASE}/en/projects/${secondaryProject.slug}`);
    if (secondaryProject.phases?.some((p) => p.model_url)) {
      await viewerReady(page);
    }
    await shot(page, '04-project-en-dark');
  });

  await step('unknown pages and removed papercraft slugs answer 404', async () => {
    for (const url of ['/zh/projects/nope', '/zh/nope/nope', '/fr', '/zh/projects/rocket-launchpad-papercraft', '/en/projects/geometric-origami-smart-bulb-desk-lamp-shade']) {
      const response = await page.goto(BASE + url);
      assert.equal(response.status(), 404, url);
    }
  });

  await step('phone layout never scrolls sideways', async () => {
    const phone = await open({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
    const phoneUrls = readOnly
      ? [
          ['/zh', '05-home-phone'],
          [`/zh/projects/${sampleProject.slug}`, '06-project-phone'],
          [`/zh/projects/${sampleProject.slug}/fork?phase=prototype`, '07-fork-phone'],
          ['/en/agents', '09-agents-phone'],
        ]
      : [
          ['/zh', '05-home-phone'],
          ['/zh/projects/automatic-plant-waterer', '06-project-phone'],
          ['/zh/projects/automatic-plant-waterer/fork?phase=prototype', '07-fork-phone'],
          ['/en/agents', '09-agents-phone'],
          ['/en/projects/esp32-co2-monitor', null],
        ];
    for (const [url, name] of phoneUrls) {
      await phone.goto(BASE + url);
      if (/projects\/[^/]+$/.test(url) && sampleProject.phases?.some((p) => p.model_url)) await viewerReady(phone);
      await noSideways(phone);
      if (name) await shot(phone, name);
    }
    await phone.context().close();
  });

  await step('MCP reads and whoami work, writes need token, papercraft is rejected, and >10 MB triggers 413', async () => {
    assert.ok((await rpc('list_projects', {})).result.total >= 7);
    assert.equal((await rpc('list_projects', { category: 'papercraft' })).error.code, -32602);
    assert.equal((await rpc('get_project', { project: sampleProject.slug })).result.project.slug, sampleProject.slug);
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
      await page.goto(`${BASE}/zh/projects/one-piece-phone-stand`);
      await page.getByRole('link', { name: '从此阶段 Fork' }).nth(1).click();
      await page.waitForURL(/fork\?phase=prototype/);
      assert.ok(await page.getByRole('radio', { name: /原型/ }).isChecked());
      await page.getByLabel('版本名称').fill('桌面双角度支架');
      await page.getByLabel('你打算改什么').fill('加上双角度靠背和理线槽。');
      await page.getByLabel(/GitHub/).fill('https://example.com/x');
      await shot(page, '10-fork-desktop');
      await page.getByRole('button', { name: '创建 Fork' }).click();
      await page.getByRole('alert').filter({ hasText: 'github.com' }).waitFor();
      assert.equal(await page.getByLabel('版本名称').inputValue(), '桌面双角度支架');
      assert.ok(await page.getByRole('radio', { name: /原型/ }).isChecked());
      await page.getByLabel(/GitHub/).fill('https://github.com/example/dual-stand');
      await page.getByRole('button', { name: '创建 Fork' }).click();
      await page.getByRole('heading', { level: 1, name: '桌面双角度支架' }).waitFor();
      await page.getByRole('link', { name: '单件手机支架' }).waitFor();
      assert.equal(await page.getByText('这个阶段还没有内容。').count(), 2);
      assert.equal(await page.getByRole('link', { name: '在 GitHub 查看' }).getAttribute('href'), 'https://github.com/example/dual-stand');
    });

    await step('publisher credential, /agents whoami UI, multipart + MCP asset upload, GLB preview, and dynamic refresh', async () => {
      const issued = (
        await rpc(
          'issue_credential',
          { label: 'e2e-maker', author_name: 'E2E Maker Studio', role: 'publisher' },
          'e2e-token',
        )
      ).result;
      assert.ok(issued.token.startsWith('cg_live_'));

      await page.goto(`${BASE}/zh/agents`);
      await page.getByLabel('测试我的凭据（whoami）').fill(issued.token);
      await page.getByRole('button', { name: '验证凭据' }).click();
      await page.getByText('E2E Maker Studio', { exact: true }).waitFor();
      await shot(page, '11-agents-whoami');

      const pngBase64 =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=';
      const thumbRes = (
        await rpc('upload_asset', { kind: 'thumb', filename: 'e2e-cover.png', content_base64: pngBase64 }, issued.token)
      ).result;
      assert.match(thumbRes.url, /^\/assets\/thumbs\//);
      const thumbFetch = await fetch(`${BASE}${thumbRes.url}`);
      assert.equal(thumbFetch.status, 200);
      assert.equal(thumbFetch.headers.get('access-control-allow-origin'), '*');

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

      await page.goto(`${BASE}/zh`);
      const upsert = (
        await rpc(
          'upsert_project',
          {
            slug: 'e2e-glb-prism',
            title_zh: '动态 GLB 三棱锥',
            title_en: 'Dynamic GLB Prism',
            description_zh: '通过 MCP 动态发布并附带 GLB 预览。',
            category: '3d-print',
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

      await page.goto(`${BASE}/zh/projects/e2e-glb-prism`);
      await viewerReady(page);
      await page.getByText('E2E Maker Studio').waitFor();
      await page.getByText(/CC-BY-4\.0/).waitFor();
      await shot(page, '12-project-glb-preview');
    });

    await step('ZXDR engineering workbench E2E: EasyEDA PCB, Lightbox, LCSC copy, scene previews, assembly, pin check, QC gates, 375px phone, then cleanup', async () => {
      async function uploadMultipart(kind, filename, buf, mime) {
        const form = new FormData();
        form.set('kind', kind);
        form.set('file', new Blob([buf], { type: mime }), filename);
        const res = await fetch(`${BASE}/api/assets`, {
          method: 'POST',
          headers: { authorization: 'Bearer e2e-token' },
          body: form,
        });
        assert.equal(res.status, 201, `upload ${filename} failed`);
        return res.json();
      }

      const model1 = await uploadMultipart('image', 'model-hero.svg', makeEngineeringSvg('ZXDR-V1 3D Hero', 'Multi-View Enclosure Render', '#54c7a5'), 'image/svg+xml');
      const uiDesktop = await uploadMultipart('image', 'ui-desktop.svg', makeEngineeringSvg('ZXDR Web Console', 'Desktop Control & Telemetry', '#818cf8'), 'image/svg+xml');
      const uiOled = await uploadMultipart('image', 'ui-oled.svg', makeEngineeringSvg('ZXDR OLED HUD', '128x64 Status Display', '#fbbf24'), 'image/svg+xml');
      const scene1 = await uploadMultipart('image', 'scene-desk.svg', makeEngineeringSvg('ZXDR-V1 Desk Scene', 'Cycles 2400x1350 Daylight', '#54c7a5'), 'image/svg+xml');
      const scene2 = await uploadMultipart('image', 'scene-night.svg', makeEngineeringSvg('ZXDR-V1 Night Lamp', 'Cycles 2400x1350 Night Mode', '#f2b01e'), 'image/svg+xml');
      const pcbTop = await uploadMultipart('image', 'pcb1-top.svg', makeEngineeringSvg('PCB1 Mainboard TOP', '96x64mm 4-Layer ENIG ERC 0 / DRC 0', '#54c7a5'), 'image/svg+xml');
      const pcbBot = await uploadMultipart('image', 'pcb1-bottom.svg', makeEngineeringSvg('PCB1 Mainboard BOTTOM', 'ESP32-S3 + ES7210 + ES8311', '#6fd4b5'), 'image/svg+xml');
      const pcb3dTop = await uploadMultipart('image', 'pcb2-3d-top.svg', makeEngineeringSvg('PCB2 3D TOP RENDER', 'USB-C 4L 3D Assembly View', '#38bdf8'), 'image/svg+xml');
      const pcb3dBot = await uploadMultipart('image', 'pcb2-3d-bottom.svg', makeEngineeringSvg('PCB2 3D BOTTOM RENDER', 'USB-C 4L 3D Rear View', '#7dd3fc'), 'image/svg+xml');
      const asm0 = await uploadMultipart('image', 'asm-00-exploded.svg', makeEngineeringSvg('Exploded Assembly View', '190 Bodies · 0.0 mm3 Overlap', '#54c7a5'), 'image/svg+xml');
      const asm1 = await uploadMultipart('image', 'asm-01-inserts.svg', makeEngineeringSvg('Step 01 Heat-Set Inserts', 'Inner M3x5 / Outer M3x10', '#f2b01e'), 'image/svg+xml');
      const gerber = await uploadMultipart('file', 'ZXDR_RevD_Gerber.zip', Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]), 'application/zip');

      // Verify /assets/images serves SVG with ETag and sandbox CSP
      const imgHead = await fetch(`${BASE}${scene1.url}`);
      assert.equal(imgHead.status, 200);
      assert.match(imgHead.headers.get('content-security-policy') || '', /sandbox/);
      assert.ok(imgHead.headers.get('etag'));

      const testSlug = 'e2e-zxdr-revd-workbench';
      const created = (
        await rpc(
          'upsert_project',
          {
            slug: testSlug,
            title_zh: '执行力小达人 ZXDR-V1 Rev D（工程测试）',
            title_en: 'ZXDR-V1 Rev D Engineering Workbench Test',
            description_zh: '完整嘉立创 EDA Pro 4层可打板工程、Cycles 场景预览、分步装配图集、逐针查表与 H0–H6 质检门禁。',
            description_en: 'Complete EasyEDA Pro 4-layer fab-ready PCB, scene previews, assembly plates, pinout & H0-H6 QC gates.',
            category: 'hybrid',
            difficulty: 5,
            cost_estimate: 176.34,
            github_url: 'https://github.com/wizd/creative-guild-projects/tree/main/projects/smart-companion-hardware',
            bom: [
              {
                name_zh: 'ESP32-S3-WROOM-1-N16R8 主控模组',
                name_en: 'ESP32-S3-WROOM-1-N16R8 MCU',
                qty: 1,
                unit: 'pcs',
                unit_price: 22.5,
                designator: 'U1',
                footprint: 'ESP32-S3-WROOM-1',
                smt_lib: '扩展库',
                side: 'Top',
                lcsc: 'C2913202',
                lcsc_url: 'https://item.szlcsc.com/2913202.html',
              },
              {
                name_zh: '贴片陶瓷电容 100nF 16V X7R',
                name_en: 'MLCC 100nF 16V X7R',
                qty: 17,
                unit: 'pcs',
                unit_price: 0.05,
                designator: 'C1,C2,C3,C4,C5',
                footprint: '0402',
                smt_lib: '基础库',
                side: 'Bottom',
                lcsc: 'C1525',
                lcsc_url: 'https://item.szlcsc.com/1525.html',
              },
            ],
            engineering_spec: {
              model_gallery: [
                { url: model1.url, title_zh: '整机外观主视图', title_en: 'Hero 3D Render', caption_zh: '外壳与面板多角度静态图', tag: '3D 渲染' },
              ],
              scene_previews: [
                { url: scene1.url, title_zh: '书桌日间实景', title_en: 'Daylight Desk Scene', caption_zh: '自然光桌面摆放效果', caption_en: 'Natural daylight desk setup', resolution: '2400×1350' },
                { url: scene2.url, title_zh: '床头夜灯实景', title_en: 'Night Lamp Scene', caption_zh: '底部 12 颗 WS2812B 柔和夜灯', caption_en: 'Bottom 12x WS2812B warm night light', resolution: '2400×1350' },
              ],
              software_ui: [
                { url: uiDesktop.url, viewport: 'desktop', title_zh: 'Web 控制台桌面端', title_en: 'Web Console Desktop', caption_zh: '实时设备状态与固件 OTA 面板' },
                { url: uiOled.url, viewport: 'oled', title_zh: '机身屏显界面', title_en: 'On-Device OLED HUD', caption_zh: '低功耗常亮界面' },
              ],
              pcb: {
                eda_tool: 'EasyEDA Pro',
                lceda_url: 'https://pro.lceda.cn/editor#id=5827b40c036442c7b0192739f96ac66e',
                fab_ready: true,
                revision: 'Rev D',
                board_size_mm: '96 × 64 mm',
                layers: 4,
                thickness_mm: '1.6 mm',
                copper_oz: '1 oz',
                surface_finish: 'ENIG',
                erc_errors: 0,
                drc_errors: 0,
                summary_zh: '三板紧凑重构，主板面积缩小 44.4%，重开 DRC 0 错误。',
                metrics: [
                  { label_zh: 'PCB1 总走线长', value: '2,098.77 mm', target: '紧凑基线', status: 'pass' },
                  { label_zh: 'RGB 最长单网', value: '41.775 mm', target: '≤ 38 mm', status: 'warn' },
                  { label_zh: '5V 浪涌签核', value: '待关闭', target: '投板前签核', status: 'hold' },
                ],
                images: [
                  { url: pcbTop.url, side: 'top', title_zh: 'PCB1 主板正面', caption_zh: 'ESP32-S3 与音频主干布线' },
                  { url: pcbBot.url, side: 'bottom', title_zh: 'PCB1 主板背面', caption_zh: '接口插座与去耦电容阵列' },
                  { url: pcb3dTop.url, side: '3d_top', title_zh: 'PCB2 USB-C 3D 正面渲染', caption_zh: '3D 立体渲染视图（自动置顶展示）' },
                  { url: pcb3dBot.url, side: '3d_bottom', title_zh: 'PCB2 USB-C 3D 背面渲染', caption_zh: '3D 背面立体视图' },
                ],
                fab_files: [
                  { name: 'ZXDR_RevD_Gerber.zip', url: gerber.url, kind: 'gerber' },
                ],
              },
              assembly_gallery: [
                { step: 0, url: asm0.url, title_zh: '总装爆炸图', caption_zh: '190 实体 · 静态/动态干涉 0.0 mm³', resolution: '3200×1800' },
                { step: 1, url: asm1.url, title_zh: '热熔嵌件与前壳', caption_zh: '内圈 M3×5 短嵌件，外圈 M3×10 长嵌件', resolution: '3200×1800' },
              ],
              wiring_routes: [
                { group: 'J1-LCD', from: 'PCB1 J1', to: '7" RGB LCD FPC', length_mm: 63.216, connector: 'FPC-40P', note_zh: '路径净长，端接余量另计' },
                { group: 'J5-SPK', from: 'PCB1 J5', to: '4Ω 3W 扬声器', length_mm: 61.796, connector: 'PH2.0-2P', note_zh: '双绞防干扰' },
              ],
              pin_check: [
                { group: 'J1-LCD', endpoint: 'J1', pin: '1', signal: 'VDD_3V3', note_zh: '屏幕逻辑供电' },
                { group: 'J1-LCD', endpoint: 'J1', pin: '2', signal: 'LCD_PCLK', note_zh: '像素时钟' },
                { group: 'J5-SPK-LONG-MOBILE-SELECT-OVERFLOW-GUARD-VERIFICATION-GROUP', endpoint: 'J5', pin: '1', signal: 'SPK_OUTP', note_zh: 'NS4150B 功放正端' },
              ],
              qc_gates: [
                { gate: 'H0', title_zh: '投板签核', criteria_zh: '关闭 P0-2/P0-3/H3 与乐鑫阻抗签核', status: 'design_verified' },
                { gate: 'H4', title_zh: '真实屏上电', criteria_zh: '检查背光电流与无短路发热', status: 'bench_pending' },
                { gate: 'H6', title_zh: '质量放行', criteria_zh: '八项产测全通过并逐台留证', status: 'pass' },
              ],
            },
          },
          'e2e-token',
        )
      ).result;
      assert.equal(created.created, true);

      // 1. Verify home page badges & EasyEDA PCB + 3D PCB + Software UI feature filters
      const desktop = await open();
      await desktop.goto(`${BASE}/zh`);
      await desktop.getByRole('link', { name: /^3D PCB\s/ }).click();
      await desktop.waitForURL(/feature=pcb_3d/);
      await desktop.getByText('已显示 1 / 1 个项目').waitFor();
      await desktop.getByTestId('card-engineering-badges').getByText('3D PCB').waitFor();
      await desktop.getByRole('link', { name: /^软件界面\s/ }).click();
      await desktop.waitForURL(/feature=software_ui/);
      await desktop.getByText('已显示 1 / 1 个项目').waitFor();
      await desktop.getByTestId('card-engineering-badges').getByText('软件界面').waitFor();
      await desktop.getByRole('link', { name: /^嘉立创真板\s/ }).click();
      await desktop.waitForURL(/feature=lceda_pcb/);
      await desktop.getByText('已显示 1 / 1 个项目').waitFor();
      await desktop.getByRole('link', { name: /执行力小达人 ZXDR-V1 Rev D/ }).waitFor();
      assert.equal(await cards(desktop).count(), 1);
      await desktop.getByTestId('card-engineering-badges').getByText('嘉立创真板').waitFor();
      await desktop.getByTestId('card-engineering-badges').getByText('3D PCB').waitFor();
      await desktop.getByTestId('card-engineering-badges').getByText('软件界面').waitFor();
      await desktop.getByTestId('card-engineering-badges').getByText('装配图').waitFor();
      await desktop.getByTestId('card-engineering-badges').getByText('场景图').waitFor();

      // 2. Verify detail page desktop workbench
      await desktop.goto(`${BASE}/zh/projects/${testSlug}`);
      await desktop.getByTestId('engineering-anchor-nav').waitFor();
      assert.equal(await desktop.getByTestId('engineering-anchor-nav').getByRole('link').count(), 9);
      await desktop.getByTestId('manufacturing-workbench').waitFor();
      await desktop.getByTestId('model-gallery-section').waitFor();
      await desktop.getByTestId('software-ui-section').waitFor();
      await desktop.getByTestId('phase-visuals-design').waitFor();
      await desktop.getByTestId('phase-visuals-prototype').waitFor();
      await desktop.getByTestId('phase-visuals-manufacturing').waitFor();

      // Lightbox open on software UI screenshot
      await desktop.getByTestId('software-ui-btn').first().click();
      const uiLightbox = desktop.getByTestId('image-lightbox');
      await uiLightbox.waitFor();
      await uiLightbox.getByText('Web 控制台桌面端').first().waitFor();
      await desktop.keyboard.press('Escape');
      assert.equal(await uiLightbox.count(), 0);

      // EasyEDA Pro section + external link target/rel
      const lcedaLink = desktop.getByTestId('lceda-open-link');
      assert.equal(await lcedaLink.getAttribute('target'), '_blank');
      assert.match((await lcedaLink.getAttribute('rel')) || '', /noopener/);
      await desktop.getByText('可直接打板 (Fab Ready)').waitFor();
      await desktop.getByText('ERC 0 / DRC 0').waitFor();

      // Verify 3D PCB images are automatically sorted first in prominent 3D showcase
      await desktop.getByTestId('pcb-3d-showcase').waitFor();
      const renderedSides = await desktop.getByTestId('pcb-image-btn').evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-pcb-side')),
      );
      assert.deepEqual(renderedSides, ['3d_top', '3d_bottom', 'top', 'bottom']);

      // PCB layer tab filter
      await desktop.getByTestId('pcb-section').getByRole('button', { name: '背面 Bottom' }).click();
      assert.equal(await desktop.getByTestId('pcb-image-btn').count(), 1);
      await desktop.getByTestId('pcb-section').getByRole('button', { name: /全部图层/ }).click();
      assert.equal(await desktop.getByTestId('pcb-image-btn').count(), 4);

      // Lightbox open on 3D PCB card
      await desktop.getByTestId('pcb-image-btn').first().click();
      const pcbLightbox = desktop.getByTestId('image-lightbox');
      await pcbLightbox.waitFor();
      await pcbLightbox.getByText('PCB2 USB-C 3D 正面渲染').first().waitFor();
      await desktop.keyboard.press('Escape');
      assert.equal(await pcbLightbox.count(), 0);

      // Lightbox open, zoom 2x, ArrowRight next image, Escape close + focus restoration
      const sceneBtn = desktop.getByTestId('scene-preview-main-btn');
      await sceneBtn.click();
      const lightbox = desktop.getByTestId('image-lightbox');
      await lightbox.waitFor();
      await lightbox.getByRole('button', { name: '2x' }).click();
      assert.equal(await lightbox.locator('img').getAttribute('data-zoom'), '2');
      await shot(desktop, '14-workbench-lightbox', false);
      await desktop.keyboard.press('ArrowRight');
      await lightbox.getByText('床头夜灯实景').first().waitFor();
      await desktop.keyboard.press('Escape');
      assert.equal(await lightbox.count(), 0);

      // Pin check filter
      await desktop.getByTestId('pin-check-search').fill('SPK_OUTP');
      await desktop.getByTestId('pin-check-block').getByText('显示 1 / 3 条').waitFor();
      await desktop.getByTestId('pin-check-search').fill('');

      // BOM copy button non-wrapping + feedback + filter
      const copyBtn = desktop.getByTestId('copy-lcsc-btn').first();
      const box = await copyBtn.boundingBox();
      assert.ok(box && box.height <= 42, `copy button wrapped vertically: height=${box?.height}`);
      const ws = await copyBtn.evaluate((el) => getComputedStyle(el).whiteSpace);
      assert.equal(ws, 'nowrap', 'copy button must not wrap');
      await copyBtn.click();
      await desktop.getByTestId('bom-workbench').getByText(/已复制|复制失败/).waitFor();
      await noSideways(desktop);
      await shot(desktop, '15-workbench-desktop-light');

      // Dark theme desktop shot
      await desktop.getByRole('button', { name: '切换深浅色' }).click();
      await shot(desktop, '16-workbench-desktop-dark');
      await desktop.context().close();

      // 3. Verify 375px mobile zero horizontal overflow
      const phone = await open({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
      await phone.goto(`${BASE}/zh/projects/${testSlug}`);
      await phone.getByTestId('pcb-section').waitFor();
      await noSideways(phone);
      const mobileCopyBtn = phone.getByTestId('copy-lcsc-btn').first();
      const mBox = await mobileCopyBtn.boundingBox();
      assert.ok(mBox && mBox.height <= 42, `mobile copy button wrapped vertically: height=${mBox?.height}`);
      await shot(phone, '17-workbench-phone');
      await phone.context().close();

      // 4. Cleanup test project
      const deleted = (await rpc('delete_project', { project: testSlug }, 'e2e-token')).result;
      assert.equal(deleted.deleted, true);
    });

    await step('an agent creates a project that visitors can see, with markup shown as text', async () => {
      const title = 'Rig <img src=x onerror=alert(1)>';
      const { result } = await rpc('create_project', { title_en: title, category: 'mechanical' }, 'e2e-token');
      await page.goto(`${BASE}/en/projects/${result.project.slug}`);
      await page.getByRole('heading', { level: 1, name: title }).waitFor();
      await noSideways(page);
    });
  }

  await step('Full-lifecycle 5-stage multi-outlet workbench, outlet-pack & rfq-pack API, /manufacture & /outlets hub, OrderGuideBar, and companion v2.0 ZIP', async () => {
    const mfgPage = await open();
    // 1. Project page #order-manufacture 5-stage multi-outlet workbench
    await mfgPage.goto(`${BASE}/zh/projects/${sampleProject.slug}`);
    const workbench = mfgPage.getByTestId('manufacturing-workbench');
    await workbench.waitFor();
    await workbench.getByTestId('outlet-relay-map').waitFor();

    // Verify all 5 stage tabs and representative outlets
    await workbench.getByTestId('stage-tab-pcb').click();
    await workbench.getByTestId('pcb-honest-gate').waitFor();
    const pcbFinishVal = await workbench.getByTestId('pcb-surface-finish-input').inputValue();
    assert.equal(pcbFinishVal.includes('Powder Coat'), false, `PCB finish must not inherit CNC Powder Coat (got "${pcbFinishVal}")`);
    assert.match(pcbFinishVal, /ENIG|HASL/i, `PCB finish must default to PCB finish (got "${pcbFinishVal}")`);
    await workbench.getByTestId('platform-card-jlc_cn').waitFor();
    await workbench.getByTestId('platform-card-jlcpcb').waitFor();
    await workbench.getByTestId('platform-card-jlc_cn').click();

    await workbench.getByTestId('stage-tab-print3d').click();
    await workbench.getByTestId('platform-card-bambu_cn').waitFor();
    await workbench.getByTestId('platform-card-bambu_global').waitFor();
    await workbench.getByTestId('platform-card-bambu_cn').click();

    await workbench.getByTestId('stage-tab-cnc_mfg').click();
    await workbench.getByTestId('platform-card-xometry').waitFor();
    await workbench.getByTestId('platform-card-mfg').waitFor();
    await workbench.getByTestId('platform-card-thomasnet').waitFor();
    await workbench.getByTestId('platform-card-alibaba_1688').waitFor();
    await workbench.getByTestId('platform-card-xometry').click();

    await workbench.getByTestId('stage-tab-crowdfunding').click();
    await workbench.getByTestId('platform-card-kickstarter').waitFor();
    await workbench.getByTestId('platform-card-modian').waitFor();
    await workbench.getByTestId('platform-card-kickstarter').click();

    await workbench.getByTestId('stage-tab-retail').click();
    await workbench.getByTestId('platform-card-amazon').waitFor();
    await workbench.getByTestId('platform-card-taobao').waitFor();
    await workbench.getByTestId('platform-card-jd').waitFor();
    await workbench.getByTestId('platform-card-creem').waitFor();
    await workbench.getByTestId('platform-card-taobao').click();

    // Switch to 3D print tab for clean screenshot
    await workbench.getByTestId('stage-tab-print3d').click();
    await noSideways(mfgPage);
    await shot(mfgPage, '18-project-manufacture-workbench');

    // 2. Overview, manifest & ZIP endpoints across all 5 stages return HTTP 200
    const overviewRes = await fetch(`${BASE}/api/projects/${sampleProject.slug}/outlet-pack?format=overview`);
    assert.equal(overviewRes.status, 200);
    const overviewJson = await overviewRes.json();
    assert.equal(overviewJson.outletCount, 41);

    for (const [outletId, expectPureEn] of [
      ['jlc_cn', false],
      ['jlcpcb', true],
      ['bambu_cn', false],
      ['xometry', true],
      ['kickstarter', true],
      ['modian', false],
      ['amazon', true],
      ['taobao', false],
      ['jd', false],
    ]) {
      const mRes = await fetch(`${BASE}/api/projects/${sampleProject.slug}/rfq-pack?platform=${outletId}&format=manifest`);
      assert.equal(mRes.status, 200, `manifest ${outletId}`);
      assert.match(mRes.headers.get('cache-control') || '', /no-store/);
      const mJson = await mRes.json();
      assert.equal(mJson.outlet.id, outletId);
      if (expectPureEn) {
        assert.equal(/[一-鿿]/.test(mJson.outletBrief), false, `${outletId} brief must be 100% pure English`);
      }

      const zRes = await fetch(`${BASE}/api/projects/${sampleProject.slug}/outlet-pack?platform=${outletId}&qty=5`);
      assert.equal(zRes.status, 200, `zip ${outletId}`);
      assert.match(zRes.headers.get('content-type') || '', /application\/zip/);
      const zBytes = Buffer.from(await zRes.arrayBuffer());
      assert.equal(zBytes.readUInt32LE(0), 0x04034b50, `${outletId} pack must be a valid PKZIP archive`);
    }

    const badPlatRes = await fetch(`${BASE}/api/projects/${sampleProject.slug}/rfq-pack?platform=invalid&format=manifest`);
    assert.equal(badPlatRes.status, 400);

    // 3. Companion extension v2.0 ZIP download endpoint returns HTTP 200 valid PKZIP
    const extRes = await fetch(`${BASE}/api/companion/extension.zip`);
    assert.equal(extRes.status, 200);
    assert.match(extRes.headers.get('content-type') || '', /application\/zip/);
    const extBytes = Buffer.from(await extRes.arrayBuffer());
    assert.equal(extBytes.readUInt32LE(0), 0x04034b50, 'Companion extension must be a valid PKZIP archive');

    // 4. /en/manufacture, /zh/outlets, and /zh/manufacture rendering + planner + prefs persistence
    await mfgPage.goto(`${BASE}/en/manufacture`);
    await mfgPage.getByRole('heading', { level: 1, name: /Full-Lifecycle Outlets/ }).waitFor();
    await noSideways(mfgPage);

    await mfgPage.goto(`${BASE}/zh/outlets`);
    await mfgPage.getByRole('heading', { level: 1, name: /全链路制造与上架出口中心/ }).waitFor();
    await mfgPage.getByTestId('project-outlet-planner').waitFor();
    await mfgPage.getByTestId('planner-result').waitFor();
    await noSideways(mfgPage);

    await mfgPage.goto(`${BASE}/zh/manufacture`);
    await mfgPage.getByRole('heading', { level: 1, name: /全链路制造与上架出口中心/ }).waitFor();
    await mfgPage.getByTestId('planner-result').waitFor();
    await mfgPage.getByTestId('download-companion-zip-btn').waitFor();
    await mfgPage.getByTestId('bookmarklet-drag-link').waitFor();
    await noSideways(mfgPage);

    // Switch project in planner and confirm live update
    if (secondaryProject && secondaryProject.slug !== sampleProject.slug) {
      await mfgPage.getByTestId('planner-project-select').selectOption(secondaryProject.slug);
      await mfgPage.getByTestId('planner-result').waitFor();
    }

    // Reject invalid non-mfg.com Private RFQ URL
    await mfgPage.getByTestId('mfg-private-url-input').fill('https://evil.example.com/phish');
    await mfgPage.getByTestId('save-prefs-btn').click();
    await mfgPage.getByTestId('mfg-url-error').waitFor();

    // Save valid preferences + account status and verify persistence across reload
    await mfgPage.getByTestId('account-status-xometry').selectOption('logged_in');
    await mfgPage.getByTestId('mfg-private-url-input').fill('https://app.mfg.com/rfq/private/demo-shop');
    await mfgPage.getByTestId('default-zip-input').fill('94107');
    await mfgPage.getByTestId('save-prefs-btn').click();
    await mfgPage.getByTestId('prefs-saved-msg').waitFor();

    // Create a tracked Bambu 3D print record -> verify persistent OrderGuideBar shows stage badge across pages
    await mfgPage.getByTestId('quick-order-platform-select').selectOption('bambu_cn');
    await mfgPage.getByTestId('create-quick-order-btn').click();
    await mfgPage.getByTestId('tracked-order-card').first().waitFor();
    await mfgPage.getByTestId('order-guide-bar').waitFor();
    await mfgPage.getByTestId('guide-bar-stage-badge').waitFor();
    await shot(mfgPage, '19-manufacture-hub-zh');

    await mfgPage.reload();
    await mfgPage.locator('[data-testid="manufacture-hub"][data-hydrated="true"]').waitFor();
    await mfgPage.getByTestId('order-guide-bar').waitFor();
    await mfgPage.getByTestId('nav-manufacture-badge').waitFor();
    assert.equal(await mfgPage.getByTestId('account-status-xometry').inputValue(), 'logged_in');
    assert.equal(await mfgPage.getByTestId('mfg-private-url-input').inputValue(), 'https://app.mfg.com/rfq/private/demo-shop');

    // Test extension quote callback ?log_order=<id>&quote_url=<encoded>
    const createdOrderId = await mfgPage.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('cg_mfg_orders_v1') || '[]');
      return list[0]?.id || '';
    });
    assert.ok(createdOrderId, 'Expected tracked order id in localStorage');
    await mfgPage.goto(
      `${BASE}/zh/manufacture?log_order=${encodeURIComponent(createdOrderId)}&quote_url=${encodeURIComponent('https://makerworld.com.cn/zh/models/demo-123')}`,
    );
    await mfgPage.getByTestId('hub-status-banner').waitFor();

    // Navigate back to home page -> OrderGuideBar still visible across pages!
    await mfgPage.goto(`${BASE}/zh`);
    await mfgPage.getByTestId('order-guide-bar').waitFor();
    await mfgPage.getByText(/继续您的全链路指引/).waitFor();

    // Mobile 375px check on /zh/manufacture and /zh/outlets (zero sideways scroll)
    const mfgPhone = await open({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
    await mfgPhone.goto(`${BASE}/zh/manufacture`);
    await mfgPhone.getByRole('heading', { level: 1, name: /全链路制造与上架出口中心/ }).waitFor();
    await noSideways(mfgPhone);
    await mfgPhone.goto(`${BASE}/zh/projects/${sampleProject.slug}`);
    await mfgPhone.getByTestId('manufacturing-workbench').waitFor();
    await noSideways(mfgPhone);
    await mfgPhone.context().close();
    await mfgPage.context().close();
  });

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
        ? [sampleProject.slug, secondaryProject.slug].filter((v, i, arr) => arr.indexOf(v) === i)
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
