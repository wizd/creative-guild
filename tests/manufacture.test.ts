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
  PLATFORMS,
  analyzeProjectManufacturing,
  buildEnglishRfqBrief,
  buildVendorTargetUrl,
  sanitizeMfgPrivateRfqUrl,
} from '../src/lib/manufacture.ts';
import { createProject } from '../src/lib/projects.ts';
import {
  buildBomCsv,
  buildRfqManifest,
  buildRfqPackZip,
  resolveEffectiveConfig,
  resolveSafeProjectLocalFile,
} from '../src/lib/rfq-pack.ts';
import { createProjectInput } from '../src/lib/schema.ts';
import { crc32 } from '../src/lib/zip.ts';

const CJK_REGEX = /[⺀-⿿　-〿぀-ヿ㐀-䶿一-鿿豈-﫿＀-￯]/;

/** Minimal standards-compliant PKZIP reader for test verification (supports STORE & DEFLATE + CRC-32 check). */
function readZipEntries(buf: Buffer): Map<string, Buffer> {
  assert.ok(buf.length >= 22, 'ZIP buffer too small');
  assert.equal(buf.readUInt32LE(0), 0x04034b50, 'ZIP must start with local file header PK\\x03\\x04');

  // Locate EOCD signature 0x06054b50
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, 'ZIP must contain EOCD record');
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralOffset = buf.readUInt32LE(eocdOffset + 16);

  const out = new Map<string, Buffer>();
  let cursor = centralOffset;
  for (let i = 0; i < totalEntries; i++) {
    assert.equal(buf.readUInt32LE(cursor), 0x02014b50, 'Central directory signature mismatch');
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

    assert.equal(buf.readUInt32LE(localOffset), 0x04034b50, `Local header signature mismatch for ${name}`);
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compData = buf.subarray(dataStart, dataStart + compSize);

    let data: Buffer;
    if (method === 0) {
      data = Buffer.from(compData);
    } else if (method === 8) {
      data = inflateRawSync(compData);
    } else {
      throw new Error(`Unsupported compression method ${method} for ${name}`);
    }
    assert.equal(data.length, uncompSize, `Uncompressed size mismatch for ${name}`);
    assert.equal(crc32(data), expectedCrc, `CRC-32 mismatch for ${name}`);
    out.set(name, data);
  }
  return out;
}

test('analyzeProjectManufacturing detects CAD readiness, preview-only GLB warnings, and smart platform routing', () => {
  const mech = analyzeProjectManufacturing({
    slug: 'geared-follow-focus',
    title_zh: '行星齿轮跟焦器',
    title_en: 'Geared Follow Focus',
    category: 'mechanical',
    github_url: 'https://github.com/wizd/creative-guild-projects/tree/main/projects/geared-follow-focus',
    phases: [
      { key: 'design', model_url: '/assets/models/assembly.glb', files: [{ name: 'assembly.glb', url: '/assets/models/assembly.glb' }] },
      { key: 'prototype', files: [] },
      {
        key: 'manufacturing',
        model_url: '/assets/models/wheel.stl',
        files: [
          { name: 'wheel.stl', url: '/assets/models/wheel.stl' },
          { name: 'gear-housing.step', url: '/assets/files/gear-housing.step' },
          { name: 'drawing.pdf', url: '/assets/files/drawing.pdf' },
        ],
      },
      { key: 'product', files: [] },
    ],
    bom: [{ name_zh: '轴承', name_en: '608 Bearing', qty: 2, unit: 'pcs', unit_price: 5 }],
  });

  assert.equal(mech.shouldShow, true);
  assert.equal(mech.readiness, 'ready');
  assert.equal(mech.recommendedPlatform, 'xometry');
  assert.equal(mech.directCadFiles.length, 2);
  assert.equal(mech.previewOnlyFiles.length, 1);
  assert.equal(mech.platformCompatibility.xometry.ready, true);
  assert.ok(mech.warnings_en.some((w) => w.includes('Notes/Drawing')));

  const glbOnly = analyzeProjectManufacturing({
    slug: 'glb-only-enclosure',
    title_zh: '仅预览外壳',
    title_en: 'GLB Preview Enclosure',
    category: '3d-print',
    github_url: 'https://github.com/wizd/creative-guild-projects',
    phases: [
      { key: 'design', model_url: '/assets/models/preview.glb', files: [] },
      { key: 'prototype', files: [] },
      { key: 'manufacturing', files: [] },
      { key: 'product', files: [] },
    ],
    bom: [],
  });
  assert.equal(glbOnly.readiness, 'partial');
  assert.equal(glbOnly.recommendedPlatform, 'mfg');
  assert.ok(glbOnly.warnings_en.some((w) => w.includes('GLB/GLTF')));

  const plush = analyzeProjectManufacturing({
    slug: 'plush-companion-cat',
    title_zh: '毛绒猫',
    title_en: 'Plush Companion Cat',
    category: 'plush',
    phases: [
      { key: 'design', files: [] },
      { key: 'prototype', files: [] },
      { key: 'manufacturing', files: [] },
      { key: 'product', files: [] },
    ],
    bom: [],
  });
  assert.equal(plush.recommendedPlatform, 'thomasnet');
  assert.equal(plush.thomasSearchQuery, 'Custom Plush Manufacturing');

  const onlineOnly = analyzeProjectManufacturing({
    slug: 'cloud-webhook-service',
    title_zh: '纯云端服务',
    title_en: 'Cloud Webhook Service',
    category: 'online-service',
    phases: [
      { key: 'design', files: [] },
      { key: 'prototype', files: [] },
      { key: 'manufacturing', files: [] },
      { key: 'product', files: [] },
    ],
    bom: [],
  });
  assert.equal(onlineOnly.shouldShow, false);
});

