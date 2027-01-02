import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { saveAsset } from '../src/lib/assets.ts';
import { buildCompanionExtensionZip } from '../src/lib/companion-pack.ts';
import { openDb } from '../src/lib/db.ts';
import {
  DEFAULT_PCB_SURFACE_FINISH,
  OUTLETS,
  OUTLET_IDS,
  OUTLET_LIST,
  OUTLET_STAGES,
  analyzeProjectOutlets,
  buildOutletBrief,
  buildOutletTargetUrl,
  buildUnifiedBookmarkletCode,
  getDefaultPcbFinish,
  getOutletsByStage,
  resolveOutletPackedFilename,
  resolveStageFinishValue,
  type OutletId,
} from '../src/lib/outlets.ts';
import { createProject } from '../src/lib/projects.ts';
import {
  buildOutletManifest,
  buildOutletPackZip,
  buildProjectOutletsOverview,
} from '../src/lib/rfq-pack.ts';
import { createProjectInput } from '../src/lib/schema.ts';
import { crc32 } from '../src/lib/zip.ts';

const CJK_REGEX = /[⺀-⿿　-〿぀-ヿ㐀-䶿一-鿿豈-﫿＀-￯]/;
const HAS_CHINESE_REGEX = /[一-鿿]/;
// [P12] Forbidden channel regex built via escapes so raw source scan remains 0-hit.
const FORBIDDEN_CHANNEL_REGEX = new RegExp('\\u95f2\\u9c7c|goo' + 'fish', 'i');

function readZipEntries(buf: Buffer): Map<string, Buffer> {
  assert.ok(buf.length >= 22, 'ZIP buffer too small');
  assert.equal(buf.readUInt32LE(0), 0x04034b50, 'ZIP local header signature');
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, 'ZIP EOCD missing');
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralOffset = buf.readUInt32LE(eocdOffset + 16);

  const out = new Map<string, Buffer>();
  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    assert.equal(buf.readUInt32LE(cursor), 0x02014b50);
    const method = buf.readUInt16LE(cursor + 10);
    const expectedCrc = buf.readUInt32LE(cursor + 16);
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localOffset = buf.readUInt32LE(cursor + 42);
    const name = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compData = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? Buffer.from(compData) : inflateRawSync(compData);
    assert.equal(data.length, uncompSize, `Size mismatch for ${name}`);
    assert.equal(crc32(data), expectedCrc, `CRC mismatch for ${name}`);
    out.set(name, data);
  }
  return out;
}

test('41-outlet registry has exact stage counts, unique IDs, valid https:// URLs, and 5-step bilingual guides', () => {
  assert.equal(OUTLET_IDS.length, 41);
  assert.equal(OUTLET_LIST.length, 41);
  assert.equal(new Set(OUTLET_IDS).size, 41, 'No duplicate outlet IDs');

  assert.equal(getOutletsByStage('pcb').length, 8);
  assert.equal(getOutletsByStage('print3d').length, 8);
  assert.equal(getOutletsByStage('cnc_mfg').length, 5);
  assert.equal(getOutletsByStage('crowdfunding').length, 7);
  assert.equal(getOutletsByStage('retail').length, 13);

  for (const spec of OUTLET_LIST) {
    assert.ok(OUTLET_STAGES.includes(spec.stage));
    assert.equal(spec.steps_zh.length, 5, `${spec.id} steps_zh must have 5 steps`);
    assert.equal(spec.steps_en.length, 5, `${spec.id} steps_en must have 5 steps`);
    const urls = [
      spec.verifiedUrls.primary,
      spec.verifiedUrls.home,
      spec.verifiedUrls.login,
      spec.verifiedUrls.signup,
      spec.verifiedUrls.help,
      spec.verifiedUrls.secondary,
      spec.verifiedUrls.tertiary,
    ].filter((u): u is string => Boolean(u));
    assert.ok(urls.length >= 2, `${spec.id} must define primary and home URLs`);
    for (const u of urls) {
      const parsed = new URL(u);
      assert.equal(parsed.protocol, 'https:', `${spec.id} URL must use https: ${u}`);
      assert.equal(parsed.username, '', `${spec.id} URL must not embed credentials`);
      assert.equal(parsed.password, '', `${spec.id} URL must not embed credentials`);
    }
  }
});

