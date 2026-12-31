import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ForkForm } from '@/components/fork-form.tsx';
import { getDb } from '@/lib/db.ts';
import { getDict, isLang, pick } from '@/lib/i18n.ts';
import { getProject } from '@/lib/projects.ts';
import { PHASE_KEYS } from '@/lib/schema.ts';
import { createFork } from './actions.ts';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ lang: string; slug: string }>;
  searchParams: Promise<{ phase?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDict(isLang(lang) ? lang : 'en').forkTitle, robots: { index: false } };
}

export default async function ForkPage({ params, searchParams }: Props) {
  const { lang, slug } = await params;
  const project = getProject(getDb(), slug);
  if (!isLang(lang) || !project) notFound();
  const t = getDict(lang);
  const { phase } = await searchParams;
  const title = pick(project, 'title', lang);
  return (
    <div className="mx-auto max-w-2xl">
      <Link href={`/${lang}/projects/${project.slug}`} className="inline-flex min-h-11 items-center text-link hover:underline">
        ← {title}
      </Link>
      <h1 className="mt-2 text-3xl">{t.forkTitle}</h1>
      <p className="mt-2 text-soft">{t.forkIntro(title)}</p>
      <ForkForm
        lang={lang}
        initialPhase={PHASE_KEYS.find((key) => key === phase) ?? 'design'}
        initialTitle={lang === 'zh' ? `${title}（Fork）`.slice(-120) : `${title} (fork)`.slice(-120)}
        action={createFork.bind(null, lang, project.slug)}
      />
    </div>
  );
}
