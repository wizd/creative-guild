import { randomUUID } from 'node:crypto';
import type { Db } from './db.ts';
import {
  CATEGORIES,
  PHASE_KEYS,
  emptyPhase,
  type BomItem,
  type Category,
  type CreateProjectInput,
  type ForkProjectInput,
  type ImportRecord,
  type ListProjectsInput,
  type Project,
} from './schema.ts';

type Row = Omit<Project, 'phases' | 'bom'> & { phases: string; bom: string };

const fromRow = (row: Row): Project => ({ ...row, phases: JSON.parse(row.phases), bom: JSON.parse(row.bom) });

export const bomTotal = (bom: BomItem[]) =>
  Math.round(bom.reduce((sum, item) => sum + item.qty * item.unit_price, 0) * 100) / 100;

export function slugify(title: string) {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
}

function freeSlug(db: Db, wanted: string) {
  const base = wanted || `project-${randomUUID().slice(0, 8)}`;
  const taken = db.prepare('SELECT 1 FROM projects WHERE slug = ?');
  let slug = base;
  for (let n = 2; taken.get(slug); n++) slug = `${base}-${n}`;
  return slug;
}

function filter({ category, query }: { category?: Category; query?: string }) {
  const where: string[] = [];
  const params: Record<string, string> = {};
  if (category) {
    where.push('category = @category');
    params.category = category;
  }
  if (query) {
    params.like = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    const columns = ['title_zh', 'title_en', 'description_zh', 'description_en'];
    where.push(`(${columns.map((c) => `${c} LIKE @like ESCAPE '\\'`).join(' OR ')})`);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export function listProjects(db: Db, input: ListProjectsInput) {
  const { sql, params } = filter(input);
  const { total } = db.prepare(`SELECT count(*) AS total FROM projects ${sql}`).get(params) as { total: number };
  const rows = db
    .prepare(`SELECT * FROM projects ${sql} ORDER BY created_at DESC, id LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: input.limit, offset: input.offset }) as Row[];
  return { projects: rows.map(fromRow), total };
}

export function countByCategory(db: Db, query?: string): Record<Category, number> {
  const { sql, params } = filter({ query });
  const rows = db
    .prepare(`SELECT category, count(*) AS n FROM projects ${sql} GROUP BY category`)
    .all(params) as { category: Category; n: number }[];
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const { category, n } of rows) counts[category] = n;
  return counts;
}

export function getProject(db: Db, idOrSlug: string): Project | null {
  const row = db.prepare('SELECT * FROM projects WHERE id = @ref OR slug = @ref').get({ ref: idOrSlug });
  return row ? fromRow(row as Row) : null;
}

export function listForks(db: Db, id: string): Project[] {
  return (db.prepare('SELECT * FROM projects WHERE forked_from = ? ORDER BY created_at').all(id) as Row[]).map(fromRow);
}

function save(db: Db, project: Project) {
  const row: Row = { ...project, phases: JSON.stringify(project.phases), bom: JSON.stringify(project.bom) };
  const columns = Object.keys(row);
  const updates = columns.filter((c) => c !== 'id' && c !== 'slug').map((c) => `${c} = excluded.${c}`);
  db.prepare(
    `INSERT INTO projects (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})
     ON CONFLICT (slug) DO UPDATE SET ${updates.join(', ')}`,
  ).run(row);
}

function toProject(input: CreateProjectInput, slug: string): Project {
  return {
    id: randomUUID(),
    slug,
    title_zh: input.title_zh || input.title_en!,
    title_en: input.title_en || input.title_zh!,
    description_zh: input.description_zh || input.description_en || '',
    description_en: input.description_en || input.description_zh || '',
    category: input.category,
    phases: input.phases,
    bom: input.bom,
    cost_estimate: input.cost_estimate ?? bomTotal(input.bom),
    difficulty: input.difficulty,
    github_url: input.github_url ?? null,
    thumbnail: input.thumbnail ?? null,
    created_at: new Date().toISOString(),
    forked_from: null,
    forked_phase: null,
  };
}

export function createProject(db: Db, input: CreateProjectInput): Project {
  return db
    .transaction(() => {
      const project = toProject(input, freeSlug(db, input.slug ?? slugify(input.title_en ?? '')));
      save(db, project);
      return project;
    })
    .immediate();
}

/** Copies a project up to and including `phase`; the later phases start empty. Null when the parent is unknown. */
export function forkProject(db: Db, input: ForkProjectInput): Project | null {
  return db
    .transaction(() => {
      const parent = getProject(db, input.project);
      if (!parent) return null;
      const last = PHASE_KEYS.indexOf(input.phase);
      const title_zh = input.title_zh || input.title_en || `${parent.title_zh}（Fork）`;
      const title_en = input.title_en || input.title_zh || `${parent.title_en} (fork)`;
      const fork: Project = {
        ...parent,
        id: randomUUID(),
        slug: freeSlug(db, slugify(title_en) || `${parent.slug}-fork`),
        title_zh,
        title_en,
        description_zh: input.description_zh || input.description_en || parent.description_zh,
        description_en: input.description_en || input.description_zh || parent.description_en,
        phases: parent.phases.map((p, i) => (i <= last ? p : emptyPhase(p.key))),
        github_url: input.github_url ?? null,
        created_at: new Date().toISOString(),
        forked_from: parent.id,
        forked_phase: input.phase,
      };
      save(db, fork);
      return fork;
    })
    .immediate();
}

/** Upserts by slug in one transaction. A parent must already exist or come earlier in the list. */
export function importProjects(db: Db, records: ImportRecord[]) {
  db.transaction(() => {
    for (const record of records) {
      const existing = getProject(db, record.slug);
      const project = toProject(record, record.slug);
      project.created_at = record.created_at ?? existing?.created_at ?? project.created_at;
      if (record.forked_from) {
        const parent = getProject(db, record.forked_from);
        if (!parent) throw new Error(`${record.slug}: forked_from "${record.forked_from}" not found`);
        project.forked_from = parent.id;
        project.forked_phase = record.forked_phase!;
      }
      save(db, project);
    }
  }).immediate();
}

export const deleteProject = (db: Db, slug: string) =>
  db.prepare('DELETE FROM projects WHERE slug = ?').run(slug).changes > 0;