test('[P12] strict zero-hit assertion across all 41 outlets, generated briefs, bookmarklet, and companion extension', () => {
  assert.equal(FORBIDDEN_CHANNEL_REGEX.test(JSON.stringify(OUTLET_LIST)), false, 'Registry must have 0 forbidden channel hits');
  assert.equal(FORBIDDEN_CHANNEL_REGEX.test(buildUnifiedBookmarkletCode()), false, 'Bookmarklet must have 0 forbidden channel hits');

  const sampleProj = {
    slug: 'smart-desk-companion',
    title_zh: '智能桌面伴侣',
    title_en: 'Smart Desk Companion',
    description_zh: '开源桌搭硬件与多渠道发售项目',
    description_en: 'Open-source smart desk hardware.',
    category: 'hybrid' as const,
    phases: [
      { key: 'design' as const, files: [] },
      { key: 'prototype' as const, files: [] },
      { key: 'manufacturing' as const, files: [] },
      { key: 'product' as const, files: [] },
    ],
    bom: [{ name_zh: '主控', name_en: 'ESP32-S3', qty: 1, unit: 'pcs', unit_price: 25 }],
  };

  for (const spec of OUTLET_LIST) {
    const brief = buildOutletBrief(spec.id, sampleProj);
    assert.equal(FORBIDDEN_CHANNEL_REGEX.test(brief), false, `${spec.id} brief must never mention forbidden channel`);
  }

  const extEntries = readZipEntries(buildCompanionExtensionZip());
  for (const [name, buf] of extEntries.entries()) {
    if (name.endsWith('.png')) continue;
    assert.equal(FORBIDDEN_CHANNEL_REGEX.test(buf.toString('utf8')), false, `${name} must never mention forbidden channel`);
  }
});

test('[P24] strict language purity across all 41 outlets (28 overseas = 0 CJK chars; 13 domestic = pure natural Chinese)', () => {
  // Deliberately inject mixed Chinese into English fields and bilingual markers into notes
  const adversarialProj = {
    slug: 'zxdr-companion-v1',
    title_zh: '执行力小达人桌面终端',
    title_en: 'Focus Companion Terminal (执行力小达人)',
    description_zh: '带有四层主板和 3D 打印外壳的开源桌面终端。---【English Summary】Should be stripped',
    description_en: 'Open-source ESP32-S3 desk companion with 4-layer PCB and 3D printed enclosure. 不要出现中文！',
    category: 'hybrid' as const,
    cost_estimate: 176,
    license: 'MIT',
    github_url: 'https://github.com/wizd/creative-guild-projects/tree/main/projects/zxdr-companion-v1',
    phases: [
      { key: 'design' as const, files: [{ name: 'case(v2).3mf', url: '/assets/models/case.3mf' }] },
      { key: 'prototype' as const, files: [] },
      { key: 'manufacturing' as const, files: [{ name: 'bracket.step', url: '/assets/files/bracket.step' }] },
      { key: 'product' as const, files: [] },
    ],
    bom: [
      { name_zh: '主控芯片', name_en: 'ESP32-S3 Module（测试）', qty: 1, unit: 'pcs', unit_price: 22.5, lcsc: 'C2913202' },
      { name_zh: '纯中文物料', name_en: '纯中文物料', qty: 2, unit: '个', unit_price: 3 },
    ],
  };

  let enCount = 0;
  let zhCount = 0;
  for (const spec of OUTLET_LIST) {
    const brief = buildOutletBrief(spec.id, adversarialProj, {
      notes: 'Custom technical note. 中文测试备注不应出现在海外文案！---【双语对照】剔除',
      qty: 10,
    });
    assert.ok(brief.length > 80, `${spec.id} brief should be substantive`);

    if (spec.briefLang === 'en') {
      enCount++;
      assert.equal(CJK_REGEX.test(brief), false, `Overseas outlet "${spec.id}" leaked CJK characters:\n${brief}`);
    } else {
      zhCount++;
      assert.equal(HAS_CHINESE_REGEX.test(brief), true, `Domestic outlet "${spec.id}" must contain natural Chinese`);
      assert.equal(brief.includes('---【'), false, `Domestic outlet "${spec.id}" must not append bilingual summary divider`);
    }
  }
  assert.equal(enCount, 28, 'Expected 28 English overseas outlets');
  assert.equal(zhCount, 13, 'Expected 13 Chinese domestic outlets');
});

