import { z } from 'zod';
import { ASSET_KINDS } from './assets.ts';
import {
  CATEGORIES,
  PHASE_KEYS,
  PHASE_STATUSES,
  SORT_OPTIONS,
  type Category,
  type PhaseKey,
  type SortOption,
} from './taxonomy.ts';

export * from './taxonomy.ts';

const text = (max: number) => z.string().trim().max(max);

function isHttps(value: string) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

const SITE_PATH = /^\/(?!\/)[\w\-./%]+$/;

const httpsUrl = z.string().max(500).refine(isHttps, 'must be an https:// URL');
const assetUrl = z
  .string()
  .max(500)
  .refine((v) => SITE_PATH.test(v) || isHttps(v), 'must be a site path like /assets/models/a.glb or an https:// URL');
const githubUrl = z
  .string()
  .max(300)
  .regex(/^https:\/\/github\.com\/[\w.-]+(\/[\w./-]*)?$/, 'must be a https://github.com/ URL');

const bomItem = z
  .strictObject({
    name_zh: text(120).optional(),
    name_en: text(120).optional(),
    qty: z.number().positive().max(100000),
    unit: text(20).default('pcs'),
    unit_price: z.number().min(0).max(1_000_000).describe('CNY per unit'),
    url: httpsUrl.optional(),
  })
  .refine((v) => v.name_zh || v.name_en, 'name_zh or name_en is required')
  .transform((v) => ({ ...v, name_zh: v.name_zh || v.name_en!, name_en: v.name_en || v.name_zh! }));

const assemblyStep = z
  .strictObject({
    title_zh: text(120).optional(),
    title_en: text(120).optional(),
    body_zh: text(2000).optional(),
    body_en: text(2000).optional(),
  })
  .refine((v) => v.title_zh || v.title_en, 'title_zh or title_en is required')
  .transform((v) => ({
    title_zh: v.title_zh || v.title_en!,
    title_en: v.title_en || v.title_zh!,
    body_zh: v.body_zh || v.body_en || '',
    body_en: v.body_en || v.body_zh || '',
  }));

const phase = z
  .strictObject({
    key: z.enum(PHASE_KEYS),
    status: z.enum(PHASE_STATUSES).default('planned'),
    summary_zh: text(2000).optional(),
    summary_en: text(2000).optional(),
    model_url: assetUrl.optional().describe('3D model file (.stl, .glb, or .gltf)'),
    files: z
      .array(z.strictObject({ name: text(120).min(1), url: assetUrl }))
      .max(30)
      .default([]),
    assembly: z.array(assemblyStep).max(60).default([]),
  })
  .transform((v) => ({
    ...v,
    summary_zh: v.summary_zh || v.summary_en || '',
    summary_en: v.summary_en || v.summary_zh || '',
  }));

export type BomItem = z.output<typeof bomItem>;
export type AssemblyStep = z.output<typeof assemblyStep>;
export type Phase = z.output<typeof phase>;

export const emptyPhase = (key: PhaseKey): Phase => ({
  key,
  status: 'planned',
  summary_zh: '',
  summary_en: '',
  files: [],
  assembly: [],
});

/** Every stored project has all four phases, in order. */
const phases = z
  .array(phase)
  .max(PHASE_KEYS.length)
  .refine((list) => new Set(list.map((p) => p.key)).size === list.length, 'each phase key may appear once')
  .transform((list) => PHASE_KEYS.map((key) => list.find((p) => p.key === key) ?? emptyPhase(key)));

const partialPhases = z
  .array(phase)
  .max(PHASE_KEYS.length)
  .refine((list) => new Set(list.map((p) => p.key)).size === list.length, 'each phase key may appear once');

const slug = z
  .string()
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'lowercase letters, digits and single hyphens');

const license = text(60).min(1).default('MIT');
const authorName = text(80).min(1);

const projectShape = {
  slug: slug.optional().describe('Derived from title_en when omitted'),
  title_zh: text(120).optional(),
  title_en: text(120).optional(),
  description_zh: text(5000).optional(),
  description_en: text(5000).optional(),
  category: z.enum(CATEGORIES),
  phases: phases.default(() => PHASE_KEYS.map(emptyPhase)),
  bom: z.array(bomItem).max(200).default([]),
  cost_estimate: z.number().min(0).max(100_000_000).optional().describe('CNY. Defaults to the BOM total'),
  difficulty: z.number().int().min(1).max(5).default(3),
  github_url: githubUrl.optional(),
  thumbnail: assetUrl.optional(),
  license: license.optional().transform((v) => v ?? 'MIT'),
  author_name: authorName.optional(),
};

