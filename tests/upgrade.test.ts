import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { MAX_IMAGE_BYTES, MAX_MULTIPART_BYTES, resolveAssetFile, saveAsset } from '../src/lib/assets.ts';
import { authenticateBearer } from '../src/lib/credentials.ts';
import { openDb } from '../src/lib/db.ts';
import { computeEngineeringFlags, sortPcbImages, sortPcbSides } from '../src/lib/engineering.ts';
import { handleRpc } from '../src/lib/mcp.ts';
import { countByCategory, countByFeature, getProject, listProjects } from '../src/lib/projects.ts';
import { listProjectsInput } from '../src/lib/schema.ts';

test('schema migration v1 -> v3 preserves existing projects, adds credentials table and engineering_spec', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-mig-'));
  const dbFile = path.join(dir, 'guild.db');
  try {
    // Create a genuine v1 database
    const legacy = new Database(dbFile);
    legacy.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title_zh TEXT NOT NULL,
        title_en TEXT NOT NULL,
        description_zh TEXT NOT NULL,
        description_en TEXT NOT NULL,
        category TEXT NOT NULL,
        phases TEXT NOT NULL CHECK (json_valid(phases)),
        bom TEXT NOT NULL CHECK (json_valid(bom)),
        cost_estimate REAL NOT NULL,
        difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
        github_url TEXT,
        thumbnail TEXT,
        created_at TEXT NOT NULL,
        forked_from TEXT REFERENCES projects(id) ON DELETE SET NULL,
        forked_phase TEXT
      );
      PRAGMA user_version = 1;
    `);
    legacy
      .prepare(
        `INSERT INTO projects (id, slug, title_zh, title_en, description_zh, description_en, category, phases, bom, cost_estimate, difficulty, created_at)
         VALUES ('id-1', 'legacy-item', '旧项目', 'Legacy Item', '描述', 'Desc', '3d-print', '[]', '[]', 42, 2, '2026-01-01T00:00:00.000Z')`,
      )
      .run();
    legacy.close();

    // Open with latest openDb -> migrates seamlessly to v4
    const upgraded = openDb(dbFile);
    assert.equal(upgraded.pragma('user_version', { simple: true }), 4);
    const project = getProject(upgraded, 'legacy-item')!;
    assert.equal(project.id, 'id-1');
    assert.equal(project.title_en, 'Legacy Item');
    assert.equal(project.license, 'MIT');
    assert.equal(project.author_name, null);
    assert.equal(project.credential_id, null);
    assert.equal(project.engineering_spec, null);
    assert.equal(project.has_lceda_pcb, false);
    assert.equal(project.has_pcb_3d, false);
    assert.equal(project.has_assembly_gallery, false);
    assert.equal(project.has_scene_previews, false);
    assert.equal(project.has_software_ui, false);
    assert.equal(project.has_model_gallery, false);

    // credentials table exists and accepts inserts
    const tableInfo = upgraded.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='credentials'").get();
    assert.ok(tableInfo);
    upgraded.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('schema migration v2 -> v4 preserves all non-papercraft projects and credentials with zero data loss', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-mig-v2-'));
  const dbFile = path.join(dir, 'guild.db');
  try {
    const v2 = new Database(dbFile);
    v2.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title_zh TEXT NOT NULL,
        title_en TEXT NOT NULL,
        description_zh TEXT NOT NULL,
        description_en TEXT NOT NULL,
        category TEXT NOT NULL,
        phases TEXT NOT NULL CHECK (json_valid(phases)),
        bom TEXT NOT NULL CHECK (json_valid(bom)),
        cost_estimate REAL NOT NULL,
        difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
        github_url TEXT,
        thumbnail TEXT,
        created_at TEXT NOT NULL,
        forked_from TEXT REFERENCES projects(id) ON DELETE SET NULL,
        forked_phase TEXT,
        author_name TEXT,
        credential_id TEXT,
        license TEXT NOT NULL DEFAULT 'MIT',
        updated_at TEXT
      );
      CREATE TABLE credentials (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_url TEXT,
        role TEXT NOT NULL CHECK (role IN ('admin', 'publisher')),
        token_prefix TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        revoked_at TEXT
      );
      PRAGMA user_version = 2;
    `);
    v2.prepare(
      `INSERT INTO credentials (id, label, author_name, role, token_prefix, token_hash, created_at)
       VALUES ('cred-1', 'ingestor', 'Official', 'publisher', 'cg_live_123456', 'deadbeef', '2026-12-31T00:00:00.000Z')`,
    ).run();
    v2.prepare(
      `INSERT INTO projects (id, slug, title_zh, title_en, description_zh, description_en, category, phases, bom, cost_estimate, difficulty, github_url, thumbnail, created_at, author_name, credential_id, license, updated_at)
       VALUES ('p-114', 'existing-v2-project', '现有项目', 'Existing V2 Project', '描述', 'Desc', 'hybrid', '[{"key":"design","status":"done","summary_zh":"ok","summary_en":"ok","model_url":"/assets/models/a.glb","files":[],"assembly":[]}]', '[{"name_zh":"螺丝","name_en":"Screw","qty":4,"unit":"pcs","unit_price":0.5}]', 2, 3, 'https://github.com/wizd/creative-guild-projects', '/assets/thumbs/a.jpg', '2026-12-31T00:00:00.000Z', 'Official', 'cred-1', 'MIT', '2026-12-31T01:00:00.000Z')`,
    ).run();
    v2.close();

    const upgraded = openDb(dbFile);
    assert.equal(upgraded.pragma('user_version', { simple: true }), 4);
    const project = getProject(upgraded, 'existing-v2-project')!;
    assert.equal(project.id, 'p-114');
    assert.equal(project.thumbnail, '/assets/thumbs/a.jpg');
    assert.equal(project.phases[0].model_url, '/assets/models/a.glb');
    assert.equal(project.bom.length, 1);
    assert.equal(project.credential_id, 'cred-1');
    assert.equal(project.engineering_spec, null);
    assert.equal(project.has_lceda_pcb, false);

    // Ensure invalid JSON is rejected by DB CHECK constraint
    assert.throws(() => {
      upgraded.prepare("UPDATE projects SET engineering_spec = '{bad json' WHERE id = 'p-114'").run();
    });
    upgraded.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('listProjects supports sorting by newest, difficulty, and cost', () => {
  const db = openDb(':memory:');
  db.exec(`
    INSERT INTO projects (id, slug, title_zh, title_en, description_zh, description_en, category, phases, bom, cost_estimate, difficulty, created_at) VALUES
    ('1', 'a', 'A', 'A', '', '', '3d-print', '[]', '[]', 100, 5, '2026-01-01T00:00:00Z'),
    ('2', 'b', 'B', 'B', '', '', '3d-print', '[]', '[]', 20,  3, '2026-01-03T00:00:00Z'),
    ('3', 'c', 'C', 'C', '', '', '3d-print', '[]', '[]', 50,  1, '2026-01-02T00:00:00Z');
  `);

  assert.deepEqual(
    listProjects(db, listProjectsInput.parse({ sort: 'newest' })).projects.map((p) => p.slug),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    listProjects(db, listProjectsInput.parse({ sort: 'difficulty' })).projects.map((p) => p.slug),
    ['c', 'b', 'a'],
  );
  assert.deepEqual(
    listProjects(db, listProjectsInput.parse({ sort: 'cost' })).projects.map((p) => p.slug),
    ['b', 'c', 'a'],
  );
  db.close();
});