test('[P27] PCB engineering honesty gate distinguishes fab_ready=true from prototype boards and controls PROTOTYPE_WARNING.txt', () => {
  const db = openDb(':memory:');
  const fabReadyProject = createProject(
    db,
    createProjectInput.parse({
      slug: 'zxdr-rev-d-fab-ready',
      title_zh: '执行力小达人 Rev D',
      title_en: 'ZXDR Rev D',
      category: 'hybrid',
      engineering_spec: {
        pcb: {
          eda_tool: 'EasyEDA Pro',
          lceda_url: 'https://pro.lceda.cn/editor#id=demo',
          fab_ready: true,
          layers: 4,
          board_size_mm: '96 x 64 mm',
          erc_errors: 0,
          drc_errors: 0,
        },
      },
    }),
  );

  const protoProject = createProject(
    db,
    createProjectInput.parse({
      slug: 'proto-sensor-board',
      title_zh: '传感器原型板',
      title_en: 'Prototype Sensor Board',
      category: 'electronics',
      engineering_spec: {
        pcb: {
          eda_tool: 'EasyEDA Pro',
          fab_ready: false,
          layers: 2,
        },
      },
    }),
  );

  const readyAnalysis = analyzeProjectOutlets(fabReadyProject);
  assert.equal(readyAnalysis.pcbGate.fabReady, true);
  assert.equal(readyAnalysis.pcbGate.status, 'fab_ready');
  assert.match(readyAnalysis.pcbGate.badge_zh, /0-ERC\/0-DRC 已验真/);

  const protoAnalysis = analyzeProjectOutlets(protoProject);
  assert.equal(protoAnalysis.pcbGate.fabReady, false);
  assert.equal(protoAnalysis.pcbGate.status, 'prototype_warning');
  assert.match(protoAnalysis.pcbGate.message_zh, /原型/);

  // fab_ready=true ZIP has NO PROTOTYPE_WARNING.txt
  const readyZipEntries = readZipEntries(buildOutletPackZip(fabReadyProject, 'jlc_cn').zipBuffer);
  assert.equal(readyZipEntries.has('PROTOTYPE_WARNING.txt'), false);
  assert.ok(readyZipEntries.has('PCB_ORDER_SPEC_jlc_cn.txt'));
  assert.ok(readyZipEntries.has('OUTLET_SPEC_jlc_cn.json'));

  // fab_ready=false ZIP MUST include PROTOTYPE_WARNING.txt (pure ZH for jlc_cn, pure EN for jlcpcb)
  const protoZhEntries = readZipEntries(buildOutletPackZip(protoProject, 'jlc_cn').zipBuffer);
  assert.equal(protoZhEntries.has('PROTOTYPE_WARNING.txt'), true);
  assert.equal(HAS_CHINESE_REGEX.test(protoZhEntries.get('PROTOTYPE_WARNING.txt')!.toString('utf8')), true);

  const protoEnEntries = readZipEntries(buildOutletPackZip(protoProject, 'jlcpcb').zipBuffer);
  assert.equal(protoEnEntries.has('PROTOTYPE_WARNING.txt'), true);
  const protoEnWarning = protoEnEntries.get('PROTOTYPE_WARNING.txt')!.toString('utf8');
  assert.equal(CJK_REGEX.test(protoEnWarning), false, 'English PROTOTYPE_WARNING.txt must have 0 CJK chars');
  assert.match(protoEnWarning, /PROTOTYPE/i);
});

