import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CATEGORY_COLOR, CategoryTag } from '@/components/category-tag.tsx';
import { Difficulty, ForkIcon } from '@/components/icons.tsx';
import { StlViewer } from '@/components/stl-viewer.tsx';
import { Thumb } from '@/components/thumb.tsx';
import { getDb } from '@/lib/db.ts';
import { formatCost, formatDate, getDict, isLang, pick, type Dict, type Lang } from '@/lib/i18n.ts';
import { bomTotal, getProject, listForks } from '@/lib/projects.ts';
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

function BomTable({ project, lang, t }: { project: Project; lang: Lang; t: Dict }) {
  if (!project.bom.length) return <p className="mt-2 text-soft">{t.bomEmpty}</p>;
  const total = bomTotal(project.bom);
  const other = Math.round((project.cost_estimate - total) * 100) / 100;
  const cell = 'px-3 py-2.5 text-right tabular-nums whitespace-nowrap';
  const sum = (label: string, value: number, strong = false) => (
    <tr className={strong ? 'text-lg font-semibold' : ''}>
      <th scope="row" className="px-3 py-1.5 text-left font-[inherit]">
        {label}
      </th>
      <td className={`${cell} hidden sm:table-cell`} />
      <td className={`${cell} hidden sm:table-cell`} />
      <td className={cell}>{formatCost(value, lang)}</td>
    </tr>
  );
  return (
    <div className="mt-4 rounded-lg border border-line bg-sheet p-1">
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-line text-sm text-soft">
            <th scope="col" className="px-3 py-2 text-left font-medium">{t.bomItem}</th>
            <th scope="col" className={`${cell} hidden font-medium sm:table-cell`}>{t.bomQty}</th>
            <th scope="col" className={`${cell} hidden font-medium sm:table-cell`}>{t.bomUnitPrice}</th>
            <th scope="col" className={`${cell} font-medium`}>{t.bomSubtotal}</th>
          </tr>
        </thead>
        <tbody>
          {project.bom.map((item, i) => (
            <tr key={i} className="border-b border-line align-top">
              <td className="px-3 py-2.5 wrap-anywhere">
                {pick(item, 'name', lang)}
                {item.url && (
                  <a href={item.url} rel="nofollow ugc noopener" className="ml-2 whitespace-nowrap text-link hover:underline">
                    {t.buy}
                  </a>
                )}
                <span className="block text-sm text-soft tabular-nums sm:hidden">
                  {item.qty} {item.unit} × {formatCost(item.unit_price, lang)}
                </span>
              </td>
              <td className={`${cell} hidden sm:table-cell`}>
                {item.qty} {item.unit}
              </td>
              <td className={`${cell} hidden sm:table-cell`}>{formatCost(item.unit_price, lang)}</td>
              <td className={cell}>{formatCost(bomTotal([item]), lang)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {other > 0 && sum(t.bomTotal, total)}
          {other > 0 && sum(t.bomOther, other)}
          {sum(t.cost, project.cost_estimate, true)}
        </tfoot>
      </table>
    </div>
  );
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

  return (
    <article>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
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
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/${lang}?category=${project.category}`} className="inline-flex rounded-full">
              <CategoryTag category={project.category} label={t.category[project.category]} />
            </Link>
            {project.license && (
              <span className="inline-flex items-center rounded-full border border-line bg-sheet px-3 py-1 text-xs font-medium text-soft">
                {t.license}: {project.license}
              </span>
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
            {project.github_url && (
              <a href={project.github_url} rel="nofollow ugc noopener" className="btn-line">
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
      </div>

      <div className="mt-12 grid items-start gap-x-8 gap-y-12 lg:grid-cols-2">
        <section>
          <h2 className="text-2xl">{t.phases}</h2>
          <PhaseList project={project} lang={lang} t={t} />
        </section>
        <section>
          <h2 className="text-2xl">{t.bom}</h2>
          <BomTable project={project} lang={lang} t={t} />
        </section>
      </div>

      {guides.length > 0 && (
        <section className="mt-12">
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
