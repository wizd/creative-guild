import { randomUUID } from 'node:crypto';
import type { AuthPrincipal } from './credentials.ts';
import type { Db } from './db.ts';
import { computeEngineeringFlags, type EngineeringSpec } from './engineering.ts';
import {
  CATEGORIES,
  ENGINEERING_FILTERS,
  PHASE_KEYS,
  emptyPhase,
  type BomItem,
  type Category,
  type CreateProjectInput,
  type EngineeringFilter,
  type ForkProjectInput,
  type ImportRecord,
  type ListProjectsInput,
  type Project,
  type ProjectListItem,
  type SortOption,
  type UpdateProjectInput,
  type UpsertProjectInput,
} from './schema.ts';

type DbColumns = Omit<
  Project,
  | 'phases'
  | 'bom'
  | 'engineering_spec'
  | 'has_lceda_pcb'
  | 'has_pcb_3d'
  | 'has_assembly_gallery'
  | 'has_scene_previews'
  | 'has_software_ui'
  | 'has_model_gallery'
> & {
  phases: string;
  bom: string;
  engineering_spec: string | null;
};

type Row = Omit<DbColumns, 'engineering_spec'> & { engineering_spec?: string | null };

const fromRow = (row: Row): Project => {
  let engineering_spec: EngineeringSpec | null = null;
  if (typeof row.engineering_spec === 'string' && row.engineering_spec.trim()) {
    try {
      engineering_spec = JSON.parse(row.engineering_spec) as EngineeringSpec;
    } catch {
      engineering_spec = null;
    }
  }
  const flags = computeEngineeringFlags(engineering_spec);
  return {
    id: row.id,
    slug: row.slug,
    title_zh: row.title_zh,
    title_en: row.title_en,
    description_zh: row.description_zh,
    description_en: row.description_en,
    category: row.category,
    phases: JSON.parse(row.phases),
    bom: JSON.parse(row.bom),
    cost_estimate: row.cost_estimate,
    difficulty: row.difficulty,
    github_url: row.github_url ?? null,
    thumbnail: row.thumbnail ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at ?? null,
    forked_from: row.forked_from ?? null,
    forked_phase: row.forked_phase ?? null,
    author_name: row.author_name ?? null,
    credential_id: row.credential_id ?? null,
    license: row.license || 'MIT',
    engineering_spec,
    ...flags,
  };
};

export function toProjectListItem(project: Project): ProjectListItem {
  const { engineering_spec: _omit, ...rest } = project;
  return rest;
}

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

const FEATURE_SQL: Record<EngineeringFilter, string> = {
  lceda_pcb: `(engineering_spec IS NOT NULL AND json_type(engineering_spec, '$.pcb') = 'object' AND json_extract(engineering_spec, '$.pcb.fab_ready') = 1)`,
  pcb_3d: `(engineering_spec IS NOT NULL AND json_type(engineering_spec, '$.pcb.images') = 'array' AND EXISTS (SELECT 1 FROM json_each(engineering_spec, '$.pcb.images') WHERE json_extract(value, '$.side') IN ('3d_top', '3d_bottom')))`,
  software_ui: `(engineering_spec IS NOT NULL AND COALESCE(json_array_length(engineering_spec, '$.software_ui'), 0) > 0)`,
  assembly_gallery: `(engineering_spec IS NOT NULL AND COALESCE(json_array_length(engineering_spec, '$.assembly_gallery'), 0) > 0)`,
  scene_previews: `(engineering_spec IS NOT NULL AND COALESCE(json_array_length(engineering_spec, '$.scene_previews'), 0) > 0)`,
  model_gallery: `(engineering_spec IS NOT NULL AND COALESCE(json_array_length(engineering_spec, '$.model_gallery'), 0) > 0)`,
};