const hasTitle = (v: { title_zh?: string; title_en?: string }) => Boolean(v.title_zh || v.title_en);
const TITLE_REQUIRED = 'title_zh or title_en is required';

export const createProjectInput = z.strictObject(projectShape).refine(hasTitle, TITLE_REQUIRED);

export const upsertProjectInput = z
  .strictObject({
    ...projectShape,
    slug: slug.describe('Unique project slug used for idempotent create-or-update'),
  })
  .refine(hasTitle, TITLE_REQUIRED);

const ref = z.string().trim().min(1).max(100).describe('Project id or slug');

export const updateProjectInput = z.strictObject({
  project: ref,
  title_zh: text(120).min(1).optional(),
  title_en: text(120).min(1).optional(),
  description_zh: text(5000).optional(),
  description_en: text(5000).optional(),
  category: z.enum(CATEGORIES).optional(),
  phases: partialPhases.optional().describe('Phases to update (matched by phase key; omitted phases keep existing data)'),
  bom: z.array(bomItem).max(200).optional(),
  cost_estimate: z.number().min(0).max(100_000_000).optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  github_url: githubUrl.nullable().optional(),
  thumbnail: assetUrl.nullable().optional(),
  license: text(60).min(1).optional(),
  author_name: authorName.nullable().optional(),
});

export const deleteProjectInput = z.strictObject({ project: ref });

/** One record of a bulk-import file: a project plus its history. */
export const importRecord = z
  .strictObject({
    ...projectShape,
    slug,
    created_at: z.iso.datetime().optional(),
    updated_at: z.iso.datetime().optional(),
    forked_from: slug.optional().describe('Slug of the parent project'),
    forked_phase: z.enum(PHASE_KEYS).optional(),
  })
  .refine(hasTitle, TITLE_REQUIRED)
  .refine((v) => Boolean(v.forked_from) === Boolean(v.forked_phase), 'forked_from and forked_phase go together');

export const getProjectInput = z.strictObject({ project: ref });

export const listProjectsInput = z.strictObject({
  category: z.enum(CATEGORIES).optional(),
  query: text(200).optional().describe('Matches titles and descriptions in both languages'),
  limit: z.number().int().min(1).max(100).default(24),
  offset: z.number().int().min(0).default(0),
  sort: z.enum(SORT_OPTIONS).default('newest'),
});

export const forkProjectInput = z.strictObject({
  project: ref,
  phase: z.enum(PHASE_KEYS).describe('Work up to and including this phase is copied; later phases start empty'),
  title_zh: text(120).optional(),
  title_en: text(120).optional(),
  description_zh: text(5000).optional(),
  description_en: text(5000).optional(),
  github_url: githubUrl.optional(),
  author_name: authorName.optional(),
});

export const whoamiInput = z.strictObject({});

export const uploadAssetInput = z.strictObject({
  kind: z.enum(ASSET_KINDS).describe('Asset category: thumb, model, or file'),
  filename: text(160).min(1).describe('Original filename including extension'),
  content_base64: z.string().min(1).describe('Base64-encoded file bytes (decoded max 6 MB; use POST /api/assets up to 50 MB)'),
});

export const issueCredentialInput = z.strictObject({
  label: text(80).min(1).describe('Short identifier for this credential (e.g. official-32-ingestor)'),
  author_name: authorName.describe('Maker or publisher display name'),
  author_url: httpsUrl.optional(),
  role: z.enum(['publisher', 'admin']).default('publisher'),
});

export const listCredentialsInput = z.strictObject({});

export const revokeCredentialInput = z.strictObject({
  credential: z.string().trim().min(1).max(100).describe('Credential id or token_prefix'),
});

export type CreateProjectInput = z.output<typeof createProjectInput>;
export type UpsertProjectInput = z.output<typeof upsertProjectInput>;
export type UpdateProjectInput = z.output<typeof updateProjectInput>;
export type ImportRecord = z.output<typeof importRecord>;
export type ListProjectsInput = z.output<typeof listProjectsInput>;
export type ForkProjectInput = z.output<typeof forkProjectInput>;
export type UploadAssetInput = z.output<typeof uploadAssetInput>;
export type IssueCredentialInput = z.output<typeof issueCredentialInput>;

export type Project = {
  id: string;
  slug: string;
  title_zh: string;
  title_en: string;
  description_zh: string;
  description_en: string;
  category: Category;
  phases: Phase[];
  bom: BomItem[];
  cost_estimate: number;
  difficulty: number;
  github_url: string | null;
  thumbnail: string | null;
  created_at: string;
  updated_at: string | null;
  forked_from: string | null;
  forked_phase: PhaseKey | null;
  author_name: string | null;
  credential_id: string | null;
  license: string;
};

export type SortKey = SortOption;
