import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ManufactureHub, type HubProjectOption } from '@/components/manufacture-hub.tsx';
import { getDb } from '@/lib/db.ts';
import { getDict, isLang } from '@/lib/i18n.ts';
import { listProjects } from '@/lib/projects.ts';
import { listProjectsInput } from '@/lib/schema.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const title = lang === 'zh' ? '制造下单与持续指引中心' : 'Manufacturing Order & Guide Hub';
  const description =
    lang === 'zh'
      ? '使用您自己的 Xometry / MFG.com / Thomasnet 买家账号直接为创客公会开源项目发单报价、下载发单包与使用 Chrome 伴侣插件。'
      : 'Order parts directly with your own Xometry, MFG.com, and Thomasnet buyer accounts, download RFQ packs, and track quotes across all Creative Guild projects.';
  return {
    title,
    description,
    alternates: {
      canonical: `/${lang}/manufacture`,
      languages: { zh: '/zh/manufacture', en: '/en/manufacture' },
    },
  };
}

export default async function ManufacturePage({ params }: Props) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  const t = getDict(lang);

  const db = getDb();
  const firstBatch = listProjects(db, listProjectsInput.parse({ limit: 100, offset: 0, sort: 'newest' }));
  const secondBatch =
    firstBatch.total > 100
      ? listProjects(db, listProjectsInput.parse({ limit: 100, offset: 100, sort: 'newest' })).projects
      : [];

  const projects: HubProjectOption[] = [...firstBatch.projects, ...secondBatch].map((p) => ({
    slug: p.slug,
    title_zh: p.title_zh,
    title_en: p.title_en,
    category: p.category,
  }));

  return (
    <Suspense fallback={<div className="py-12 text-center text-soft">{t.loadingProjects}</div>}>
      <ManufactureHub lang={lang} projects={projects} />
    </Suspense>
  );
}