test('buildEnglishRfqBrief strictly enforces [P24] 100% pure English with zero Chinese characters', () => {
  const brief = buildEnglishRfqBrief(
    {
      slug: 'camera-follow-focus',
      title_zh: '电影镜头跟焦器',
      // Deliberately inject Chinese into English fields and notes to verify strict sanitization
      title_en: 'Cinema Lens Follow Focus (电影镜头跟焦器)',
      description_zh: '中文描述',
      description_en: 'Precision 0.8-mod geared ring with hard stops. 中文备注不应该出现！',
      category: 'mechanical',
      github_url: 'https://github.com/wizd/creative-guild-projects/tree/main/projects/camera-follow-focus',
      phases: [
        { key: 'design', files: [] },
        { key: 'prototype', files: [] },
        { key: 'manufacturing', files: [{ name: 'ring(v1).step', url: '/assets/files/ring.step' }] },
        { key: 'product', files: [] },
      ],
      bom: [
        { name_zh: '铝合金主轮', name_en: 'Aluminum Drive Wheel（阳极氧化）', qty: 2, unit: 'pcs', unit_price: 35 },
        { name_zh: '纯中文物料名', name_en: '纯中文物料名', qty: 4, unit: '个', unit_price: 2 },
      ],
    },
    {
      platform: 'xometry',
      process: 'CNC Machining (3-Axis)',
      material: 'Aluminum 6061-T6 铝合金',
      finish: 'Black Anodize',
      tolerance: 'ISO 2768-m',
      qty: 10,
      leadTime: 'Standard (5-10 Business Days)',
      notes: 'Deburr all sharp edges. 不要包含中文摘要！',
    },
  );

  assert.equal(CJK_REGEX.test(brief), false, `RFQ brief must contain zero CJK chars:\n${brief}`);
  assert.match(brief, /REQUEST FOR QUOTATION \(RFQ\) - Cinema Lens Follow Focus/);
  assert.match(brief, /Aluminum 6061-T6/);
  assert.match(brief, /Target Quantity: 10 unit\(s\)/);
  assert.match(brief, /ring-v1\.step/);
  assert.match(brief, /Aluminum Drive Wheel/);
  assert.match(brief, /Component 2/);
  assert.match(brief, /https:\/\/github\.com\/wizd\/creative-guild-projects/);
});

