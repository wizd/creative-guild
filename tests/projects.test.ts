import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { z } from 'zod';
import { openDb } from '../src/lib/db.ts';
import {
  countByCategory,
  createProject,
  deleteProject,
  forkProject,
  getProject,
  importProjects,
  listForks,
  listProjects,
  slugify,
} from '../src/lib/projects.ts';
import { createLimiter } from '../src/lib/rate-limit.ts';
import {
  CATEGORIES,
  createProjectInput,
  forkProjectInput,
  importRecord,
  listProjectsInput,
  updateProjectInput,
  upsertProjectInput,
} from '../src/lib/schema.ts';

const seeds = z.array(importRecord).parse(JSON.parse(fs.readFileSync('data/seed/projects.json', 'utf8')));

function seeded() {
  const db = openDb(':memory:');
  importProjects(db, seeds);
  return db;
}
const list = (db: ReturnType<typeof seeded>, input = {}) => listProjects(db, listProjectsInput.parse(input));
const create = (input: z.input<typeof createProjectInput>) => createProjectInput.parse(input);

test('seeds cover every category and only point at files that exist', () => {
  const db = seeded();
  assert.ok(Object.values(countByCategory(db)).every((n) => n > 0));
  for (const project of list(db).projects) {
    const assets = [project.thumbnail, ...project.phases.flatMap((p) => [p.model_url, ...p.files.map((f) => f.url)])];
    for (const asset of assets) if (asset?.startsWith('/')) assert.ok(fs.existsSync(`public${asset}`), asset);
  }
});

test('importing twice updates in place and keeps ids and fork links', () => {
  const db = seeded();
  const before = getProject(db, 'esp32-co2-monitor')!;
  importProjects(db, seeds);
  assert.deepEqual(getProject(db, 'esp32-co2-monitor'), before);
  assert.equal(list(db).total, seeds.length);
});

test('a failing import leaves the database untouched', () => {
  const db = openDb(':memory:');
  const orphan = { ...seeds[0], slug: 'orphan', forked_from: 'missing', forked_phase: 'design' as const };
  assert.throws(() => importProjects(db, [seeds[0], orphan]), /"missing" not found/);
  assert.equal(list(db).total, 0);
});

test('search covers both languages, combines with category, and treats % and _ literally', () => {
  const db = seeded();
  assert.equal(list(db, { query: '浇花' }).total, 1);
  assert.equal(list(db, { query: 'PLANT' }).total, 1);
  assert.equal(list(db, { query: 'ESP32', category: 'electronics' }).total, 2);
  assert.equal(list(db, { query: 'ESP32', category: 'plush' }).total, 0);
  assert.equal(list(db, { query: '%' }).total, 0);
  assert.equal(list(db, { query: '_' }).total, 0);
  assert.equal(countByCategory(db, 'ESP32').electronics, 2);
});

test('paging walks through all projects once, newest first', () => {
  const db = seeded();
  const seen = [0, 3, 6].flatMap((offset) => list(db, { limit: 3, offset }).projects);
  assert.equal(new Set(seen.map((p) => p.id)).size, seeds.length);
  const dates = seen.map((p) => p.created_at);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('create fills in the missing language, all four phases, and the cost', () => {
  const db = openDb(':memory:');
  const project = createProject(
    db,
    create({
      title_zh: '测试',
      category: 'hybrid',
      bom: [{ name_en: 'Bolt', qty: 3, unit_price: 0.1 }],
      phases: [{ key: 'prototype', status: 'done' }],
    }),
  );
  assert.equal(project.title_en, '测试');
  assert.match(project.slug, /^project-[0-9a-f]{8}$/);
  assert.deepEqual(project.phases.map((p) => p.status), ['planned', 'done', 'planned', 'planned']);
  assert.equal(project.cost_estimate, 0.3);
  assert.deepEqual(getProject(db, project.id), project);
});

test('slugs stay unique', () => {
  const db = openDb(':memory:');
  const slugs = [1, 2, 3].map(() => createProject(db, create({ title_en: 'Café Lamp!', category: 'hybrid' })).slug);
  assert.deepEqual(slugs, ['cafe-lamp', 'cafe-lamp-2', 'cafe-lamp-3']);
  assert.equal(slugify('  --A  B--  '), 'a-b');
});

test('a fork copies work up to the chosen phase and nothing after it', () => {
  const db = seeded();
  const parent = getProject(db, 'one-piece-phone-stand')!;
  const fork = forkProject(db, forkProjectInput.parse({ project: parent.slug, phase: 'prototype', title_zh: '新版' }))!;
  assert.deepEqual(fork.phases.slice(0, 2), parent.phases.slice(0, 2));
  assert.ok(fork.phases.slice(2).every((p) => p.status === 'planned' && !p.summary_zh && !p.assembly.length));
  assert.deepEqual(fork.bom, parent.bom);
  assert.equal(fork.forked_from, parent.id);
  assert.equal(fork.forked_phase, 'prototype');
  assert.equal(fork.title_en, '新版');
  assert.deepEqual(listForks(db, parent.id).map((p) => p.id), [fork.id]);
  assert.deepEqual(getProject(db, parent.id), parent);
});

test('category whitelist strictly allows only 6 categories and rejects papercraft', () => {
  assert.deepEqual([...CATEGORIES], ['3d-print', 'plush', 'electronics', 'mechanical', 'hybrid', 'online-service']);
  assert.equal(createProjectInput.safeParse({ title_en: 'x', category: 'papercraft' }).success, false);
  assert.equal(upsertProjectInput.safeParse({ slug: 'x', title_en: 'x', category: 'papercraft' }).success, false);
  assert.equal(updateProjectInput.safeParse({ project: 'x', category: 'papercraft' }).success, false);
  assert.equal(listProjectsInput.safeParse({ category: 'papercraft' }).success, false);
  const db = seeded();
  const counts = countByCategory(db);
  assert.deepEqual(Object.keys(counts).sort(), ['3d-print', 'electronics', 'hybrid', 'mechanical', 'online-service', 'plush']);
  assert.equal('papercraft' in counts, false);
});

test('deleting a parent keeps its forks', () => {
  const db = seeded();
  assert.ok(deleteProject(db, 'esp32-desk-climate-monitor'));
  assert.equal(getProject(db, 'esp32-co2-monitor')!.forked_from, null);
  assert.equal(deleteProject(db, 'nope'), false);
});

test('unsafe or malformed links are rejected', () => {
  const ok = (extra: object) => createProjectInput.safeParse({ title_en: 'x', category: 'plush', ...extra }).success;
  assert.ok(ok({ thumbnail: '/thumbs/a.jpg', github_url: 'https://github.com/a/b' }));
  for (const thumbnail of ['javascript:alert(1)', 'http://a.com/x.png', '//evil.com/x.png', 'data:text/html,x']) {
    assert.equal(ok({ thumbnail }), false, thumbnail);
  }
  for (const github_url of ['https://github.com.evil.com/a', 'https://evil.com/github.com', 'javascript:1']) {
    assert.equal(ok({ github_url }), false, github_url);
  }
  assert.equal(ok({ phases: [{ key: 'design' }, { key: 'design' }] }), false);
  assert.equal(ok({ difficulty: 6 }), false);
  assert.equal(ok({ dificulty: 3 }), false);
});

test('the limiter blocks after the maximum and recovers when the window ends', () => {
  const allow = createLimiter(2, 1000);
  assert.deepEqual([allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 2), allow('a', 1000)], [true, true, false, true, true]);
});
