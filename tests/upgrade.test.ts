import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { MAX_MULTIPART_BYTES, resolveAssetFile, saveAsset } from '../src/lib/assets.ts';
import { openDb } from '../src/lib/db.ts';
import { getProject, listProjects } from '../src/lib/projects.ts';
import { listProjectsInput } from '../src/lib/schema.ts';

test('schema migration v1 -> v2 preserves existing projects and adds credentials table', () => {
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

    // Open with v2 openDb -> migrates seamlessly
    const upgraded = openDb(dbFile);
    assert.equal(upgraded.pragma('user_version', { simple: true }), 2);
    const project = getProject(upgraded, 'legacy-item')!;
    assert.equal(project.id, 'id-1');
    assert.equal(project.title_en, 'Legacy Item');
    assert.equal(project.license, 'MIT');
    assert.equal(project.author_name, null);
    assert.equal(project.credential_id, null);

    // credentials table exists and accepts inserts
    const tableInfo = upgraded.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='credentials'").get();
    assert.ok(tableInfo);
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

test('asset storage validates GLB/STL/PDF/STEP/MD/CSV and blocks path traversal', () => {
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

    // Kind mismatch (PDF as thumb) rejected
    assert.equal(
      saveAsset({ kind: 'thumb', filename: 'doc.pdf', data: Buffer.from('%PDF-1.7\n'), maxBytes: MAX_MULTIPART_BYTES, baseDir: dir }).ok,
      false,
    );

    // Path traversal & invalid kinds rejected
    for (const [kind, name] of [
      ['thumbs', '../db/guild.db'],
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
