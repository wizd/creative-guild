import Link from 'next/link';
import { formatCost, getDict, pick, type Lang } from '@/lib/i18n.ts';
import type { Project, ProjectListItem } from '@/lib/schema.ts';
import { CategoryTag } from './category-tag.tsx';
import { Difficulty, ForkIcon } from './icons.tsx';
import { PhaseBar } from './phase-bar.tsx';
import { Thumb } from './thumb.tsx';

export function ProjectCard({
  project,
  lang,
  eager,
}: {
  project: Project | ProjectListItem;
  lang: Lang;
  eager?: boolean;
}) {
  const t = getDict(lang);
  const done = project.phases.filter((p) => p.status === 'done').length;
  const hasPrimaryBadges = Boolean(
    project.has_lceda_pcb ||
      project.has_pcb_3d ||
      project.has_software_ui ||
      project.has_assembly_gallery ||
      project.has_scene_previews,
  );
  const hasBadges = hasPrimaryBadges || Boolean(project.has_model_gallery);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-line bg-sheet transition-colors focus-within:border-mat hover:border-mat">
      <div className="relative">
        <Thumb src={project.thumbnail} category={project.category} eager={eager} />
        <div className="absolute top-3 left-3">
          <CategoryTag category={project.category} label={t.category[project.category]} />
        </div>
        {project.license && (
          <span className="absolute top-3 right-3 rounded bg-black/65 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
            {project.license}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h2 className="text-xl wrap-anywhere">
          <Link href={`/${lang}/projects/${project.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
            {pick(project, 'title', lang)}
          </Link>
        </h2>
        <p className="line-clamp-2 text-soft wrap-anywhere">{pick(project, 'description', lang)}</p>
        {hasBadges && (
          <div className="flex flex-wrap gap-1.5" data-testid="card-engineering-badges">
            {project.has_lceda_pcb && (
              <span className="inline-flex items-center rounded border border-mat/40 bg-mat/12 px-2 py-0.5 text-xs font-semibold text-link">
                {t.badge.lceda_pcb}
              </span>
            )}
            {project.has_pcb_3d && (
              <span
                data-testid="badge-pcb-3d"
                className="inline-flex items-center rounded border border-sky-600/35 bg-sky-500/12 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200"
              >
                {t.badge.pcb_3d}
              </span>
            )}
            {project.has_software_ui && (
              <span
                data-testid="badge-software-ui"
                className="inline-flex items-center rounded border border-violet-600/35 bg-violet-500/12 px-2 py-0.5 text-xs font-semibold text-violet-800 dark:border-violet-400/40 dark:bg-violet-400/15 dark:text-violet-200"
              >
                {t.badge.software_ui}
              </span>
            )}
            {project.has_assembly_gallery && (
              <span className="inline-flex items-center rounded border border-line bg-page px-2 py-0.5 text-xs font-medium text-ink">
                {t.badge.assembly_gallery}
              </span>
            )}
            {project.has_scene_previews && (
              <span className="inline-flex items-center rounded border border-line bg-page px-2 py-0.5 text-xs font-medium text-ink">
                {t.badge.scene_previews}
              </span>
            )}
            {!hasPrimaryBadges && project.has_model_gallery && (
              <span
                data-testid="badge-model-gallery"
                className="inline-flex items-center rounded border border-line bg-page px-2 py-0.5 text-xs font-medium text-soft"
              >
                {t.badge.model_gallery}
              </span>
            )}
          </div>
        )}
        {project.author_name && (
          <p className="truncate text-sm text-soft">
            {t.author}: {project.author_name}
          </p>
        )}
        {project.forked_phase && (
          <p className="flex items-center gap-1.5 text-sm text-soft">
            <ForkIcon />
            {t.forksFrom(t.phase[project.forked_phase])}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-3 pt-1">
          <Difficulty value={project.difficulty} label={t.difficultyOf(project.difficulty)} />
          <span className="text-lg font-semibold tabular-nums">{formatCost(project.cost_estimate, lang)}</span>
        </div>
        <PhaseBar phases={project.phases} label={t.progress(done)} />
      </div>
    </article>
  );
}