test('buildVendorTargetUrl and sanitizeMfgPrivateRfqUrl enforce https://*.mfg.com/* domain allowlist and dynamic Thomasnet queries', () => {
  assert.equal(sanitizeMfgPrivateRfqUrl('https://app.mfg.com/rfq/private/shop-42'), 'https://app.mfg.com/rfq/private/shop-42');
  assert.equal(sanitizeMfgPrivateRfqUrl('https://mfg.com/find-mfg/'), 'https://mfg.com/find-mfg/');
  // Malicious / invalid URLs must be rejected
  assert.equal(sanitizeMfgPrivateRfqUrl('http://app.mfg.com/rfq/private/1'), null);
  assert.equal(sanitizeMfgPrivateRfqUrl('https://evil-mfg.com/rfq'), null);
  assert.equal(sanitizeMfgPrivateRfqUrl('https://mfg.com.attacker.test/rfq'), null);
  assert.equal(sanitizeMfgPrivateRfqUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeMfgPrivateRfqUrl('https://user:pass@app.mfg.com/rfq'), null);

  const sampleProj = {
    slug: 'cnc-bracket',
    title_zh: 'CNC 支架',
    title_en: 'CNC Bracket',
    category: 'mechanical' as const,
    phases: [
      { key: 'design' as const, files: [] },
      { key: 'prototype' as const, files: [] },
      { key: 'manufacturing' as const, files: [] },
      { key: 'product' as const, files: [] },
    ],
    bom: [],
  };

  assert.equal(buildVendorTargetUrl('xometry', sampleProj), PLATFORMS.xometry.verifiedUrls.quoteOrRfq);
  assert.equal(buildVendorTargetUrl('mfg', sampleProj), 'https://app.mfg.com/rfq/create');
  assert.equal(
    buildVendorTargetUrl('mfg', sampleProj, undefined, { mfgPrivateRfqUrl: 'https://app.mfg.com/rfq/private/my-shop' }),
    'https://app.mfg.com/rfq/private/my-shop',
  );
  // Evil private URL falls back to official MFG Create RFQ URL
  assert.equal(
    buildVendorTargetUrl('mfg', sampleProj, undefined, { mfgPrivateRfqUrl: 'https://phishing.example/mfg' }),
    'https://app.mfg.com/rfq/create',
  );

  assert.equal(
    buildVendorTargetUrl('thomasnet', sampleProj, { process: 'Sheet Metal Fabrication' }),
    'https://www.thomasnet.com/suppliers/search?searchterm=Sheet%20Metal%20Fabrication',
  );
  assert.equal(
    buildVendorTargetUrl('thomasnet', sampleProj, { process: 'PCB Assembly' }),
    'https://www.thomasnet.com/suppliers/search?searchterm=PCB%20Assembly',
  );
  assert.equal(
    buildVendorTargetUrl('thomasnet', sampleProj, { thomasMode: 'instant_quote' }),
    'https://www.thomasnet.com/instantquote',
  );
});

