import type { Phase } from '@/lib/schema.ts';

const FILL = {
  done: 'bg-mat',
  in_progress: 'bg-[linear-gradient(90deg,var(--c-mat)_50%,var(--c-line)_50%)]',
  planned: 'bg-line',
};

/** Four segments, one per phase: how far along the project is. */
export function PhaseBar({ phases, label }: { phases: Phase[]; label: string }) {
  return (
    <div role="img" aria-label={label} title={label} className="flex gap-1">
      {phases.map((p) => (
        <span key={p.key} className={`h-1.5 flex-1 rounded-full ${FILL[p.status]}`} />
      ))}
    </div>
  );
}