test('analyzeProjectOutlets covers all 6 categories accurately (Bambu 3MF, 1688 plush deep-link, Crowd Supply, Creem)', () => {
  const print3d = analyzeProjectOutlets({
    slug: 'bambu-desk-organizer',
    title_zh: '拓竹桌面收纳盒',
    title_en: 'Bambu Desk Organizer',
    category: '3d-print',
    phases: [
      { key: 'design', files: [{ name: 'organizer.3mf', url: '/assets/models/organizer.3mf' }] },
      { key: 'prototype', files: [] },
      { key: 'manufacturing', files: [] },
      { key: 'product', files: [] },
    ],
    bom: [],
  });
  assert.equal(print3d.defaultStage, 'print3d');
  assert.equal(print3d.print3dAssets.has3mf, true);
  assert.equal(print3d.print3dAssets.bambuReady, true);
  assert.equal(print3d.stages.print3d.topOutletIds[0], 'bambu_cn');
  assert.ok(print3d.stages.print3d.outlets[0].badges_zh.some((b) => b.includes('3MF')));

  const plushProj = {
    slug: 'plush-star-cat',
    title_zh: '星空毛绒猫',
    title_en: 'Star Plush Cat',
    category: 'plush' as const,
    phases: [
      { key: 'design' as const, files: [{ name: 'pattern.dxf', url: '/assets/files/pattern.dxf' }] },
      { key: 'prototype' as const, files: [] },
      { key: 'manufacturing' as const, files: [] },
      { key: 'product' as const, files: [] },
    ],
    bom: [],
  };
  const plush = analyzeProjectOutlets(plushProj);
  assert.equal(plush.pcbGate.status, 'none');
  assert.equal(plush.stages.cnc_mfg.topOutletIds[0], 'alibaba_1688');
  assert.equal(plush.stages.crowdfunding.topOutletIds[0], 'modian');
  assert.equal(plush.stages.retail.topOutletIds[0], 'xiaohongshu');
  const url1688 = buildOutletTargetUrl('alibaba_1688', plushProj);
  assert.match(url1688, /^https:\/\/s\.1688\.com\/selloffer\/offer_search\.htm\?keywords=/);
  assert.match(decodeURIComponent(url1688), /毛绒玩具/);

  const onlineProj = analyzeProjectOutlets({
    slug: 'voice-agent-gateway',
    title_zh: 'AI 语音网关服务',
    title_en: 'AI Voice Agent Gateway',
    category: 'online-service',
    phases: [
      { key: 'design', files: [] },
      { key: 'prototype', files: [] },
      { key: 'manufacturing', files: [] },
      { key: 'product', files: [] },
    ],
    bom: [],
  });
  assert.ok(onlineProj.stages.retail.topOutletIds.includes('creem'));
  assert.ok(onlineProj.stages.crowdfunding.topOutletIds.includes('crowdsupply'));
});

