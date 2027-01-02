import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ManufactureHub } from '@/components/manufacture-hub.tsx';
import { loadHubProjects } from '@/lib/hub-projects.ts';
import { getDict, isLang } from '@/lib/i18n.ts';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLang(lang)) return {};
  const title = lang === 'zh' ? '全链路制造与上架出口中心' : 'Full-Lifecycle Outlets & Manufacturing Hub';
  const description =
    lang === 'zh'
      ? '创客公会全链路多出口中心：覆盖 PCB 打板、拓竹/云端 3D 打印、CNC/1688 柔性打样、国内外众筹与全渠道电商/数字上架（5 大阶段 × 41 核验出口），配套 Chrome 伴侣插件 v2.0。'
      : 'Full-lifecycle outlet hub across 5 stages and 41 verified outlets: PCB fab, Bambu & cloud 3D printing, US/China CNC & OEM, crowdfunding, and retail/digital launch with Chrome Companion v2.0.';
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
  const projects = loadHubProjects();

  return (
    <Suspense fallback={<div className="py-12 text-center text-soft">{t.loadingProjects}</div>}>
      <ManufactureHub lang={lang} projects={projects} />
    </Suspense>
  );
}
