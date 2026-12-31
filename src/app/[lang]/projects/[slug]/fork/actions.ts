'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/lib/db.ts';
import type { Dict, Lang } from '@/lib/i18n.ts';
import { isLang } from '@/lib/i18n.ts';
import { forkProject } from '@/lib/projects.ts';
import { createLimiter } from '@/lib/rate-limit.ts';
import { forkProjectInput } from '@/lib/schema.ts';

const HOUR = 3600_000;
const perVisitor = createLimiter(10, HOUR);
// The address header can be forged by anyone who reaches the server directly, so cap the total as well.
const everyone = createLimiter(100, HOUR);

type ErrorKey = 'errorName' | 'errorDescription' | 'errorGithub' | 'errorPhase' | 'errorLimit' | 'errorMissing';
export type ForkState = { error: (ErrorKey & keyof Dict) | null; values: { title: string; description: string; github: string } };

const FIELD_ERRORS: Record<string, ErrorKey> = {
  title_zh: 'errorName',
  title_en: 'errorName',
  description_zh: 'errorDescription',
  description_en: 'errorDescription',
  github_url: 'errorGithub',
  phase: 'errorPhase',
};

export async function createFork(lang: Lang, slug: string, _previous: ForkState, form: FormData): Promise<ForkState> {
  const field = (name: string) => String(form.get(name) ?? '').trim();
  const values = { title: field('title'), description: field('description'), github: field('github_url') };
  if (!values.title) return { error: 'errorName', values };

  const language = isLang(lang) ? lang : 'en';
  const parsed = forkProjectInput.safeParse({
    project: slug,
    phase: field('phase'),
    [`title_${language}`]: values.title,
    [`description_${language}`]: values.description || undefined,
    github_url: values.github || undefined,
  });
  if (!parsed.success) {
    return { error: FIELD_ERRORS[String(parsed.error.issues[0].path[0])] ?? 'errorMissing', values };
  }

  const from = await headers();
  const address = from.get('cf-connecting-ip') ?? from.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  if (!perVisitor(address) || !everyone('all')) return { error: 'errorLimit', values };

  const fork = forkProject(getDb(), parsed.data);
  if (!fork) return { error: 'errorMissing', values };
  redirect(`/${language}/projects/${fork.slug}`);
}
