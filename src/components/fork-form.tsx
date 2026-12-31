'use client';

import { useActionState, useState } from 'react';
import type { ForkState } from '@/app/[lang]/projects/[slug]/fork/actions.ts';
import { getDict, type Lang } from '@/lib/i18n.ts';
import { PHASE_KEYS, type PhaseKey } from '@/lib/taxonomy.ts';

type Props = {
  lang: Lang;
  initialPhase: PhaseKey;
  initialTitle: string;
  action: (previous: ForkState, form: FormData) => Promise<ForkState>;
};

export function ForkForm({ lang, initialPhase, initialTitle, action }: Props) {
  const t = getDict(lang);
  const [phase, setPhase] = useState<PhaseKey>(initialPhase);
  const [state, submit, pending] = useActionState(action, {
    error: null,
    values: { title: initialTitle, description: '', github: '' },
  });
  const chosen = PHASE_KEYS.indexOf(phase);

  return (
    <form action={submit} className="mt-8 grid gap-6">
      <fieldset>
        <legend className="font-semibold">{t.forkPhase}</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PHASE_KEYS.map((key, i) => (
            <label
              key={key}
              className={`flex min-h-16 cursor-pointer flex-col justify-center rounded-md border px-3 py-2 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-mat ${
                i <= chosen ? 'border-mat bg-mat text-on-mat' : 'border-line bg-sheet'
              }`}
            >
              <input type="radio" name="phase" value={key} checked={key === phase} onChange={() => setPhase(key)} className="sr-only" />
              <span className="font-semibold">{t.phase[key]}</span>
              <span className="text-sm">{i <= chosen ? t.forkCopied : t.forkEmpty}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1.5">
        <span className="font-semibold">{t.forkName}</span>
        <input name="title" required maxLength={120} defaultValue={state.values.title} className="field" />
      </label>
      <label className="grid gap-1.5">
        <span className="font-semibold">{t.forkDescription}</span>
        <textarea name="description" rows={4} maxLength={5000} defaultValue={state.values.description} className="field" />
      </label>
      <label className="grid gap-1.5">
        <span className="font-semibold">{t.forkGithub}</span>
        <input name="github_url" type="url" maxLength={300} placeholder="https://github.com/" defaultValue={state.values.github} className="field" />
      </label>
      {state.error && (
        <p role="alert" className="font-medium text-danger">
          {t[state.error]}
        </p>
      )}
      <div>
        <button type="submit" disabled={pending} className="btn-solid disabled:opacity-60">
          {pending ? t.forkSubmitting : t.forkSubmit}
        </button>
        <p className="mt-3 text-sm text-soft">{t.forkNote}</p>
      </div>
    </form>
  );
}