test('asset storage validates GLB/STL/PDF/STEP/MD/CSV, kind=image (incl. safe SVG), and blocks traversal/XSS', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-assets-'));
  try {
    // Minimal GLB header (12 bytes)
    const glb = Buffer.alloc(12);
    glb.write('glTF', 0, 'ascii');
    glb.writeUInt32LE(2, 4);
    glb.writeUInt32LE(12, 8);
    const savedGlb = saveAsset({ kind: 'model', filename: 'mesh.glb', data: glb, maxBytes: MAX_MULTIPART_BYTES, baseDir: dir });
    assert.equal(savedGlb.ok, true);
    if (savedGlb.ok) {
      assert.equal(savedGlb.asset.mime, 'model/gltf-binary');
      const resolved = resolveAssetFile('models', savedGlb.asset.filename, dir);
      assert.ok(resolved && fs.existsSync(resolved.filePath));
    }

    // Valid kind=image PNG, WebP, and clean SVG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=', 'base64');
    const savedImg = saveAsset({ kind: 'image', filename: 'pcb-top.png', data: png, maxBytes: MAX_IMAGE_BYTES, baseDir: dir });
    assert.equal(savedImg.ok, true);
    if (savedImg.ok) {
      assert.match(savedImg.asset.url, /^\/assets\/images\/.*-pcb-top\.png$/);
      const resolved = resolveAssetFile('images', savedImg.asset.filename, dir);
      assert.ok(resolved && resolved.mime === 'image/png' && fs.existsSync(resolved.filePath));
    }

    const cleanSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100"/></svg>');
    const savedSvg = saveAsset({ kind: 'image', filename: 'diagram.svg', data: cleanSvg, maxBytes: MAX_IMAGE_BYTES, baseDir: dir });
    assert.equal(savedSvg.ok, true);
    if (savedSvg.ok) {
      assert.equal(savedSvg.asset.mime, 'image/svg+xml');
    }

    // Malicious SVG with script or event handler rejected
    const badSvg1 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    assert.equal(saveAsset({ kind: 'image', filename: 'xss1.svg', data: badSvg1, maxBytes: MAX_IMAGE_BYTES, baseDir: dir }).ok, false);
    const badSvg2 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
    assert.equal(saveAsset({ kind: 'image', filename: 'xss2.svg', data: badSvg2, maxBytes: MAX_IMAGE_BYTES, baseDir: dir }).ok, false);

    // 15 MB limit enforced for kind=image
    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1);
    oversized[0] = 0x89;
    oversized[1] = 0x50;
    oversized[2] = 0x4e;
    oversized[3] = 0x47;
    const tooBig = saveAsset({ kind: 'image', filename: 'huge.png', data: oversized, maxBytes: MAX_IMAGE_BYTES, baseDir: dir });
    assert.equal(tooBig.ok, false);
    if (!tooBig.ok) assert.equal(tooBig.status, 413);

    // Valid binary STL (0 triangles = 84 bytes)
    const stl = Buffer.alloc(84);
    const savedStl = saveAsset({ kind: 'model', filename: 'box.stl', data: stl, maxBytes: MAX_MULTIPART_BYTES, baseDir: dir });
    assert.equal(savedStl.ok, true);

    // Valid STEP & PDF & MD
    assert.equal(
      saveAsset({ kind: 'model', filename: 'part.step', data: Buffer.from('ISO-10303-21;\nHEADER;\nENDSEC;\n'), maxBytes: MAX_MULTIPART_BYTES, baseDir: dir }).ok,
      true,
    );
    assert.equal(
      saveAsset({ kind: 'file', filename: 'manual.pdf', data: Buffer.from('%PDF-1.7\n%%EOF\n'), maxBytes: MAX_MULTIPART_BYTES, baseDir: dir }).ok,
      true,
    );
    assert.equal(
      saveAsset({ kind: 'file', filename: 'readme.md', data: Buffer.from('# Hello\n'), maxBytes: MAX_MULTIPART_BYTES, baseDir: dir }).ok,
      true,
    );

    // Kind mismatch (PDF as thumb or image) rejected
    assert.equal(
      saveAsset({ kind: 'thumb', filename: 'doc.pdf', data: Buffer.from('%PDF-1.7\n'), maxBytes: MAX_MULTIPART_BYTES, baseDir: dir }).ok,
      false,
    );
    assert.equal(
      saveAsset({ kind: 'image', filename: 'doc.pdf', data: Buffer.from('%PDF-1.7\n'), maxBytes: MAX_IMAGE_BYTES, baseDir: dir }).ok,
      false,
    );

    // Path traversal & invalid kinds rejected
    for (const [kind, name] of [
      ['thumbs', '../db/guild.db'],
      ['images', '../db/guild.db'],
      ['thumbs', '..\\db\\guild.db'],
      ['thumbs', 'a/b.png'],
      ['thumbs', '.hidden.png'],
      ['thumbs', 'bad.html'],
      ['db', 'guild.db'],
      ['../db', 'guild.db'],
      ['models', 'foo..bar.stl'],
    ]) {
      assert.equal(resolveAssetFile(kind, name, dir), null, `should block ${kind}/${name}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MCP engineering_spec CRUD, enhanced BOM fields, lossless upsert merge, and feature filters', () => {
  const db = openDb(':memory:');
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-eng-'));
  try {
    const rpc = (method: string, params?: unknown) =>
      handleRpc(
        { jsonrpc: '2.0', id: 1, method, params },
        { db, siteUrl: 'https://guild.test', auth: authenticateBearer(db, 'Bearer secret', 'secret'), uploadDir },
      ) as any;

    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ZcAAAAASUVORK5CYII=';
    const imgAsset = rpc('upload_asset', { kind: 'image', filename: 'pcb-top.png', content_base64: pngBase64 }).result;
    assert.match(imgAsset.url, /^\/assets\/images\//);

    const spec = {
      scene_previews: [
        { url: imgAsset.url, title_zh: '书桌夜景实拍', title_en: 'Desk Night Preview', resolution: '2400×1350' },
      ],
      pcb: {
        eda_tool: 'EasyEDA Pro',
        lceda_url: 'https://pro.lceda.cn/editor#id=demo',
        fab_ready: true,
        revision: 'Rev D',
        board_size_mm: '96 × 64 mm',
        layers: 4,
        thickness_mm: '1.6 mm',
        copper_oz: '1 oz',
        surface_finish: 'ENIG',
        erc_errors: 0,
        drc_errors: 0,
        summary_zh: '四层紧凑主板，已过 ERC/DRC。',
        metrics: [{ label_zh: 'RGB 最长单网', value: '41.775 mm', target: '≤ 38 mm', status: 'warn' }],
        images: [{ url: imgAsset.url, side: 'top', title_zh: '主板正面' }],
        fab_files: [{ name: 'Gerber_RevD.zip', url: '/assets/files/gerber.zip', kind: 'gerber' }],
      },
      assembly_gallery: [
        { step: 0, url: imgAsset.url, title_zh: '总装爆炸图', resolution: '3200×1800' },
        { step: 1, url: imgAsset.url, title_zh: '步骤 1：安装嵌件', resolution: '3200×1800' },
      ],
      wiring_routes: [
        { group: 'J1-LCD', from: 'PCB1 J1', to: '7" LCD FPC', length_mm: 63.216, connector: 'FPC-40P', note_zh: '注意排线方向' },
      ],
      pin_check: [
        { group: 'J1-LCD', endpoint: 'J1', pin: '1', signal: 'VDD_3V3', note_zh: '3.3V 主供电' },
      ],
      qc_gates: [
        { gate: 'H0', title_zh: '投板签核', criteria_zh: 'ERC/DRC 为 0 且评审签核', status: 'design_verified' },
        { gate: 'H4', title_zh: '真实屏上电', criteria_zh: '背光正常无短路', status: 'bench_pending' },
      ],
    };

    const upserted = rpc('upsert_project', {
      slug: 'zxdr-revd-demo',
      title_zh: '执行力小达人 Rev D',
      title_en: 'ZXDR Rev D',
      category: 'hybrid',
      bom: [
        {
          name_zh: 'ESP32-S3-WROOM-1-N16R8',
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
      ],
      engineering_spec: spec,
    }).result;

    assert.equal(upserted.created, true);
    assert.equal(upserted.project.has_lceda_pcb, true);
    assert.equal(upserted.project.has_assembly_gallery, true);
    assert.equal(upserted.project.has_scene_previews, true);
    assert.equal(upserted.project.bom[0].lcsc, 'C2913202');

    // Also add a schematic-verified PCB with fab_ready: false — must NOT count as has_lceda_pcb
    const holdPcb = rpc('upsert_project', {
      slug: 'schematic-only-hold',
      title_zh: '仅原理图验真未打板',
      title_en: 'Schematic-Only Hold',
      category: 'electronics',
      engineering_spec: {
        pcb: {
          eda_tool: 'EasyEDA Pro',
          lceda_url: 'https://pro.lceda.cn/editor#id=hold-demo',
          fab_ready: false,
          erc_errors: 0,
          drc_errors: 1,
          images: [{ url: imgAsset.url, side: 'schematic', title_zh: '原理图' }],
        },
      },
    }).result;
    assert.equal(holdPcb.project.has_lceda_pcb, false);

    // Also add a plain legacy-style project without engineering_spec
    rpc('upsert_project', {
      slug: 'plain-box',
      title_en: 'Plain Box',
      category: '3d-print',
    });

    // Feature filters work in list_projects and countByFeature
    const filtered = rpc('list_projects', { feature: 'lceda_pcb' }).result;
    assert.equal(filtered.total, 1);
    assert.equal(filtered.projects[0].slug, 'zxdr-revd-demo');
    assert.equal(filtered.projects[0].has_lceda_pcb, true);
    assert.equal(filtered.projects[0].engineering_spec, undefined);

    const fCounts = countByFeature(db);
    assert.deepEqual(fCounts, {
      pcb_3d: 0,
      lceda_pcb: 1,
      software_ui: 0,
      assembly_gallery: 1,
      scene_previews: 1,
      model_gallery: 0,
    });

    // Upsert without engineering_spec preserves existing engineering_spec
    const reUpserted = rpc('upsert_project', {
      slug: 'zxdr-revd-demo',
      title_zh: '执行力小达人 Rev D (更新)',
      title_en: 'ZXDR Rev D Updated',
      category: 'hybrid',
    }).result;
    assert.equal(reUpserted.created, false);
    assert.equal(reUpserted.project.engineering_spec.pcb.revision, 'Rev D');

    // get_project returns full engineering_spec
    const detail = rpc('get_project', { project: 'zxdr-revd-demo' }).result.project;
    assert.equal(detail.engineering_spec.qc_gates.length, 2);
    assert.equal(detail.engineering_spec.pin_check[0].signal, 'VDD_3V3');
  } finally {
    db.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  }
});

test('schema migration v3 -> v4 removes all papercraft rows, preserves e-paper and 6-category projects, and enforces DB triggers', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-mig-v4-'));
  const dbFile = path.join(dir, 'guild.db');
  const removedSlugs = [
    'rocket-launchpad-papercraft',
    'chinese-dragon-boat-papercraft',
    'steampunk-airship-papercraft',
    'mini-garden-cottage-papercraft',
    'alchemist-library-paper-booknook',
    'origami-solar-space-telescope',
    'kyoto-lantern-tea-house-papercraft',
    'mechanical-owl-automaton-papercraft',
    'acoustic-passive-phone-amplifier-boombox-papercraft',
    'geometric-origami-smart-bulb-desk-lamp-shade',
  ];
  const keptProjects = [
    { id: 'keep-1', slug: 'desktop-weather-station-case', category: '3d-print' },
    { id: 'keep-2', slug: 'pixel-cat-plush', category: 'plush' },
    { id: 'keep-3', slug: 'esp32-pomodoro-timer', category: 'electronics' },
    { id: 'keep-4', slug: 'wooden-marble-run-track', category: 'mechanical' },
    { id: 'keep-5', slug: 'literary-quote-epaper-desk-clock', category: 'hybrid' },
    { id: 'keep-6', slug: 'ai-voice-canvas-epaper-frame', category: 'online-service' },
  ];
  try {
    const v3 = new Database(dbFile);
    v3.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title_zh TEXT NOT NULL,
        title_en TEXT NOT NULL,
        description_zh TEXT NOT NULL,
        description_en TEXT NOT NULL,
        category TEXT NOT NULL,
        phases TEXT NOT NULL CHECK (json_valid(phases)),
        bom TEXT NOT NULL CHECK (json_valid(bom)),
        cost_estimate REAL NOT NULL,
        difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 1 AND 5),
        github_url TEXT,
        thumbnail TEXT,
        created_at TEXT NOT NULL,
        forked_from TEXT REFERENCES projects(id) ON DELETE SET NULL,
        forked_phase TEXT,
        author_name TEXT,
        credential_id TEXT,
        license TEXT NOT NULL DEFAULT 'MIT',
        updated_at TEXT,
        engineering_spec TEXT CHECK (engineering_spec IS NULL OR json_valid(engineering_spec))
      );
      CREATE TABLE credentials (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        author_name TEXT NOT NULL,
        author_url TEXT,
        role TEXT NOT NULL CHECK (role IN ('admin', 'publisher')),
        token_prefix TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        revoked_at TEXT
      );
      PRAGMA user_version = 3;
    `);
    const ins = v3.prepare(
      `INSERT INTO projects (id, slug, title_zh, title_en, description_zh, description_en, category, phases, bom, cost_estimate, difficulty, created_at)
       VALUES (?, ?, '标题', 'Title', '描述', 'Desc', ?, '[]', '[]', 10, 2, '2026-12-31T00:00:00.000Z')`,
    );
    removedSlugs.forEach((slug, idx) => ins.run(`rm-${idx}`, slug, 'papercraft'));
    keptProjects.forEach((p) => ins.run(p.id, p.slug, p.category));
    v3.close();

    // First migration run v3 -> v4
    const db = openDb(dbFile);
    assert.equal(db.pragma('user_version', { simple: true }), 4);
    assert.equal(listProjects(db, listProjectsInput.parse({ limit: 100 })).total, keptProjects.length);
    for (const slug of removedSlugs) {
      assert.equal(getProject(db, slug), null, `${slug} must be removed by v4 migration`);
    }
    for (const p of keptProjects) {
      assert.ok(getProject(db, p.slug), `${p.slug} must be preserved`);
    }

    const counts = countByCategory(db);
    assert.deepEqual(counts, {
      '3d-print': 1,
      plush: 1,
      electronics: 1,
      mechanical: 1,
      hybrid: 1,
      'online-service': 1,
    });
    assert.equal('papercraft' in counts, false);

    // DB triggers block direct SQL INSERT/UPDATE of papercraft or invalid categories
    assert.throws(() => {
      db.prepare(
        `INSERT INTO projects (id, slug, title_zh, title_en, description_zh, description_en, category, phases, bom, cost_estimate, difficulty, created_at)
         VALUES ('bad-1', 'bad-paper', '标题', 'Title', '描述', 'Desc', 'papercraft', '[]', '[]', 10, 2, '2027-01-01T00:00:00.000Z')`,
      ).run();
    }, /Invalid category/);
    assert.throws(() => {
      db.prepare("UPDATE projects SET category = 'papercraft' WHERE id = 'keep-1'").run();
    }, /Invalid category/);
    db.close();

    // Re-opening is idempotent
    const reopened = openDb(dbFile);
    assert.equal(reopened.pragma('user_version', { simple: true }), 4);
    assert.equal(listProjects(reopened, listProjectsInput.parse({ limit: 100 })).total, keptProjects.length);
    reopened.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('has_pcb_3d flag, featureCounts.pcb_3d filter, 3d_top/3d_bottom sorting, and strict fab_ready gate', () => {
  // 1. Flag computation honors fab_ready === true independently of 3D images
  assert.deepEqual(
    computeEngineeringFlags({
      pcb: {
        fab_ready: false,
        images: [{ url: '/assets/images/b1-3d.png', side: '3d_top', title_zh: '3D 正面', title_en: '3D Top' }],
      },
    }),
    {
      has_lceda_pcb: false,
      has_pcb_3d: true,
      has_assembly_gallery: false,
      has_scene_previews: false,
      has_software_ui: false,
      has_model_gallery: false,
    },
  );
  assert.deepEqual(
    computeEngineeringFlags({
      pcb: {
        fab_ready: true,
        images: [{ url: '/assets/images/b1-2d.png', side: 'top', title_zh: '2D 正面', title_en: '2D Top' }],
      },
    }),
    {
      has_lceda_pcb: true,
      has_pcb_3d: false,
      has_assembly_gallery: false,
      has_scene_previews: false,
      has_software_ui: false,
      has_model_gallery: false,
    },
  );
  assert.deepEqual(
    computeEngineeringFlags({
      pcb: {
        fab_ready: true,
        images: [{ url: '/assets/images/b1-3d-bot.png', side: '3d_bottom', title_zh: '3D 背面', title_en: '3D Bottom' }],
      },
    }),
    {
      has_lceda_pcb: true,
      has_pcb_3d: true,
      has_assembly_gallery: false,
      has_scene_previews: false,
      has_software_ui: false,
      has_model_gallery: false,
    },
  );

  // 2. sortPcbImages always places 3d_top / 3d_bottom before top / bottom / schematic while preserving board pairs
  const unsorted = [
    { url: '/assets/images/sch.png', side: 'schematic' as const, title_zh: '原理图', title_en: 'Schematic' },
    { url: '/assets/images/pcb1-top.jpg', side: 'top' as const, title_zh: 'PCB1 正', title_en: 'PCB1 Top' },
    { url: '/assets/images/pcb1-bot.jpg', side: 'bottom' as const, title_zh: 'PCB1 反', title_en: 'PCB1 Bottom' },
    { url: '/assets/images/pcb2-3d-top.png', side: '3d_top' as const, title_zh: 'PCB2 3D 正', title_en: 'PCB2 3D Top' },
    { url: '/assets/images/pcb2-3d-bot.png', side: '3d_bottom' as const, title_zh: 'PCB2 3D 反', title_en: 'PCB2 3D Bottom' },
    { url: '/assets/images/pcb3-3d-top.png', side: '3d_top' as const, title_zh: 'PCB3 3D 正', title_en: 'PCB3 3D Top' },
  ];
  assert.deepEqual(
    sortPcbImages(unsorted).map((i) => i.url),
    [
      '/assets/images/pcb2-3d-top.png',
      '/assets/images/pcb2-3d-bot.png',
      '/assets/images/pcb3-3d-top.png',
      '/assets/images/pcb1-top.jpg',
      '/assets/images/pcb1-bot.jpg',
      '/assets/images/sch.png',
    ],
  );
  assert.deepEqual(
    sortPcbSides(['schematic', 'bottom', '3d_bottom', 'top', '3d_top']),
    ['3d_top', '3d_bottom', 'top', 'bottom', 'schematic'],
  );

  // 3. Database SQL featureCounts.pcb_3d and ?feature=pcb_3d filtering
  const db = openDb(':memory:');
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-pcb3d-'));
  try {
    const rpc = (method: string, params?: unknown) =>
      handleRpc(
        { jsonrpc: '2.0', id: 1, method, params },
        { db, siteUrl: 'https://guild.test', auth: authenticateBearer(db, 'Bearer secret', 'secret'), uploadDir },
      ) as any;

    // A: fab_ready=true + 3d_top -> both lceda_pcb and pcb_3d
    rpc('upsert_project', {
      slug: 'pcb-fab-and-3d',
      title_en: 'Fab and 3D',
      category: 'hybrid',
      engineering_spec: {
        pcb: {
          fab_ready: true,
          images: [
            { url: '/assets/images/a-top.jpg', side: 'top', title_en: '2D Top' },
            { url: '/assets/images/a-3d.png', side: '3d_top', title_en: '3D Top' },
          ],
        },
      },
    });

    // B: fab_ready=false + 3d_bottom -> pcb_3d ONLY (must NOT satisfy lceda_pcb)
    rpc('upsert_project', {
      slug: 'pcb-hold-with-3d',
      title_en: 'Hold with 3D',
      category: 'electronics',
      engineering_spec: {
        pcb: {
          fab_ready: false,
          images: [{ url: '/assets/images/b-3d-bot.png', side: '3d_bottom', title_en: '3D Bottom' }],
        },
      },
    });

    // C: fab_ready=true + 2D top only -> lceda_pcb ONLY (must NOT satisfy pcb_3d)
    rpc('upsert_project', {
      slug: 'pcb-fab-2d-only',
      title_en: 'Fab 2D Only',
      category: 'electronics',
      engineering_spec: {
        pcb: {
          fab_ready: true,
          images: [{ url: '/assets/images/c-top.jpg', side: 'top', title_en: '2D Top' }],
        },
      },
    });

    // D: no PCB at all
    rpc('upsert_project', {
      slug: 'plain-mechanical',
      title_en: 'Plain Mechanical',
      category: 'mechanical',
    });

    assert.deepEqual(countByFeature(db), {
      pcb_3d: 2,
      lceda_pcb: 2,
      software_ui: 0,
      assembly_gallery: 0,
      scene_previews: 0,
      model_gallery: 0,
    });

    const only3d = rpc('list_projects', { feature: 'pcb_3d' }).result;
    assert.equal(only3d.total, 2);
    assert.deepEqual(only3d.projects.map((p: any) => p.slug).sort(), ['pcb-fab-and-3d', 'pcb-hold-with-3d']);
    assert.ok(only3d.projects.every((p: any) => p.has_pcb_3d === true));
    const holdRow = only3d.projects.find((p: any) => p.slug === 'pcb-hold-with-3d');
    assert.equal(holdRow.has_lceda_pcb, false);

    const onlyFab = rpc('list_projects', { feature: 'lceda_pcb' }).result;
    assert.equal(onlyFab.total, 2);
    assert.deepEqual(onlyFab.projects.map((p: any) => p.slug).sort(), ['pcb-fab-2d-only', 'pcb-fab-and-3d']);
  } finally {
    db.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  }
});

test('model_gallery and software_ui schemas, flags, featureCounts, and MCP filtering work end to end', () => {
  assert.deepEqual(
    computeEngineeringFlags({
      model_gallery: [{ url: '/assets/images/m1.png', title_zh: '正面 3D', title_en: 'Front 3D', tag: '3D 渲染' }],
      software_ui: [
        { url: '/assets/images/ui-web.png', viewport: 'desktop', title_zh: 'Web 控制台', title_en: 'Web Console' },
        { url: '/assets/images/ui-oled.png', viewport: 'oled', title_zh: 'OLED 屏显', title_en: 'OLED UI' },
      ],
    }),
    {
      has_lceda_pcb: false,
      has_pcb_3d: false,
      has_assembly_gallery: false,
      has_scene_previews: false,
      has_software_ui: true,
      has_model_gallery: true,
    },
  );

  const db = openDb(':memory:');
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-visuals-'));
  try {
    const rpc = (method: string, params?: unknown) =>
      handleRpc(
        { jsonrpc: '2.0', id: 1, method, params },
        { db, siteUrl: 'https://guild.test', auth: authenticateBearer(db, 'Bearer secret', 'secret'), uploadDir },
      ) as any;

    const p1 = rpc('upsert_project', {
      slug: 'visual-full-project',
      title_zh: '全视觉项目',
      title_en: 'Full Visual Project',
      category: 'electronics',
      engineering_spec: {
        model_gallery: [
          { url: '/assets/images/hero-3d.png', title_zh: '成品三视图', tag: '3D 渲染', caption_zh: '外壳多角度视图' },
        ],
        software_ui: [
          { url: '/assets/images/console.png', viewport: 'desktop', title_zh: '桌面控制台', caption_zh: '实时曲线与参数' },
          { url: '/assets/images/mobile.png', viewport: 'mobile', title_en: 'Mobile Provisioning' },
        ],
      },
    }).result;
    assert.equal(p1.created, true);
    assert.equal(p1.project.has_model_gallery, true);
    assert.equal(p1.project.has_software_ui, true);
    assert.equal(p1.project.has_lceda_pcb, false);
    assert.equal(p1.project.engineering_spec.model_gallery[0].title_en, '成品三视图');
    assert.equal(p1.project.engineering_spec.software_ui[1].title_zh, 'Mobile Provisioning');

    // Model-only project (no software_ui)
    rpc('upsert_project', {
      slug: 'visual-model-only',
      title_en: 'Model Only',
      category: '3d-print',
      engineering_spec: {
        model_gallery: [{ url: '/assets/images/m2.png', title_en: 'Isometric View' }],
      },
    });

    // Reject invalid viewport enum
    const badViewport = rpc('upsert_project', {
      slug: 'bad-ui-viewport',
      title_en: 'Bad Viewport',
      category: 'electronics',
      engineering_spec: {
        software_ui: [{ url: '/assets/images/x.png', viewport: 'vr-headset', title_en: 'Invalid' }],
      },
    });
    assert.ok(badViewport.error && badViewport.error.code === -32602);

    assert.deepEqual(countByFeature(db), {
      pcb_3d: 0,
      lceda_pcb: 0,
      software_ui: 1,
      assembly_gallery: 0,
      scene_previews: 0,
      model_gallery: 2,
    });

    const uiFiltered = rpc('list_projects', { feature: 'software_ui' }).result;
    assert.equal(uiFiltered.total, 1);
    assert.equal(uiFiltered.projects[0].slug, 'visual-full-project');
    assert.equal(uiFiltered.projects[0].has_software_ui, true);

    const modelFiltered = rpc('list_projects', { feature: 'model_gallery' }).result;
    assert.equal(modelFiltered.total, 2);
    assert.ok(modelFiltered.projects.every((p: any) => p.has_model_gallery === true));
  } finally {
    db.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  }
});
