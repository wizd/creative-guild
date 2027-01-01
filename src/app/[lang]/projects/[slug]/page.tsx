import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { BomWorkbench } from '@/components/bom-workbench.tsx';
import { CATEGORY_COLOR, CategoryTag } from '@/components/category-tag.tsx';
import { EngineeringWorkbench } from '@/components/engineering-workbench.tsx';
import { Difficulty, ForkIcon } from '@/components/icons.tsx';
import { SectionAnchorNav, type AnchorItem } from '@/components/section-anchor-nav.tsx';
import { StlViewer } from '@/components/stl-viewer.tsx';
import { Thumb } from '@/components/thumb.tsx';
import { getDb } from '@/lib/db.ts';
import { hasAnyEngineeringContent } from '@/lib/engineering.ts';
import { formatCost, formatDate, getDict, isLang, pick, type Dict, type Lang } from '@/lib/i18n.ts';
import { getProject, listForks } from '@/lib/projects.ts';
import type { Phase, PhaseStatus, Project } from '@/lib/schema.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ lang: string; slug: string }> };

const load = cache((slug: string) => getProject(getDb(), slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  const project = load(slug);
  if (!isLang(lang) || !project) return {};
  const title = pick(project, 'title', lang);
  const description = pick(project, 'description', lang).slice(0, 200);
  return {
    title,
    description,
    alternates: {
      canonical: `/${lang}/projects/${project.slug}`,
      languages: { zh: `/zh/projects/${project.slug}`, en: `/en/projects/${project.slug}` },
    },
    openGraph: { title, description, images: project.thumbnail ? [project.thumbnail] : [] },
  };
}

const NODE: Record<PhaseStatus, string> = {
  done: 'bg-mat border-mat',
  in_progress: 'bg-page border-mat',
  planned: 'bg-page border-line',
};

function PhaseList({ project, lang, t }: { project: Project; lang: Lang; t: Dict }) {
  const row = (phase: Phase, last: boolean) => (
    <li key={phase.key} className="relative grid grid-cols-[1.25rem_1fr] gap-x-4 pb-8 last:pb-0">
      {!last && <span aria-hidden="true" className="absolute top-7 bottom-[-0.125rem] left-[0.5625rem] w-0.5 bg-line" />}
      <span aria-hidden="true" className={`mt-1.5 size-5 rounded-full border-4 ${NODE[phase.status]}`} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3">
          <h3 className="text-xl">{t.phase[phase.key]}</h3>
          <span className="text-sm text-soft">{t.status[phase.status]}</span>
          <Link
            href={`/${lang}/projects/${project.slug}/fork?phase=${phase.key}`}
            className="ml-auto inline-flex min-h-11 items-center gap-1.5 font-medium text-link hover:underline"
          >
            <ForkIcon />
            {t.forkHere}
          </Link>
        </div>
        <p className={`max-w-prose whitespace-pre-line wrap-anywhere ${pick(phase, 'summary', lang) ? '' : 'text-soft'}`}>
          {pick(phase, 'summary', lang) || t.noSummary}
        </p>
        {phase.files.length > 0 && (
          <ul aria-label={t.files} className="mt-2 flex flex-wrap gap-2">
            {phase.files.map((file, i) => (
              <li key={i}>
                <a href={file.url} rel="nofollow ugc noopener" className="inline-flex min-h-9 items-center rounded-md border border-line bg-sheet px-3 text-sm wrap-anywhere hover:border-mat">
                  {file.name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
  return <ol className="mt-4">{project.phases.map((p, i) => row(p, i === project.phases.length - 1))}</ol>;
}

export default async function ProjectPage({ params }: Props) {
  const { lang, slug } = await params;
  const project = load(slug);
  if (!isLang(lang) || !project) notFound();
  const t = getDict(lang);
  const parent = project.forked_from ? getProject(getDb(), project.forked_from) : null;
  const forks = listForks(getDb(), project.id);
  const models = project.phases.flatMap((p) => (p.model_url ? [{ label: t.phase[p.key], url: p.model_url }] : []));
  const guides = project.phases.filter((p) => p.assembly.length > 0);
  const latest = project.phases.findLast((p) => p.status !== 'planned') ?? project.phases[0];
  const spec = project.engineering_spec;
  const showEngineering = hasAnyEngineeringContent(spec);

  const hasAssemblyWorkbench = Boolean(
    spec &&
      ((spec.assembly_gallery && spec.assembly_gallery.length > 0) ||
        (spec.wiring_routes && spec.wiring_routes.length > 0) ||
        (spec.pin_check && spec.pin_check.length > 0) ||
        (spec.qc_gates && spec.qc_gates.length > 0)),
  );

  const isEngineeringBom = project.bom.some((item) =>
    Boolean(item.designator || item.footprint || item.smt_lib || item.side || item.lcsc || item.lcsc_url),
  );

  // Dynamically assemble engineering section anchor links based on what this project actually has
  const anchors: AnchorItem[] = [{ id: 'overview', label: t.anchorOverview }];
  if (spec?.scene_previews && spec.scene_previews.length > 0) {
    anchors.push({ id: 'scene-previews', label: t.anchorScenes });
  }
  if (spec?.pcb) {
    anchors.push({ id: 'pcb-design', label: t.anchorPcb });
  }
  if (hasAssemblyWorkbench) {
    anchors.push({ id: 'assembly-gallery', label: t.anchorAssembly });
  } else if (guides.length > 0) {
    anchors.push({ id: 'assembly-guide', label: t.assembly });
  }
  anchors.push({ id: 'bom', label: t.anchorBom });
  anchors.push({ id: 'phases-downloads', label: t.anchorPhases });

  return (
    <article>
      {showEngineering && <SectionAnchorNav items={anchors} lang={lang} />}

      <section id="overview" className="scroll-mt-16 grid items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {models.length ? (
          <StlViewer
            key={project.slug}
            models={models}
            color={CATEGORY_COLOR[project.category]}
            lang={lang}
            labels={{
              loading: t.modelLoading,
              error: t.modelError,
              hint: t.modelHint,
              canvas: t.modelLabel,
              size: t.modelSize,
              triangles: t.modelTriangles,
              wireframe: t.wireframe,
              reset: t.resetView,
              download: t.downloadStl,
              retry: t.retry,
            }}
          />
        ) : (
          <Thumb src={project.thumbnail} category={project.category} className="rounded-lg" eager />
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/${lang}?category=${project.category}`} className="inline-flex rounded-full">
              <CategoryTag category={project.category} label={t.category[project.category]} />
            </Link>
            {project.license && (
              <span className="inline-flex items-center rounded-full border border-line bg-sheet px-3 py-1 text-xs font-medium text-soft">
                {t.license}: {project.license}
              </span>
            )}
            {project.has_lceda_pcb && (
              <a
                href="#pcb-design"
                className="inline-flex items-center rounded-full border border-mat/40 bg-mat/15 px-3 py-1 text-xs font-semibold text-link hover:bg-mat/20"
              >
                {t.badge.lceda_pcb}
              </a>
            )}
            {project.has_pcb_3d && (
              <a
                href="#pcb-design"
                data-testid="detail-badge-pcb-3d"
                className="inline-flex items-center rounded-full border border-sky-600/35 bg-sky-500/12 px-3 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-500/20 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200"
              >
                {t.badge.pcb_3d}
              </a>
            )}
            {project.has_assembly_gallery && (
              <a
                href="#assembly-gallery"
                className="inline-flex items-center rounded-full border border-line bg-sheet px-3 py-1 text-xs font-medium text-ink hover:border-mat"
              >
                {t.badge.assembly_gallery}
              </a>
            )}
            {project.has_scene_previews && (
              <a
                href="#scene-previews"
                className="inline-flex items-center rounded-full border border-line bg-sheet px-3 py-1 text-xs font-medium text-ink hover:border-mat"
              >
                {t.badge.scene_previews}
              </a>
            )}
          </div>
          <h1 className="mt-3 text-4xl wrap-anywhere">{pick(project, 'title', lang)}</h1>
          {project.author_name && (
            <p className="mt-2 text-sm text-soft">
              {t.author}: <span className="font-medium text-ink">{project.author_name}</span>
            </p>
          )}
          {parent && project.forked_phase && (
            <p className="mt-2 text-soft">
              {t.forkedFrom(t.phase[project.forked_phase])}{' '}
              <Link href={`/${lang}/projects/${parent.slug}`} className="font-medium text-link hover:underline">
                {pick(parent, 'title', lang)}
              </Link>
            </p>
          )}
          <p className="mt-4 text-lg whitespace-pre-line wrap-anywhere">{pick(project, 'description', lang)}</p>
          <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-line py-4">
            <div>
              <dt className="text-sm text-soft">{t.cost}</dt>
              <dd className="font-display text-3xl font-semibold tabular-nums">{formatCost(project.cost_estimate, lang)}</dd>
            </div>
            <div>
              <dt className="text-sm text-soft">{t.difficulty}</dt>
              <dd className="mt-2">
                <Difficulty value={project.difficulty} label={t.difficultyOf(project.difficulty)} />
              </dd>
            </div>
          </dl>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={`/${lang}/projects/${project.slug}/fork?phase=${latest.key}`} className="btn-solid">
              <ForkIcon />
              {t.forkProject}
            </Link>
            {spec?.pcb?.lceda_url && (
              <a
                href={spec.pcb.lceda_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-line"
              >
                {t.pcbOpenLceda} ↗
              </a>
            )}
            {project.github_url && (
              <a href={project.github_url} target="_blank" rel="nofollow ugc noopener noreferrer" className="btn-line">
                {t.github}
              </a>
            )}
          </div>
          <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">
            <span>
              {t.published} <time dateTime={project.created_at}>{formatDate(project.created_at, lang)}</time>
            </span>
            {project.updated_at && project.updated_at !== project.created_at && (
              <span>
                {t.updated} <time dateTime={project.updated_at}>{formatDate(project.updated_at, lang)}</time>
              </span>
            )}
          </p>
        </div>
      </section>

      {showEngineering && spec && (
        <div className="mt-12">
          <EngineeringWorkbench spec={spec} lang={lang} />
        </div>
      )}

      {isEngineeringBom ? (
        <>
          <section id="bom" className="mt-12 scroll-mt-16">
            <h2 className="text-2xl">{t.bom}</h2>
            <BomWorkbench bom={project.bom} costEstimate={project.cost_estimate} lang={lang} />
          </section>
          <section id="phases-downloads" className="mt-12 scroll-mt-16">
            <h2 className="text-2xl">{t.phases}</h2>
            <PhaseList project={project} lang={lang} t={t} />
          </section>
        </>
      ) : (
        <div className="mt-12 grid items-start gap-x-8 gap-y-12 lg:grid-cols-2">
          <section id="phases-downloads" className="scroll-mt-16">
            <h2 className="text-2xl">{t.phases}</h2>
            <PhaseList project={project} lang={lang} t={t} />
          </section>
          <section id="bom" className="scroll-mt-16">
            <h2 className="text-2xl">{t.bom}</h2>
            <BomWorkbench bom={project.bom} costEstimate={project.cost_estimate} lang={lang} />
          </section>
        </div>
      )}

      {guides.length > 0 && (
        <section id="assembly-guide" className="mt-12 scroll-mt-16">
          <h2 className="text-2xl">{t.assembly}</h2>
          {guides.map((phase) => (
            <div key={phase.key} className="mt-4">
              {guides.length > 1 && <h3 className="text-xl">{t.phase[phase.key]}</h3>}
              <ol className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {phase.assembly.map((step, i) => (
                  <li key={i} className="rounded-lg border border-line bg-sheet p-4">
                    <h4 className="flex gap-2.5 font-semibold wrap-anywhere">
                      <span className="text-link tabular-nums">{i + 1}</span>
                      {pick(step, 'title', lang)}
                    </h4>
                    <p className="mt-1.5 whitespace-pre-line wrap-anywhere">{pick(step, 'body', lang)}</p>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}

      {forks.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl">{t.forks}</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {forks.map((fork) => (
              <li key={fork.id}>
                <Link href={`/${lang}/projects/${fork.slug}`} className="flex items-center gap-4 rounded-lg border border-line bg-sheet p-3 hover:border-mat">
                  <span className="w-28 shrink-0">
                    <Thumb src={fork.thumbnail} category={fork.category} className="rounded" />
                  </span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 font-semibold wrap-anywhere">{pick(fork, 'title', lang)}</span>
                    <span className="text-sm text-soft">{fork.forked_phase && t.forksFrom(t.phase[fork.forked_phase])}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}
