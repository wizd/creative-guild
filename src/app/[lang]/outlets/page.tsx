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
      ? '创客公会 5 大阶段 × 41 核验出口中心：PCB 打板、拓竹/云端 3D 打印、CNC/1688 柔性打样、项目众筹与国内外电商/数字上架。'
      : 'Creative Guild 5-stage × 41 verified outlets hub for PCB fab, Bambu & cloud 3D printing, CNC/OEM, crowdfunding, and retail/digital launch.';
  return {
    title,
    description,
    alternates: {
      canonical: `/${lang}/outlets`,
      languages: { zh: '/zh/outlets', en: '/en/outlets' },
    },
  };
}

export default async function OutletsPage({ params }: Props) {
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