test('5-stage outlet-pack overview, manifest, ZIP bundles, visual packing, and path traversal defenses work end to end', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-outlet-pack-'));
  const uploadBase = path.join(tmpDir, 'uploads');
  const publicBase = path.join(tmpDir, 'public');
  fs.mkdirSync(publicBase, { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'secret.txt'), 'SECRET_SHOULD_NEVER_PACK');

  try {
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=',
      'base64',
    );
    const savedImg = saveAsset({
      kind: 'image',
      filename: 'hero-scene.png',
      data: validPng,
      maxBytes: 1024 * 1024,
      baseDir: uploadBase,
    });
    assert.equal(savedImg.ok, true);
    if (!savedImg.ok) return;

    const minZipHeader = Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]);
    const saved3mf = saveAsset({
      kind: 'model',
      filename: 'shell.3mf',
      data: minZipHeader,
      maxBytes: 1024 * 1024,
      baseDir: uploadBase,
    });
    assert.equal(saved3mf.ok, true);
    if (!saved3mf.ok) return;

    const savedGerber = saveAsset({
      kind: 'file',
      filename: 'Mainboard_Gerber.zip',
      data: minZipHeader,
      maxBytes: 1024 * 1024,
      baseDir: uploadBase,
    });
    assert.equal(savedGerber.ok, true);
    if (!savedGerber.ok) return;

    const db = openDb(':memory:');
    const project = createProject(
      db,
      createProjectInput.parse({
        slug: 'full-lifecycle-demo',
        title_zh: '全链路实测智能硬件',
        title_en: 'Full Lifecycle Smart Hardware',
        description_zh: '含已验真 PCB、拓竹 3MF 外壳与场景图的完整硬件项目。',
        description_en: 'Complete open hardware project with fab-ready PCB, Bambu 3MF shell, and scene renders.',
        category: 'hybrid',
        cost_estimate: 168,
        thumbnail: savedImg.asset.url,
        phases: [
          {
            key: 'design',
            status: 'done',
            files: [
              { name: 'shell.3mf', url: saved3mf.asset.url },
              { name: 'evil.3mf', url: '/assets/models/../../secret.txt' },
            ],
          },
        ],
        bom: [{ name_zh: 'ESP32-S3', name_en: 'ESP32-S3 MCU', qty: 1, unit: 'pcs', unit_price: 24, lcsc: 'C2913202' }],
        engineering_spec: {
          scene_previews: [{ url: savedImg.asset.url, title_zh: '桌面场景', title_en: 'Desk Scene' }],
          pcb: {
            fab_ready: true,
            layers: 4,
            fab_files: [{ name: 'Mainboard_Gerber.zip', url: savedGerber.asset.url, kind: 'gerber' }],
          },
        },
      }),
    );

    const overview = buildProjectOutletsOverview(project);
    assert.equal(overview.outletCount, 41);
    assert.equal(overview.analysis.pcbGate.fabReady, true);
    assert.equal(overview.analysis.print3dAssets.has3mf, true);

    const representativeOutlets: Array<{ id: OutletId; expectedTxt: string; expectedDir?: string }> = [
      { id: 'jlc_cn', expectedTxt: 'PCB_ORDER_SPEC_jlc_cn.txt', expectedDir: 'pcb/' },
      { id: 'jlcpcb', expectedTxt: 'PCB_ORDER_SPEC_jlcpcb.txt', expectedDir: 'pcb/' },
      { id: 'bambu_cn', expectedTxt: 'PRINT3D_SPEC_bambu_cn.txt', expectedDir: 'models/' },
      { id: 'xometry', expectedTxt: 'RFQ_SPEC_xometry.txt' },
      { id: 'alibaba_1688', expectedTxt: 'RFQ_SPEC_alibaba_1688.txt' },
      { id: 'kickstarter', expectedTxt: 'CROWDFUNDING_KIT_kickstarter.txt', expectedDir: 'media/' },
      { id: 'modian', expectedTxt: 'CROWDFUNDING_KIT_modian.txt', expectedDir: 'media/' },
      { id: 'amazon', expectedTxt: 'LISTING_KIT_amazon.txt', expectedDir: 'media/' },
      { id: 'taobao', expectedTxt: 'LISTING_KIT_taobao.txt', expectedDir: 'media/' },
      { id: 'jd', expectedTxt: 'LISTING_KIT_jd.txt', expectedDir: 'media/' },
      { id: 'creem', expectedTxt: 'LISTING_KIT_creem.txt', expectedDir: 'media/' },
    ];

    for (const item of representativeOutlets) {
      const manifest = buildOutletManifest(project, item.id, { qty: 5 }, { uploadBaseDir: uploadBase, publicBaseDir: publicBase });
      assert.equal(manifest.outlet.id, item.id);
      if (OUTLETS[item.id].briefLang === 'en') {
        assert.equal(CJK_REGEX.test(manifest.outletBrief), false, `${item.id} manifest brief must have 0 CJK chars`);
      }

      const { zipBuffer } = buildOutletPackZip(project, item.id, { qty: 5 }, { uploadBaseDir: uploadBase, publicBaseDir: publicBase });
      const entries = readZipEntries(zipBuffer);
      assert.ok(entries.has('BOM.csv'), `${item.id} zip missing BOM.csv`);
      assert.ok(entries.has(item.expectedTxt), `${item.id} zip missing ${item.expectedTxt}`);
      // Ensure traversal file never leaked
      for (const key of entries.keys()) {
        assert.equal(key.includes('secret'), false, `${item.id} zip leaked traversal file ${key}`);
      }
      if (item.expectedDir) {
        assert.ok([...entries.keys()].some((k) => k.startsWith(item.expectedDir!)), `${item.id} zip should include ${item.expectedDir}*`);
      }
      const txtContent = entries.get(item.expectedTxt)!.toString('utf8');
      if (OUTLETS[item.id].briefLang === 'en') {
        assert.equal(CJK_REGEX.test(txtContent), false, `${item.id} zip ${item.expectedTxt} must be 100% pure English`);
      } else {
        assert.equal(HAS_CHINESE_REGEX.test(txtContent), true, `${item.id} zip ${item.expectedTxt} must be pure Chinese`);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Chrome MV3 companion extension v2.0 covers all key outlet domains without <all_urls>', () => {
  const entries = readZipEntries(buildCompanionExtensionZip());
  const manifest = JSON.parse(entries.get('creative-guild-order-companion/manifest.json')!.toString('utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, '2.0.0');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.equal(manifest.host_permissions.includes('<all_urls>'), false);

  const requiredPatterns = [
    'https://guild.vcorp.ai/*',
    'https://*.jlc.com/*',
    'https://*.jlcpcb.com/*',
    'https://makerworld.com.cn/*',
    'https://makerworld.com/*',
    'https://*.xometry.com/*',
    'https://*.1688.com/*',
    'https://*.kickstarter.com/*',
    'https://*.modian.com/*',
    'https://*.taobao.com/*',
    'https://*.jd.com/*',
    'https://sell.amazon.com/*',
    'https://*.creem.io/*',
  ];
  for (const pat of requiredPatterns) {
    assert.ok(manifest.host_permissions.includes(pat), `Missing host permission ${pat}`);
  }
});

test('Fix A: pcb/ ZIP entries and manifest preserve original .zip/.dxf/.csv extensions from local file basename despite descriptive display labels', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-pcb-basename-'));
  const uploadBase = path.join(tmpDir, 'uploads');
  const publicBase = path.join(tmpDir, 'public');
  fs.mkdirSync(publicBase, { recursive: true });

  try {
    const minZip = Buffer.from([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]);
    const savedZip = saveAsset({ kind: 'file', filename: 'smart-companion-hardware-Board1_RevD_Fab.zip', data: minZip, maxBytes: 1024 * 1024, baseDir: uploadBase });
    const savedDxf = saveAsset({ kind: 'file', filename: 'smart-companion-hardware-PCB1_96x64_RevD.dxf', data: Buffer.from('0\nSECTION\n2\nEOF\n', 'utf8'), maxBytes: 1024 * 1024, baseDir: uploadBase });
    const savedCsv = saveAsset({ kind: 'file', filename: 'smart-companion-hardware-PCB1_RevD_Placement.csv', data: Buffer.from('Designator,Mid X,Mid Y\nU1,10,20\n', 'utf8'), maxBytes: 1024 * 1024, baseDir: uploadBase });
    assert.equal(savedZip.ok && savedDxf.ok && savedCsv.ok, true);
    if (!savedZip.ok || !savedDxf.ok || !savedCsv.ok) return;

    // Direct helper check
    assert.equal(
      resolveOutletPackedFilename('Board1_RevD_Fab.zip (PCB1 96×64mm 4L Gerber+BOM+CPL)', savedZip.asset.url),
      path.basename(savedZip.asset.url),
    );
    assert.match(resolveOutletPackedFilename('PCB1_96x64_RevD.dxf (主板 96×64 R3 板框与禁布 DXF)', savedDxf.asset.url), /\.dxf$/);
    assert.match(resolveOutletPackedFilename('PCB1_RevD_Placement.csv (131 件机械锚点坐标表)', savedCsv.asset.url), /\.csv$/);

    const db = openDb(':memory:');
    const project = createProject(
      db,
      createProjectInput.parse({
        slug: 'zxdr-basename-check',
        title_zh: '执行力小达人 V1',
        title_en: 'Action Hero V1',
        category: 'hybrid',
        engineering_spec: {
          pcb: {
            eda_tool: 'EasyEDA Pro',
            fab_ready: true,
            layers: 4,
            fab_files: [
              { name: 'Board1_RevD_Fab.zip (PCB1 96×64mm 4L Gerber+BOM+CPL)', url: savedZip.asset.url, kind: 'gerber' },
              { name: 'PCB1_96x64_RevD.dxf (主板 96×64 R3 板框与禁布 DXF)', url: savedDxf.asset.url, kind: 'dxf' },
              { name: 'PCB1_RevD_Placement.csv (131 件机械锚点坐标表)', url: savedCsv.asset.url, kind: 'cpl' },
            ],
          },
        },
      }),
    );

    const analysis = analyzeProjectOutlets(project);
    assert.deepEqual(
      analysis.pcbGate.pcbFiles.map((f) => f.ext),
      ['zip', 'dxf', 'csv'],
    );

    for (const outletId of ['jlc_cn', 'jlcpcb'] as const) {
      const manifest = buildOutletManifest(project, outletId, { qty: 5 }, { uploadBaseDir: uploadBase, publicBaseDir: publicBase });
      assert.ok('files' in manifest, `${outletId} manifest should include top-level files array`);
      assert.ok(manifest.files.some((f) => f.sanitizedFilename.endsWith('.zip')));
      assert.ok(manifest.files.some((f) => f.sanitizedFilename.endsWith('.dxf')));
      assert.ok(manifest.files.some((f) => f.sanitizedFilename.endsWith('.csv')));

      const { zipBuffer } = buildOutletPackZip(project, outletId, { qty: 5 }, { uploadBaseDir: uploadBase, publicBaseDir: publicBase });
      const entries = readZipEntries(zipBuffer);
      const pcbEntries = [...entries.keys()].filter((k) => k.startsWith('pcb/'));
      assert.equal(pcbEntries.length, 3);
      assert.ok(pcbEntries.some((k) => k.endsWith('.zip')), `${outletId} missing .zip in pcb/: ${pcbEntries}`);
      assert.ok(pcbEntries.some((k) => k.endsWith('.dxf')), `${outletId} missing .dxf in pcb/: ${pcbEntries}`);
      assert.ok(pcbEntries.some((k) => k.endsWith('.csv')), `${outletId} missing .csv in pcb/: ${pcbEntries}`);
      for (const name of pcbEntries) {
        assert.match(name, /^pcb\/[a-zA-Z0-9._-]+\.(zip|dxf|csv)$/, `Corrupted extension in ${name}`);
      }
      if (outletId === 'jlcpcb') {
        const specTxt = entries.get('PCB_ORDER_SPEC_jlcpcb.txt')!.toString('utf8');
        assert.equal(CJK_REGEX.test(specTxt), false);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Fix B: PCB stage tab switches default finish from CNC Powder Coat to ENIG / HASL while preserving custom edits', () => {
  assert.equal(getDefaultPcbFinish({ engineering_spec: null }), DEFAULT_PCB_SURFACE_FINISH);
  assert.equal(getDefaultPcbFinish({ engineering_spec: { pcb: { surface_finish: 'ENIG 2u' } } }), 'ENIG 2u');

  const cncDefault = 'Powder Coat (Matte Black)';
  const knownCnc = [cncDefault, 'As-machined / Bead Blasted (Ra 1.6 um)', 'Type II Clear Anodize'];

  // Switching from CNC default to PCB tab auto-switches to ENIG / HASL
  const toPcb = resolveStageFinishValue({
    nextStage: 'pcb',
    currentFinish: cncDefault,
    cncDefaultFinish: cncDefault,
    pcbDefaultFinish: DEFAULT_PCB_SURFACE_FINISH,
    knownCncFinishes: knownCnc,
  });
  assert.equal(toPcb, 'ENIG / HASL');

  // Switching back from PCB default to CNC tab restores CNC default
  const backToCnc = resolveStageFinishValue({
    nextStage: 'cnc_mfg',
    currentFinish: toPcb,
    cncDefaultFinish: cncDefault,
    pcbDefaultFinish: DEFAULT_PCB_SURFACE_FINISH,
    knownCncFinishes: knownCnc,
  });
  assert.equal(backToCnc, cncDefault);

  // User-customized finish is preserved across tab switches
  const customKept = resolveStageFinishValue({
    nextStage: 'pcb',
    currentFinish: 'Immersion Silver (ImAg)',
    cncDefaultFinish: cncDefault,
    pcbDefaultFinish: DEFAULT_PCB_SURFACE_FINISH,
    knownCncFinishes: knownCnc,
  });
  assert.equal(customKept, 'Immersion Silver (ImAg)');
});

