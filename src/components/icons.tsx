const star = 'M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z';

export function Difficulty({ value, label }: { value: number; label: string }) {
  return (
    <span role="img" aria-label={label} className="inline-flex gap-0.5 text-signal">
      {[1, 2, 3, 4, 5].map((n) => (
        <svg key={n} viewBox="0 0 20 20" className="size-4" aria-hidden="true">
          <path d={star} fill={n <= value ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.2" />
        </svg>
      ))}
    </span>
  );
}

export function LogoMark() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
      <path className="fill-mat" d="M9 3h14l7 13-7 13H9L2 16z" />
      <circle cx="16" cy="16" r="6.5" className="fill-page" />
    </svg>
  );
}

export function ForkIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="5" cy="4" r="2" />
      <circle cx="15" cy="4" r="2" />
      <circle cx="5" cy="16" r="2" />
      <path d="M5 6v8M15 6v1.5c0 2.5-2 3-5 3.5s-5 1-5 3" />
    </svg>
  );
}

export function SearchIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="M13 13l4.5 4.5" strokeLinecap="round" />
    </svg>
  );
}