function filter({
  category,
  query,
  feature,
}: {
  category?: Category;
  query?: string;
  feature?: EngineeringFilter;
}) {
  const where: string[] = [];
  const params: Record<string, string> = {};
  if (category) {
    where.push('category = @category');
    params.category = category;
  }
  if (query) {
    params.like = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    const columns = ['title_zh', 'title_en', 'description_zh', 'description_en', 'author_name'];
    where.push(`(${columns.map((c) => `COALESCE(${c}, '') LIKE @like ESCAPE '\\'`).join(' OR ')})`);
  }
  if (feature) {
    where.push(FEATURE_SQL[feature]);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

const ORDER_BY: Record<SortOption, string> = {
  newest: 'ORDER BY created_at DESC, id',
  difficulty: 'ORDER BY difficulty ASC, created_at DESC, id',
  cost: 'ORDER BY cost_estimate ASC, created_at DESC, id',
};

export function listProjects(db: Db, input: ListProjectsInput) {
  const { sql, params } = filter(input);
  const { total } = db.prepare(`SELECT count(*) AS total FROM projects ${sql}`).get(params) as { total: number };
  const order = ORDER_BY[input.sort ?? 'newest'] ?? ORDER_BY.newest;
  const rows = db
    .prepare(`SELECT * FROM projects ${sql} ${order} LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: input.limit, offset: input.offset }) as Row[];
  return { projects: rows.map(fromRow), total };
}

export function countByCategory(db: Db, query?: string, feature?: EngineeringFilter): Record<Category, number> {
  const { sql, params } = filter({ query, feature });
  const rows = db
    .prepare(`SELECT category, count(*) AS n FROM projects ${sql} GROUP BY category`)
    .all(params) as { category: Category; n: number }[];
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const { category, n } of rows) {
    if (Object.hasOwn(counts, category)) counts[category] = n;
  }
  return counts;
}

export function countByFeature(db: Db, category?: Category, query?: string): Record<EngineeringFilter, number> {
  const result = {} as Record<EngineeringFilter, number>;
  for (const f of ENGINEERING_FILTERS) {
    const { sql, params } = filter({ category, query, feature: f });
    const row = db.prepare(`SELECT count(*) AS n FROM projects ${sql}`).get(params) as { n: number };
    result[f] = row.n;
  }
  return result;
}

export function getProject(db: Db, idOrSlug: string): Project | null {
  const row = db.prepare('SELECT * FROM projects WHERE id = @ref OR slug = @ref').get({ ref: idOrSlug });
  return row ? fromRow(row as Row) : null;
}

export function listForks(db: Db, id: string): Project[] {
  return (db.prepare('SELECT * FROM projects WHERE forked_from = ? ORDER BY created_at').all(id) as Row[]).map(fromRow);
}

function save(db: Db, project: Project) {
  const row: DbColumns = {
    id: project.id,
    slug: project.slug,
    title_zh: project.title_zh,
    title_en: project.title_en,
    description_zh: project.description_zh,
    description_en: project.description_en,
    category: project.category,
    phases: JSON.stringify(project.phases),
    bom: JSON.stringify(project.bom),
    cost_estimate: project.cost_estimate,
    difficulty: project.difficulty,
    github_url: project.github_url,
    thumbnail: project.thumbnail,
    created_at: project.created_at,
    updated_at: project.updated_at,
    forked_from: project.forked_from,
    forked_phase: project.forked_phase,
    author_name: project.author_name,
    credential_id: project.credential_id,
    license: project.license,
    engineering_spec: project.engineering_spec ? JSON.stringify(project.engineering_spec) : null,
  };
  const columns = Object.keys(row);
  const updates = columns.filter((c) => c !== 'id' && c !== 'slug').map((c) => `${c} = excluded.${c}`);
  db.prepare(
    `INSERT INTO projects (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})
     ON CONFLICT (slug) DO UPDATE SET ${updates.join(', ')}`,
  ).run(row);
}

export type ProjectActor = Pick<AuthPrincipal, 'role' | 'author_name' | 'credential_id'>;

export function canMutateProject(project: Project, actor: ProjectActor): boolean {
  if (actor.role === 'admin') return true;
  if (actor.role === 'publisher' && actor.credential_id && project.credential_id === actor.credential_id) {
    return true;
  }
  return false;
}

function toProject(input: CreateProjectInput, slug: string, actor?: ProjectActor): Project {
  const now = new Date().toISOString();
  const engineering_spec = input.engineering_spec ?? null;
  const flags = computeEngineeringFlags(engineering_spec);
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
    created_at: now,
    updated_at: now,
    forked_from: null,
    forked_phase: null,
    author_name: input.author_name ?? actor?.author_name ?? null,
    credential_id: actor?.credential_id ?? null,
    license: input.license ?? 'MIT',
    engineering_spec,
    ...flags,
  };
}

export function createProject(db: Db, input: CreateProjectInput, actor?: ProjectActor): Project {
  return db
    .transaction(() => {
      const project = toProject(input, freeSlug(db, input.slug ?? slugify(input.title_en ?? '')), actor);
      save(db, project);
      return project;
    })
    .immediate();
}

export function upsertProject(
  db: Db,
  input: UpsertProjectInput,
  actor: ProjectActor,
): { ok: true; project: Project; created: boolean } | { ok: false; reason: 'forbidden' } {
  return db
    .transaction(() => {
      const existing = getProject(db, input.slug);
      if (!existing) {
        const project = toProject(input, input.slug, actor);
        save(db, project);
        return { ok: true as const, project, created: true };
      }
      if (!canMutateProject(existing, actor)) {
        return { ok: false as const, reason: 'forbidden' as const };
      }
      const nextSpec = input.engineering_spec !== undefined ? input.engineering_spec : existing.engineering_spec;
      const flags = computeEngineeringFlags(nextSpec);
      const updated = toProject(input, existing.slug, actor);
      updated.id = existing.id;
      updated.created_at = existing.created_at;
      updated.updated_at = new Date().toISOString();
      updated.forked_from = existing.forked_from;
      updated.forked_phase = existing.forked_phase;
      updated.credential_id = existing.credential_id ?? actor.credential_id ?? null;
      updated.author_name = input.author_name ?? existing.author_name ?? actor.author_name ?? null;
      updated.engineering_spec = nextSpec;
      updated.has_lceda_pcb = flags.has_lceda_pcb;
      updated.has_pcb_3d = flags.has_pcb_3d;
      updated.has_assembly_gallery = flags.has_assembly_gallery;
      updated.has_scene_previews = flags.has_scene_previews;
      updated.has_software_ui = flags.has_software_ui;
      updated.has_model_gallery = flags.has_model_gallery;
      save(db, updated);
      return { ok: true as const, project: updated, created: false };
    })
    .immediate();
}

export function updateProject(
  db: Db,
  input: UpdateProjectInput,
  actor: ProjectActor,
): { ok: true; project: Project } | { ok: false; reason: 'not_found' | 'forbidden' } {
  return db
    .transaction(() => {
      const existing = getProject(db, input.project);
      if (!existing) return { ok: false as const, reason: 'not_found' as const };
      if (!canMutateProject(existing, actor)) return { ok: false as const, reason: 'forbidden' as const };

      const mergedPhases = input.phases
        ? PHASE_KEYS.map(
            (key) =>
              input.phases!.find((p) => p.key === key) ??
              existing.phases.find((p) => p.key === key) ??
              emptyPhase(key),
          )
        : existing.phases;

      const nextBom = input.bom ?? existing.bom;
      const nextCost =
        input.cost_estimate !== undefined
          ? input.cost_estimate
          : input.bom !== undefined && existing.cost_estimate === bomTotal(existing.bom)
            ? bomTotal(nextBom)
            : existing.cost_estimate;

      const nextSpec = input.engineering_spec !== undefined ? input.engineering_spec : existing.engineering_spec;
      const flags = computeEngineeringFlags(nextSpec);

      const updated: Project = {
        ...existing,
        title_zh: input.title_zh ?? existing.title_zh,
        title_en: input.title_en ?? existing.title_en,
        description_zh: input.description_zh ?? existing.description_zh,
        description_en: input.description_en ?? existing.description_en,
        category: input.category ?? existing.category,
        phases: mergedPhases,
        bom: nextBom,
        cost_estimate: nextCost,
        difficulty: input.difficulty ?? existing.difficulty,
        github_url: input.github_url !== undefined ? input.github_url : existing.github_url,
        thumbnail: input.thumbnail !== undefined ? input.thumbnail : existing.thumbnail,
        license: input.license ?? existing.license,
        author_name: input.author_name !== undefined ? input.author_name : existing.author_name,
        engineering_spec: nextSpec,
        ...flags,
        updated_at: new Date().toISOString(),
      };
      save(db, updated);
      return { ok: true as const, project: updated };
    })
    .immediate();
}

export function deleteProjectAuthorized(
  db: Db,
  idOrSlug: string,
  actor: ProjectActor,
): { ok: true; deleted: { id: string; slug: string } } | { ok: false; reason: 'not_found' | 'forbidden' } {
  return db
    .transaction(() => {
      const existing = getProject(db, idOrSlug);
      if (!existing) return { ok: false as const, reason: 'not_found' as const };
      if (!canMutateProject(existing, actor)) return { ok: false as const, reason: 'forbidden' as const };
      db.prepare('DELETE FROM projects WHERE id = ?').run(existing.id);
      return { ok: true as const, deleted: { id: existing.id, slug: existing.slug } };
    })
    .immediate();
}

/** Copies a project up to and including `phase`; the later phases start empty. Null when the parent is unknown. */
export function forkProject(db: Db, input: ForkProjectInput, actor?: ProjectActor): Project | null {
  return db
    .transaction(() => {
      const parent = getProject(db, input.project);
      if (!parent) return null;
      const last = PHASE_KEYS.indexOf(input.phase);
      const title_zh = input.title_zh || input.title_en || `${parent.title_zh}（Fork）`;
      const title_en = input.title_en || input.title_zh || `${parent.title_en} (fork)`;
      const now = new Date().toISOString();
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
        created_at: now,
        updated_at: now,
        forked_from: parent.id,
        forked_phase: input.phase,
        author_name: input.author_name ?? actor?.author_name ?? null,
        credential_id: actor?.credential_id ?? null,
        license: parent.license || 'MIT',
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
      if (existing) project.id = existing.id;
      project.created_at = record.created_at ?? existing?.created_at ?? project.created_at;
      project.updated_at = record.updated_at ?? existing?.updated_at ?? project.created_at;
      project.credential_id = existing?.credential_id ?? null;
      project.author_name = record.author_name ?? existing?.author_name ?? null;
      project.license = record.license ?? existing?.license ?? 'MIT';
      if (record.engineering_spec === undefined && existing?.engineering_spec) {
        project.engineering_spec = existing.engineering_spec;
        Object.assign(project, computeEngineeringFlags(project.engineering_spec));
      }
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

export const deleteProject = (db: Db, idOrSlug: string) =>
  db.prepare('DELETE FROM projects WHERE id = @ref OR slug = @ref').run({ ref: idOrSlug }).changes > 0;
