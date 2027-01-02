import type { HubProjectOption } from '@/components/manufacture-hub.tsx';
import { getDb } from './db.ts';
import { listProjects } from './projects.ts';
import { listProjectsInput } from './schema.ts';

export function loadHubProjects(): HubProjectOption[] {
  const db = getDb();
  const firstBatch = listProjects(db, listProjectsInput.parse({ limit: 100, offset: 0, sort: 'newest' }));
  const secondBatch =
    firstBatch.total > 100
      ? listProjects(db, listProjectsInput.parse({ limit: 100, offset: 100, sort: 'newest' })).projects
      : [];

  return [...firstBatch.projects, ...secondBatch].map((p) => ({
    slug: p.slug,
    title_zh: p.title_zh,
    title_en: p.title_en,
    category: p.category,
    cost_estimate: p.cost_estimate,
    has_lceda_pcb: p.has_lceda_pcb,
    has_pcb_3d: p.has_pcb_3d,
    has_model_gallery: p.has_model_gallery,
    has_scene_previews: p.has_scene_previews,
    has_assembly_gallery: p.has_assembly_gallery,
    has_software_ui: p.has_software_ui,
  }));
}