test('RFQ manifest, RFC-4180 BOM CSV, ZIP packing, size cap, and path traversal defenses work end to end', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-rfq-pack-'));
  const uploadBase = path.join(tmpDir, 'uploads');
  const publicBase = path.join(tmpDir, 'public');
  fs.mkdirSync(path.join(publicBase, 'models'), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'secret.txt'), 'TOP_SECRET');

  try {
    // Save a real ASCII STL into uploadBase via saveAsset
    const asciiStl = Buffer.from(
      'solid part\n  facet normal 0 0 1\n    outer loop\n      vertex 0 0 0\n      vertex 1 0 0\n      vertex 0 1 0\n    endloop\n  endfacet\nendsolid part\n',
      'utf8',
    );
    const savedStl = saveAsset({
      kind: 'model',
      filename: 'bracket(rev1).stl',
      data: asciiStl,
      maxBytes: 1024 * 1024,
      baseDir: uploadBase,
    });
    assert.equal(savedStl.ok, true);
    if (!savedStl.ok) return;

    const stepBuf = Buffer.from('ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n', 'utf8');
    const savedStep = saveAsset({
      kind: 'file',
      filename: 'bracket.step',
      data: stepBuf,
      maxBytes: 1024 * 1024,
      baseDir: uploadBase,
    });
    assert.equal(savedStep.ok, true);
    if (!savedStep.ok) return;

    // Create a symlink inside public/models pointing outside to verify symlink rejection
    const symlinkPath = path.join(publicBase, 'models', 'escape.stl');
    fs.symlinkSync(path.join(tmpDir, 'secret.txt'), symlinkPath);

    // Path traversal & symlink rejections
    assert.equal(resolveSafeProjectLocalFile('/assets/files/../../secret.txt', { uploadBaseDir: uploadBase, publicBaseDir: publicBase }), null);
    assert.equal(resolveSafeProjectLocalFile('/assets/files/..%2F..%2Fsecret.txt', { uploadBaseDir: uploadBase, publicBaseDir: publicBase }), null);
    assert.equal(resolveSafeProjectLocalFile('/../secret.txt', { uploadBaseDir: uploadBase, publicBaseDir: publicBase }), null);
    assert.equal(resolveSafeProjectLocalFile('/models/escape.stl', { uploadBaseDir: uploadBase, publicBaseDir: publicBase }), null);
    assert.equal(resolveSafeProjectLocalFile('https://example.com/model.stl', { uploadBaseDir: uploadBase, publicBaseDir: publicBase }), null);

    // Valid local file resolves cleanly
    const resolvedStl = resolveSafeProjectLocalFile(savedStl.asset.url, { uploadBaseDir: uploadBase, publicBaseDir: publicBase });
    assert.ok(resolvedStl && resolvedStl.sizeBytes === asciiStl.length);

    const db = openDb(':memory:');
    const project = createProject(
      db,
      createProjectInput.parse({
        slug: 'cnc-lens-ring',
        title_zh: '镜头齿轮环',
        title_en: 'CNC Lens Ring',
        description_en: 'Machined 6061-T6 gear ring for cinema lenses.',
        category: 'mechanical',
        github_url: 'https://github.com/wizd/creative-guild-projects/tree/main/projects/cnc-lens-ring',
        phases: [
          {
            key: 'manufacturing',
            status: 'done',
            model_url: savedStl.asset.url,
            files: [
              { name: 'bracket.step', url: savedStep.asset.url },
              // Adversarial traversal entry should never leak into ZIP
              { name: 'secret.step', url: '/assets/files/../../secret.txt' },
            ],
          },
        ],
        bom: [
          {
            name_zh: 'M3 螺钉, "不锈钢"',
            name_en: 'M3 Socket Cap Screw, "304 Stainless"',
            qty: 4,
            unit: 'pcs',
            unit_price: 0.5,
            designator: 'H1,H2,H3,H4',
          },
        ],
      }),
    );

    const csv = buildBomCsv(project);
    assert.match(csv, /"M3 Socket Cap Screw, ""304 Stainless"""/);
    assert.match(csv, /"H1,H2,H3,H4"/);

    const config = resolveEffectiveConfig(project, { platform: 'xometry', qty: 12, notes: 'Anodize black. 中文剔除' });
    const manifest = buildRfqManifest(project, config, { uploadBaseDir: uploadBase, publicBaseDir: publicBase });
    assert.equal(manifest.platform.id, 'xometry');
    assert.equal(manifest.targetUrl, 'https://www.xometry.com/quoting/home/');
    assert.equal(CJK_REGEX.test(manifest.englishRfqBrief), false);
    assert.equal(manifest.analysis.files.filter((f) => f.localExists).length, 2);

    const { zipBuffer, filename } = buildRfqPackZip(project, config, {
      uploadBaseDir: uploadBase,
      publicBaseDir: publicBase,
    });
    assert.equal(filename, 'cnc-lens-ring-xometry-rfq-pack.zip');

    const entries = readZipEntries(zipBuffer);
    assert.ok(entries.has('BOM.csv'));
    assert.ok(entries.has('RFQ_SPEC_xometry.txt'));
    assert.ok(entries.has('RFQ_SPEC_xometry.json'));
    assert.ok(entries.has('HOW_TO_UPLOAD.txt'));
    assert.ok(entries.has('cad/bracket.step'));
    assert.equal(entries.has('cad/secret.step'), false, 'Traversal file must never be included in ZIP');

    const rfqTxt = entries.get('RFQ_SPEC_xometry.txt')!.toString('utf8');
    assert.equal(CJK_REGEX.test(rfqTxt), false, 'RFQ_SPEC_xometry.txt must be 100% pure English per [P24]');
    const rfqJson = JSON.parse(entries.get('RFQ_SPEC_xometry.json')!.toString('utf8'));
    assert.equal(rfqJson.platform, 'xometry');
    assert.equal(rfqJson.config.qty, 12);
    assert.equal(CJK_REGEX.test(rfqJson.english_rfq_brief), false);

    // Size cap enforcement: tiny 10-byte limit skips CAD binaries without error
    const capped = buildRfqPackZip(project, config, {
      uploadBaseDir: uploadBase,
      publicBaseDir: publicBase,
      maxPackBytes: 10,
    });
    assert.equal(capped.skippedFiles.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('companion extension ZIP contains valid MV3 manifest with strict minimal permissions and all runtime assets', () => {
  const zipBuf = buildCompanionExtensionZip();
  const entries = readZipEntries(zipBuf);

  const manifestEntry = entries.get('creative-guild-order-companion/manifest.json');
  assert.ok(manifestEntry, 'manifest.json must exist in extension zip');
  const manifest = JSON.parse(manifestEntry.toString('utf8'));

  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(Array.isArray(manifest.host_permissions) && manifest.host_permissions.length >= 40);
  for (const coreHost of [
    'https://guild.vcorp.ai/*',
    'https://*.xometry.com/*',
    'https://*.mfg.com/*',
    'https://*.thomasnet.com/*',
  ]) {
    assert.ok(manifest.host_permissions.includes(coreHost), `Missing core host permission ${coreHost}`);
  }
  assert.equal(manifest.host_permissions.includes('<all_urls>'), false, 'Must never request <all_urls>');
  assert.equal(manifest.host_permissions.includes('*://*/*'), false, 'Must never request wildcard scheme/host');

  for (const required of [
    'creative-guild-order-companion/content-guild.js',
    'creative-guild-order-companion/content-vendor.js',
    'creative-guild-order-companion/popup.html',
    'creative-guild-order-companion/popup.js',
    'creative-guild-order-companion/README.md',
    'creative-guild-order-companion/icons/icon16.png',
    'creative-guild-order-companion/icons/icon48.png',
    'creative-guild-order-companion/icons/icon128.png',
  ]) {
    assert.ok(entries.has(required), `Missing ${required} in companion extension zip`);
  }
});
