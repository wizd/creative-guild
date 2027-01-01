'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getDict, type Lang } from '@/lib/i18n.ts';

export type LightboxImage = {
  url: string;
  title: string;
  caption?: string;
  badge?: string;
  resolution?: string;
};

type Props = {
  images: LightboxImage[];
  index: number | null;
  lang: Lang;
  onClose: () => void;
  onSelect: (index: number) => void;
  returnFocusTo?: HTMLElement | null;
};

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export function ImageLightbox({ images, index, lang, onClose, onSelect, returnFocusTo }: Props) {
  const t = getDict(lang);
  const [zoom, setZoom] = useState<number>(1);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const wasOpenRef = useRef(false);

  const isOpen = index !== null && index >= 0 && index < images.length;
  const current = isOpen ? images[index] : null;
  const count = images.length;

  const goPrev = useCallback(() => {
    if (index === null || count <= 1) return;
    setZoom(1);
    onSelect((index - 1 + count) % count);
  }, [count, index, onSelect]);

  const goNext = useCallback(() => {
    if (index === null || count <= 1) return;
    setZoom(1);
    onSelect((index + 1) % count);
  }, [count, index, onSelect]);

  const clampZoom = useCallback((value: number) => {
    const rounded = Math.round(value * 2) / 2;
    return Math.max(1, Math.min(3, rounded));
  }, []);

  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      wasOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      requestAnimationFrame(() => closeBtnRef.current?.focus());
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      if (returnFocusTo && document.contains(returnFocusTo)) {
        returnFocusTo.focus();
      }
    }
  }, [isOpen, returnFocusTo]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoom((z) => clampZoom(z + 0.5));
      } else if (event.key === '-') {
        event.preventDefault();
        setZoom((z) => clampZoom(z - 0.5));
      } else if (event.key === '0') {
        event.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clampZoom, goNext, goPrev, isOpen, onClose]);

  if (!isOpen || !current) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t.lightboxDialogLabel}: ${current.title}`}
      data-testid="image-lightbox"
      className="fixed inset-0 z-50 flex flex-col bg-black/88 p-3 text-white backdrop-blur-xs sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Top toolbar */}
      <div className="mx-auto flex w-full max-w-6xl shrink-0 flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          {current.badge && (
            <span className="shrink-0 rounded bg-white/15 px-2 py-0.5 text-xs font-medium text-white">
              {current.badge}
            </span>
          )}
          <span className="truncate text-sm font-semibold sm:text-base">{current.title}</span>
          {count > 1 && (
            <span className="shrink-0 text-xs text-white/75 tabular-nums">
              {index! + 1} / {count}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center rounded-md border border-white/20 bg-white/10 p-0.5" role="group" aria-label={t.lightboxZoomIn}>
            {ZOOM_STEPS.map((step) => (
              <button
                key={step}
                type="button"
                aria-pressed={zoom === step}
                aria-label={`${step}x`}
                onClick={() => setZoom(step)}
                className={`min-h-8 rounded px-2 text-xs font-medium whitespace-nowrap transition-colors ${
                  zoom === step ? 'bg-white text-black' : 'text-white/90 hover:bg-white/15'
                }`}
              >
                {step}×
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-label={t.lightboxZoomOut}
            disabled={zoom <= 1}
            onClick={() => setZoom((z) => clampZoom(z - 0.5))}
            className="min-h-9 rounded-md border border-white/25 bg-white/10 px-2.5 text-sm font-medium whitespace-nowrap hover:bg-white/20 disabled:opacity-40"
          >
            −
          </button>
          <button
            type="button"
            aria-label={t.lightboxZoomIn}
            disabled={zoom >= 3}
            onClick={() => setZoom((z) => clampZoom(z + 0.5))}
            className="min-h-9 rounded-md border border-white/25 bg-white/10 px-2.5 text-sm font-medium whitespace-nowrap hover:bg-white/20 disabled:opacity-40"
          >
            +
          </button>

          {count > 1 && (
            <>
              <button
                type="button"
                aria-label={t.lightboxPrev}
                onClick={goPrev}
                className="min-h-9 rounded-md border border-white/25 bg-white/10 px-3 text-sm font-medium whitespace-nowrap hover:bg-white/20"
              >
                ← {t.lightboxPrev}
              </button>
              <button
                type="button"
                aria-label={t.lightboxNext}
                onClick={goNext}
                className="min-h-9 rounded-md border border-white/25 bg-white/10 px-3 text-sm font-medium whitespace-nowrap hover:bg-white/20"
              >
                {t.lightboxNext} →
              </button>
            </>
          )}

          <button
            ref={closeBtnRef}
            type="button"
            aria-label={t.lightboxClose}
            onClick={onClose}
            className="min-h-9 rounded-md bg-white px-3 text-sm font-semibold text-black whitespace-nowrap hover:bg-white/90"
          >
            {t.lightboxClose}
          </button>
        </div>
      </div>

      {/* Image viewport */}
      <div
        className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 items-center justify-center overflow-auto rounded-lg border border-white/15 bg-black/50 p-2"
        onWheel={(e) => {
          if (Math.abs(e.deltaY) < 4) return;
          e.preventDefault();
          setZoom((z) => clampZoom(z + (e.deltaY < 0 ? 0.5 : -0.5)));
        }}
        onTouchStart={(e) => {
          if (e.touches.length === 1) {
            touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          }
        }}
        onTouchEnd={(e) => {
          if (zoom !== 1 || !touchStartRef.current || e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
          const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
          touchStartRef.current = null;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx > 0) goPrev();
            else goNext();
          }
        }}
      >
        <img
          src={current.url}
          alt={current.caption ? `${current.title} — ${current.caption}` : current.title}
          data-zoom={zoom}
          style={
            zoom === 1
              ? { maxHeight: '72vh', maxWidth: '100%' }
              : { width: `${zoom * 100}%`, maxWidth: 'none', maxHeight: 'none' }
          }
          className="block rounded object-contain select-none"
        />
      </div>

      {/* Caption footer */}
      <div className="mx-auto flex w-full max-w-6xl shrink-0 flex-wrap items-center justify-between gap-2 pt-3 text-sm text-white/85">
        <p className="min-w-0 wrap-anywhere">{current.caption || current.title}</p>
        {current.resolution && (
          <span className="shrink-0 rounded border border-white/20 px-2 py-0.5 text-xs text-white/75 tabular-nums">
            {t.originalResolution}: {current.resolution}
          </span>
        )}
      </div>
    </div>
  );
}
