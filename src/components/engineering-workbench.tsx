'use client';

import { useMemo, useRef, useState } from 'react';
import {
  isPcb3dImage,
  sortPcbImages,
  sortPcbSides,
  type EngineeringSpec,
  type PcbImageSide,
  type PcbMetricStatus,
  type QcGateStatus,
  type SoftwareUiViewport,
} from '@/lib/engineering.ts';
import { getDict, type Lang } from '@/lib/i18n.ts';
import { ImageLightbox, type LightboxImage } from './image-lightbox.tsx';

type Props = {
  spec: EngineeringSpec;
  lang: Lang;
};

function pickText(lang: Lang, zh?: string, en?: string): string {
  return (lang === 'zh' ? zh || en : en || zh) || '';
}

function metricStatusClass(status?: PcbMetricStatus) {
  switch (status) {
    case 'pass':
      return 'border-mat/40 bg-mat/15 text-link';
    case 'warn':
      return 'border-signal/50 bg-signal/15 text-signal';
    case 'hold':
      return 'border-danger/50 bg-danger/15 text-danger';
    default:
      return 'border-line bg-page text-soft';
  }
}

function qcStatusClass(status?: QcGateStatus) {
  switch (status) {
    case 'pass':
      return 'border-mat/40 bg-mat/15 text-link';
    case 'design_verified':
      return 'border-mat/30 bg-mat/10 text-ink';
    case 'bench_pending':
      return 'border-signal/50 bg-signal/15 text-signal';
    default:
      return 'border-line bg-page text-soft';
  }
}

function uiViewportClass(viewport?: SoftwareUiViewport) {
  switch (viewport) {
    case 'desktop':
      return 'bg-indigo-700 text-white dark:bg-indigo-400 dark:text-slate-950';
    case 'mobile':
      return 'bg-emerald-700 text-white dark:bg-emerald-400 dark:text-slate-950';
    case 'oled':
      return 'bg-amber-600 text-white dark:bg-amber-400 dark:text-slate-950';
    case 'hardware':
      return 'bg-sky-700 text-white dark:bg-sky-400 dark:text-slate-950';
    default:
      return 'bg-violet-700 text-white dark:bg-violet-400 dark:text-slate-950';
  }
}

export function EngineeringWorkbench({ spec, lang }: Props) {
  const t = getDict(lang);

  // 3D model / product static visual gallery
  const modelGallery = spec.model_gallery ?? [];

  // Software UI / console / OLED preview gallery
  const softwareUi = spec.software_ui ?? [];

  // Scene preview selected main image
  const scenePreviews = spec.scene_previews ?? [];
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);

  // PCB layer filter (sorted so 3d_top / 3d_bottom always come first)
  const pcb = spec.pcb;
  const pcbImages = useMemo(() => sortPcbImages(pcb?.images ?? []), [pcb?.images]);
  const [pcbSideFilter, setPcbSideFilter] = useState<PcbImageSide | 'all'>('all');

  // Assembly gallery sorted by step (0 exploded view first, then 1..N)
  const assemblyGallery = useMemo(() => {
    const raw = spec.assembly_gallery ?? [];
    return [...raw].sort((a, b) => (a.step ?? 999) - (b.step ?? 999));
  }, [spec.assembly_gallery]);

  // Wiring routes filters
  const wiringRoutes = spec.wiring_routes ?? [];
  const [wiringGroup, setWiringGroup] = useState('');
  const [wiringQuery, setWiringQuery] = useState('');

  // Pin check filters
  const pinCheck = spec.pin_check ?? [];
  const [pinGroup, setPinGroup] = useState('');
  const [pinQuery, setPinQuery] = useState('');

  const qcGates = spec.qc_gates ?? [];

  // Unified lightbox state across all galleries on this project page
  const [lightboxItems, setLightboxItems] = useState<LightboxImage[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  function openGallery(items: LightboxImage[], index: number, triggerEl: HTMLElement | null) {
    returnFocusRef.current = triggerEl;
    setLightboxItems(items);
    setLightboxIndex(index);
  }

  const modelLightboxList = useMemo<LightboxImage[]>(
    () =>
      modelGallery.map((item) => ({
        url: item.url,
        title: pickText(lang, item.title_zh, item.title_en),
        caption: pickText(lang, item.caption_zh, item.caption_en) || undefined,
        badge: item.tag || t.badge.model_gallery,
      })),
    [lang, modelGallery, t.badge.model_gallery],
  );

  const softwareUiLightboxList = useMemo<LightboxImage[]>(
    () =>
      softwareUi.map((item) => ({
        url: item.url,
        title: pickText(lang, item.title_zh, item.title_en),
        caption: pickText(lang, item.caption_zh, item.caption_en) || undefined,
        badge: item.viewport ? t.uiViewport[item.viewport] : t.badge.software_ui,
      })),
    [lang, softwareUi, t.badge.software_ui, t.uiViewport],
  );

  const sceneLightboxList = useMemo<LightboxImage[]>(
    () =>
      scenePreviews.map((item) => ({
        url: item.url,
        title: pickText(lang, item.title_zh, item.title_en),
        caption: pickText(lang, item.caption_zh, item.caption_en) || undefined,
        badge: t.badge.scene_previews,
        resolution: item.resolution,
      })),
    [lang, scenePreviews, t.badge.scene_previews],
  );

  const pcbSidesPresent = useMemo(() => {
    const set = new Set<PcbImageSide>();
    for (const img of pcbImages) {
      if (img.side) set.add(img.side);
    }
    return sortPcbSides([...set]);
  }, [pcbImages]);

  const filteredPcbImages = useMemo(
    () => (pcbSideFilter === 'all' ? pcbImages : pcbImages.filter((i) => i.side === pcbSideFilter)),
    [pcbImages, pcbSideFilter],
  );

  const pcb3dImages = useMemo(() => filteredPcbImages.filter((img) => isPcb3dImage(img)), [filteredPcbImages]);
  const pcbOtherImages = useMemo(() => filteredPcbImages.filter((img) => !isPcb3dImage(img)), [filteredPcbImages]);

  const pcbLightboxList = useMemo<LightboxImage[]>(
    () =>
      filteredPcbImages.map((item) => ({
        url: item.url,
        title: pickText(lang, item.title_zh, item.title_en),
        caption: pickText(lang, item.caption_zh, item.caption_en) || undefined,
        badge: item.side ? t.pcbSide[item.side] : t.badge.lceda_pcb,
      })),
    [filteredPcbImages, lang, t.badge.lceda_pcb, t.pcbSide],
  );

  const assemblyLightboxList = useMemo<LightboxImage[]>(
    () =>
      assemblyGallery.map((item) => ({
        url: item.url,
        title: pickText(lang, item.title_zh, item.title_en),
        caption: pickText(lang, item.caption_zh, item.caption_en) || undefined,
        badge:
          item.step === 0
            ? t.assemblyExploded
            : item.step !== undefined
              ? t.assemblyStepLabel(item.step)
              : t.badge.assembly_gallery,
        resolution: item.resolution,
      })),
    [assemblyGallery, lang, t.assemblyExploded, t.assemblyStepLabel, t.badge.assembly_gallery],
  );

  const wiringGroups = useMemo(() => [...new Set(wiringRoutes.map((r) => r.group))], [wiringRoutes]);
  const filteredWiring = useMemo(() => {
    const q = wiringQuery.trim().toLowerCase();
    return wiringRoutes.filter((r) => {
      if (wiringGroup && r.group !== wiringGroup) return false;
      if (!q) return true;
      return [r.group, r.from, r.to, r.connector, r.note_zh, r.note_en, String(r.length_mm ?? '')]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [wiringGroup, wiringQuery, wiringRoutes]);

  const pinGroups = useMemo(() => [...new Set(pinCheck.map((r) => r.group))], [pinCheck]);
  const filteredPins = useMemo(() => {
    const q = pinQuery.trim().toLowerCase();
    return pinCheck.filter((r) => {
      if (pinGroup && r.group !== pinGroup) return false;
      if (!q) return true;
      return [r.group, r.endpoint, r.pin, r.signal, r.note_zh, r.note_en]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [pinCheck, pinGroup, pinQuery]);

  const safeSceneIdx = Math.min(activeSceneIdx, Math.max(0, scenePreviews.length - 1));
  const activeScene = scenePreviews[safeSceneIdx];

  const pcbSpecs = pcb
    ? ([
        pcb.board_size_mm ? { label: t.pcbSpecBoardSize, value: pcb.board_size_mm } : null,
        pcb.layers !== undefined ? { label: t.pcbSpecLayers, value: t.pcbSpecLayersUnit(pcb.layers) } : null,
        pcb.thickness_mm ? { label: t.pcbSpecThickness, value: pcb.thickness_mm } : null,
        pcb.copper_oz ? { label: t.pcbSpecCopper, value: pcb.copper_oz } : null,
        pcb.surface_finish ? { label: t.pcbSpecFinish, value: pcb.surface_finish } : null,
        pcb.revision ? { label: t.pcbSpecRevision, value: pcb.revision } : null,
      ].filter(Boolean) as { label: string; value: string }[])
    : [];

  const hasAssemblyBlock =
    assemblyGallery.length > 0 || wiringRoutes.length > 0 || pinCheck.length > 0 || qcGates.length > 0;

  return (
    <div className="space-y-12">
      {/* 0. 3D Model & Product Multi-View Gallery */}
      {modelGallery.length > 0 && (
        <section id="model-gallery" className="scroll-mt-16" data-testid="model-gallery-section">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl">{t.modelGalleryTitle}</h2>
              <p className="mt-1 text-sm text-soft">{t.modelGallerySubtitle}</p>
            </div>
            <span className="text-xs font-medium text-soft tabular-nums">{modelGallery.length}</span>
          </div>
          <div
            className={`mt-4 grid gap-4 ${
              modelGallery.length === 1
                ? 'sm:grid-cols-2'
                : modelGallery.length === 2
                  ? 'sm:grid-cols-2'
                  : 'sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {modelGallery.map((item, idx) => {
              const title = pickText(lang, item.title_zh, item.title_en);
              const caption = pickText(lang, item.caption_zh, item.caption_en);
              return (
                <figure key={`${item.url}-${idx}`} className="overflow-hidden rounded-lg border border-line bg-sheet">
                  <button
                    type="button"
                    data-testid="model-gallery-btn"
                    aria-label={`${t.openLightbox}: ${title}`}
                    onClick={(e) => openGallery(modelLightboxList, idx, e.currentTarget)}
                    className="group relative block w-full bg-page/60 text-left"
                  >
                    <img
                      src={item.url}
                      alt={title}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-[1.015]"
                    />
                    {item.tag && (
                      <span className="absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                        {item.tag}
                      </span>
                    )}
                    <span className="absolute right-2 bottom-2 rounded-md bg-black/70 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs transition-colors group-hover:bg-black/85">
                      {t.openLightbox} ⤢
                    </span>
                  </button>
                  <figcaption className="border-t border-line/70 p-3">
                    <h3 className="text-sm font-semibold text-ink wrap-anywhere">{title}</h3>
                    {caption && <p className="mt-1 text-xs text-soft wrap-anywhere">{caption}</p>}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      {/* 1. Scene Previews Gallery */}
      {scenePreviews.length > 0 && activeScene && (
        <section id="scene-previews" className="scroll-mt-16" data-testid="scene-previews-section">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl">{t.scenePreviewsTitle}</h2>
              <p className="mt-1 text-sm text-soft">{t.scenePreviewsSubtitle}</p>
            </div>
            <span className="text-xs font-medium text-soft tabular-nums">
              {safeSceneIdx + 1} / {scenePreviews.length}
            </span>
          </div>

          <div className="mt-4 overflow-hidden rounded-lg border border-line bg-sheet">
            <button
              type="button"
              data-testid="scene-preview-main-btn"
              aria-label={`${t.openLightbox}: ${pickText(lang, activeScene.title_zh, activeScene.title_en)}`}
              onClick={(e) => openGallery(sceneLightboxList, safeSceneIdx, e.currentTarget)}
              className="group relative block w-full bg-page/60 text-left"
            >
              <img
                src={activeScene.url}
                alt={pickText(lang, activeScene.title_zh, activeScene.title_en)}
                className="aspect-video max-h-[520px] w-full object-contain"
              />
              <span className="absolute right-3 bottom-3 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs transition-opacity group-hover:bg-black/85">
                {t.openLightbox} ⤢
              </span>
            </button>
            <div className="flex flex-wrap items-start justify-between gap-3 border-t border-line p-4">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg wrap-anywhere">{pickText(lang, activeScene.title_zh, activeScene.title_en)}</h3>
                {(activeScene.caption_zh || activeScene.caption_en) && (
                  <p className="mt-1 text-sm text-soft wrap-anywhere">
                    {pickText(lang, activeScene.caption_zh, activeScene.caption_en)}
                  </p>
                )}
              </div>
              {activeScene.resolution && (
                <span className="shrink-0 rounded border border-line bg-page px-2 py-0.5 font-mono text-xs text-soft tabular-nums">
                  {activeScene.resolution}
                </span>
              )}
            </div>
          </div>

          {scenePreviews.length > 1 && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {scenePreviews.map((item, idx) => {
                const selected = idx === safeSceneIdx;
                const title = pickText(lang, item.title_zh, item.title_en);
                return (
                  <button
                    key={`${item.url}-${idx}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setActiveSceneIdx(idx)}
                    className={`overflow-hidden rounded-lg border text-left transition-colors ${
                      selected ? 'border-mat ring-2 ring-mat/30' : 'border-line hover:border-mat'
                    } bg-sheet`}
                  >
                    <img src={item.url} alt={title} className="aspect-video w-full bg-page/50 object-cover" loading="lazy" />
                    <div className="p-2">
                      <p className="truncate text-xs font-medium text-ink">{title}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 2. EasyEDA Pro PCB Design & Fabrication Section */}
      {pcb && (
        <section id="pcb-design" className="scroll-mt-16" data-testid="pcb-section">
          <div className="rounded-lg border border-line bg-sheet p-4 sm:p-6">
            {/* Top Status Bar */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
              <div className="min-w-0 space-y-2">
                <h2 className="text-2xl">{t.pcbTitle}</h2>
                <div className="flex flex-wrap items-center gap-2">
                  {pcb.eda_tool && (
                    <span className="inline-flex items-center rounded-md border border-line bg-page px-2.5 py-1 text-xs font-semibold text-ink">
                      {pcb.eda_tool}
                    </span>
                  )}
                  {pcb.fab_ready !== undefined && (
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${
                        pcb.fab_ready
                          ? 'border-mat/40 bg-mat/15 text-link'
                          : 'border-signal/50 bg-signal/15 text-signal'
                      }`}
                    >
                      {pcb.fab_ready ? t.pcbFabReady : t.pcbReviewHold}
                    </span>
                  )}
                  {(pcb.erc_errors !== undefined || pcb.drc_errors !== undefined) && (
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                        (pcb.erc_errors ?? 0) === 0 && (pcb.drc_errors ?? 0) === 0
                          ? 'border-mat/40 bg-mat/15 text-link'
                          : 'border-signal/50 bg-signal/15 text-signal'
                      }`}
                    >
                      {pcb.erc_errors !== undefined ? `ERC ${pcb.erc_errors}` : ''}
                      {pcb.erc_errors !== undefined && pcb.drc_errors !== undefined ? ' / ' : ''}
                      {pcb.drc_errors !== undefined ? `DRC ${pcb.drc_errors}` : ''}
                    </span>
                  )}
                </div>
              </div>

              {pcb.lceda_url && (
                <a
                  href={pcb.lceda_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="lceda-open-link"
                  className="btn-solid shrink-0 text-sm whitespace-nowrap"
                >
                  {t.pcbOpenLceda} ↗
                </a>
              )}
            </div>

            {(pcb.summary_zh || pcb.summary_en) && (
              <p className="mt-4 max-w-prose whitespace-pre-line text-ink wrap-anywhere">
                {pickText(lang, pcb.summary_zh, pcb.summary_en)}
              </p>
            )}

            {/* Board Core Specs Strip */}
            {pcbSpecs.length > 0 && (
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {pcbSpecs.map((specItem) => (
                  <div key={specItem.label} className="rounded-md border border-line bg-page/60 p-3">
                    <dt className="text-xs text-soft">{specItem.label}</dt>
                    <dd className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums wrap-anywhere">
                      {specItem.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {/* Measured Metrics / Pre-Fab Risk Table */}
            {pcb.metrics && pcb.metrics.length > 0 && (
              <div className="mt-6">
                <h3 className="text-lg">{t.pcbMetricsTitle}</h3>
                <div className="mt-2 max-w-full overflow-x-auto rounded-lg border border-line">
                  <table className="w-full min-w-[480px] border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-line bg-page/60 text-left text-xs font-semibold text-soft">
                        <th scope="col" className="px-3 py-2">{t.pcbMetricName}</th>
                        <th scope="col" className="px-3 py-2 whitespace-nowrap">{t.pcbMetricValue}</th>
                        <th scope="col" className="px-3 py-2 whitespace-nowrap">{t.pcbMetricTarget}</th>
                        <th scope="col" className="px-3 py-2 whitespace-nowrap">{t.pcbMetricStatus}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pcb.metrics.map((m, idx) => (
                        <tr key={idx} className="border-b border-line last:border-b-0">
                          <td className="px-3 py-2 font-medium text-ink wrap-anywhere">
                            {pickText(lang, m.label_zh, m.label_en)}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs tabular-nums whitespace-nowrap">{m.value}</td>
                          <td className="px-3 py-2 font-mono text-xs text-soft tabular-nums whitespace-nowrap">
                            {m.target || '—'}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {m.status ? (
                              <span
                                className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${metricStatusClass(
                                  m.status,
                                )}`}
                              >
                                {t.pcbStatus[m.status]}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* PCB Artwork Gallery with Layer Tabs */}
            {pcbImages.length > 0 && (
              <div className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-lg">{t.pcbImagesTitle}</h3>
                  {pcbSidesPresent.length > 1 && (
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.pcbImagesTitle}>
                      <button
                        type="button"
                        aria-pressed={pcbSideFilter === 'all'}
                        onClick={() => setPcbSideFilter('all')}
                        className={`min-h-8 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                          pcbSideFilter === 'all'
                            ? 'border-mat bg-mat text-on-mat'
                            : 'border-line bg-page text-ink hover:border-mat'
                        }`}
                      >
                        {t.pcbSideAll} ({pcbImages.length})
                      </button>
                      {pcbSidesPresent.map((side) => (
                        <button
                          key={side}
                          type="button"
                          aria-pressed={pcbSideFilter === side}
                          onClick={() => setPcbSideFilter(side)}
                          className={`min-h-8 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors ${
                            pcbSideFilter === side
                              ? 'border-mat bg-mat text-on-mat'
                              : 'border-line bg-page text-ink hover:border-mat'
                          }`}
                        >
                          {t.pcbSide[side]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {pcb3dImages.length > 0 && (
                  <div className="mt-3" data-testid="pcb-3d-showcase">
                    {pcbOtherImages.length > 0 && (
                      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                        <span className="inline-flex items-center rounded border border-sky-600/35 bg-sky-500/12 px-2 py-0.5 font-mono text-xs font-semibold text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200">
                          {t.badge.pcb_3d}
                        </span>
                        <span>{t.pcb3dShowcaseTitle}</span>
                      </h4>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2" data-testid="pcb-3d-grid">
                      {pcb3dImages.map((img, idx) => {
                        const title = pickText(lang, img.title_zh, img.title_en);
                        const caption = pickText(lang, img.caption_zh, img.caption_en);
                        return (
                          <figure
                            key={`${img.url}-${idx}`}
                            className="overflow-hidden rounded-lg border border-sky-600/30 bg-sheet shadow-xs dark:border-sky-400/30"
                          >
                            <button
                              type="button"
                              data-testid="pcb-image-btn"
                              data-pcb-3d="true"
                              data-pcb-side={img.side ?? ''}
                              aria-label={`${t.openLightbox}: ${title}`}
                              onClick={(e) => openGallery(pcbLightboxList, idx, e.currentTarget)}
                              className="group relative block w-full bg-[#eef1f0] text-left dark:bg-[#162622]"
                            >
                              <img
                                src={img.url}
                                alt={title}
                                loading="lazy"
                                className="aspect-[16/10] w-full object-contain p-2 transition-transform duration-200 group-hover:scale-[1.015]"
                              />
                              <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-sky-700 px-2 py-0.5 font-mono text-xs font-semibold tracking-wide text-white shadow-xs dark:bg-sky-500 dark:text-slate-950">
                                  {t.badge.pcb_3d}
                                </span>
                                {img.side && (
                                  <span className="rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-xs">
                                    {t.pcbSide[img.side]}
                                  </span>
                                )}
                              </div>
                              <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs transition-colors group-hover:bg-black/85">
                                {t.openLightbox} ⤢
                              </span>
                            </button>
                            <figcaption className="border-t border-line/70 p-3.5">
                              <div className="text-sm font-semibold text-ink wrap-anywhere">{title}</div>
                              {caption && <p className="mt-1 text-xs text-soft wrap-anywhere">{caption}</p>}
                            </figcaption>
                          </figure>
                        );
                      })}
                    </div>
                  </div>
                )}

                {pcbOtherImages.length > 0 && (
                  <div className={pcb3dImages.length > 0 ? 'mt-5' : 'mt-3'}>
                    {pcb3dImages.length > 0 && (
                      <h4 className="mb-2 text-sm font-semibold text-soft">{t.pcb2dArtworkTitle}</h4>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="pcb-2d-grid">
                      {pcbOtherImages.map((img, idx) => {
                        const title = pickText(lang, img.title_zh, img.title_en);
                        const caption = pickText(lang, img.caption_zh, img.caption_en);
                        const lightboxIdx = pcb3dImages.length + idx;
                        return (
                          <figure key={`${img.url}-${idx}`} className="overflow-hidden rounded-lg border border-line bg-page/50">
                            <button
                              type="button"
                              data-testid="pcb-image-btn"
                              data-pcb-3d="false"
                              data-pcb-side={img.side ?? ''}
                              aria-label={`${t.openLightbox}: ${title}`}
                              onClick={(e) => openGallery(pcbLightboxList, lightboxIdx, e.currentTarget)}
                              className="group relative block w-full bg-black/5 text-left dark:bg-black/30"
                            >
                              <img
                                src={img.url}
                                alt={title}
                                loading="lazy"
                                className="aspect-video w-full object-contain"
                              />
                              {img.side && (
                                <span className="absolute top-2 left-2 rounded bg-black/70 px-2 py-0.5 text-xs font-medium text-white">
                                  {t.pcbSide[img.side]}
                                </span>
                              )}
                            </button>
                            <figcaption className="p-3">
                              <div className="text-sm font-medium text-ink wrap-anywhere">{title}</div>
                              {caption && <p className="mt-1 text-xs text-soft wrap-anywhere">{caption}</p>}
                            </figcaption>
                          </figure>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Fabrication & SMT Production Files */}
            {pcb.fab_files && pcb.fab_files.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <h3 className="text-lg">{t.pcbFabFilesTitle}</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {pcb.fab_files.map((file, idx) => (
                    <li key={`${file.url}-${idx}`}>
                      <a
                        href={file.url}
                        target="_blank"
                        rel="nofollow ugc noopener noreferrer"
                        className="inline-flex min-h-10 items-center gap-2 rounded-md border border-line bg-page px-3 text-sm font-medium text-ink transition-colors hover:border-mat hover:text-link"
                      >
                        {file.kind && (
                          <span className="rounded bg-mat/15 px-1.5 py-0.5 font-mono text-xs font-semibold text-link uppercase">
                            {file.kind}
                          </span>
                        )}
                        <span className="wrap-anywhere">{file.name}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 3. Assembly Gallery + Wiring Routes + Pin Check + QC Gates */}
      {hasAssemblyBlock && (
        <section id="assembly-gallery" className="scroll-mt-16 space-y-8" data-testid="assembly-workbench-section">
          {/* 3a. Step-by-Step Assembly Gallery */}
          {assemblyGallery.length > 0 && (
            <div>
              <h2 className="text-2xl">{t.assemblyGalleryTitle}</h2>
              <p className="mt-1 text-sm text-soft">{t.assemblyGallerySubtitle}</p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {assemblyGallery.map((item, idx) => {
                  const title = pickText(lang, item.title_zh, item.title_en);
                  const caption = pickText(lang, item.caption_zh, item.caption_en);
                  const stepLabel =
                    item.step === 0
                      ? t.assemblyExploded
                      : item.step !== undefined
                        ? t.assemblyStepLabel(item.step)
                        : `#${idx + 1}`;
                  return (
                    <figure key={`${item.url}-${idx}`} className="overflow-hidden rounded-lg border border-line bg-sheet">
                      <button
                        type="button"
                        data-testid="assembly-image-btn"
                        aria-label={`${t.openLightbox}: ${stepLabel} ${title}`}
                        onClick={(e) => openGallery(assemblyLightboxList, idx, e.currentTarget)}
                        className="group relative block w-full bg-page/60 text-left"
                      >
                        <img src={item.url} alt={title} loading="lazy" className="aspect-video w-full object-contain" />
                        <span className="absolute top-2 left-2 rounded bg-mat px-2 py-0.5 font-mono text-xs font-semibold text-on-mat">
                          {stepLabel}
                        </span>
                        {item.resolution && (
                          <span className="absolute right-2 bottom-2 rounded bg-black/70 px-2 py-0.5 font-mono text-[11px] text-white tabular-nums">
                            {item.resolution}
                          </span>
                        )}
                      </button>
                      <figcaption className="p-3">
                        <h3 className="text-base wrap-anywhere">{title}</h3>
                        {caption && <p className="mt-1 text-xs text-soft wrap-anywhere">{caption}</p>}
                      </figcaption>
                    </figure>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3b. Internal Wiring Routes Table */}
          {wiringRoutes.length > 0 && (
            <div data-testid="wiring-routes-block">
              <h3 className="text-xl">{t.wiringRoutesTitle}</h3>
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-sheet p-3">
                <input
                  type="search"
                  value={wiringQuery}
                  onChange={(e) => setWiringQuery(e.target.value)}
                  placeholder={t.wiringSearchPlaceholder}
                  aria-label={t.wiringSearchPlaceholder}
                  className="field min-h-10 min-w-0 flex-1 basis-52 text-sm"
                />
                {wiringGroups.length > 1 && (
                  <select
                    value={wiringGroup}
                    onChange={(e) => setWiringGroup(e.target.value)}
                    aria-label={t.wiringGroup}
                    className="min-h-10 min-w-0 max-w-full rounded-md border border-line bg-page px-3 text-sm text-ink"
                  >
                    <option value="">{t.allGroups}</option>
                    {wiringGroups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                )}
                {(wiringGroup || wiringQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setWiringGroup('');
                      setWiringQuery('');
                    }}
                    className="btn-line min-h-10 px-3 text-sm whitespace-nowrap"
                  >
                    {t.clearFilters}
                  </button>
                )}
                <span className="ml-auto text-xs text-soft tabular-nums">
                  {t.matchedRows(filteredWiring.length, wiringRoutes.length)}
                </span>
              </div>

              <div className="mt-2 max-w-full overflow-x-auto rounded-lg border border-line bg-sheet">
                <table className="w-full min-w-[600px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line bg-page/60 text-left text-xs font-semibold text-soft">
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.wiringGroup}</th>
                      <th scope="col" className="px-3 py-2.5">{t.wiringFrom}</th>
                      <th scope="col" className="px-3 py-2.5">{t.wiringTo}</th>
                      <th scope="col" className="px-3 py-2.5 text-right whitespace-nowrap">{t.wiringLength}</th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.wiringConnector}</th>
                      <th scope="col" className="px-3 py-2.5">{t.wiringNote}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWiring.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-6 text-center text-soft">
                          {t.noMatchingRows}
                        </td>
                      </tr>
                    ) : (
                      filteredWiring.map((r, idx) => (
                        <tr key={idx} className="border-b border-line last:border-b-0 hover:bg-page/40">
                          <td className="px-3 py-2.5 font-mono text-xs font-semibold text-ink whitespace-nowrap">
                            {r.group}
                          </td>
                          <td className="px-3 py-2.5 wrap-anywhere">{r.from}</td>
                          <td className="px-3 py-2.5 wrap-anywhere">{r.to}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                            {r.length_mm !== undefined && r.length_mm !== '' ? String(r.length_mm) : '—'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-xs text-soft whitespace-nowrap">
                            {r.connector || '—'}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-soft wrap-anywhere">
                            {pickText(lang, r.note_zh, r.note_en) || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3c. Pin-by-Pin Verification Table */}
          {pinCheck.length > 0 && (
            <div data-testid="pin-check-block">
              <h3 className="text-xl">{t.pinCheckTitle}</h3>
              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-sheet p-3">
                <input
                  type="search"
                  data-testid="pin-check-search"
                  value={pinQuery}
                  onChange={(e) => setPinQuery(e.target.value)}
                  placeholder={t.pinSearchPlaceholder}
                  aria-label={t.pinSearchPlaceholder}
                  className="field min-h-10 min-w-0 flex-1 basis-52 text-sm"
                />
                {pinGroups.length > 1 && (
                  <select
                    data-testid="pin-check-group"
                    value={pinGroup}
                    onChange={(e) => setPinGroup(e.target.value)}
                    aria-label={t.pinGroup}
                    className="min-h-10 min-w-0 max-w-full rounded-md border border-line bg-page px-3 text-sm text-ink"
                  >
                    <option value="">{t.allGroups}</option>
                    {pinGroups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                )}
                {(pinGroup || pinQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setPinGroup('');
                      setPinQuery('');
                    }}
                    className="btn-line min-h-10 px-3 text-sm whitespace-nowrap"
                  >
                    {t.clearFilters}
                  </button>
                )}
                <span className="ml-auto text-xs text-soft tabular-nums" role="status" aria-live="polite">
                  {t.matchedRows(filteredPins.length, pinCheck.length)}
                </span>
              </div>

              <div className="mt-2 max-h-[520px] max-w-full overflow-auto rounded-lg border border-line bg-sheet">
                <table className="w-full min-w-[560px] border-collapse text-sm">
                  <thead className="sticky top-0 z-10 bg-sheet">
                    <tr className="border-b border-line bg-page/90 text-left text-xs font-semibold text-soft">
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.pinGroup}</th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.pinEndpoint}</th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.pinNumber}</th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.pinSignal}</th>
                      <th scope="col" className="px-3 py-2.5">{t.pinNote}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPins.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-soft">
                          {t.noMatchingRows}
                        </td>
                      </tr>
                    ) : (
                      filteredPins.map((row, idx) => (
                        <tr key={idx} className="border-b border-line last:border-b-0 hover:bg-page/40">
                          <td className="px-3 py-2 font-mono text-xs font-semibold text-ink whitespace-nowrap">
                            {row.group}
                          </td>
                          <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{row.endpoint}</td>
                          <td className="px-3 py-2 font-mono text-xs tabular-nums whitespace-nowrap">{row.pin}</td>
                          <td className="px-3 py-2 font-mono text-xs font-semibold text-link whitespace-nowrap">
                            {row.signal}
                          </td>
                          <td className="px-3 py-2 text-xs text-soft wrap-anywhere">
                            {pickText(lang, row.note_zh, row.note_en) || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3d. H0-H6 Hold Points & QC Gates */}
          {qcGates.length > 0 && (
            <div data-testid="qc-gates-block">
              <h3 className="text-xl">{t.qcGatesTitle}</h3>
              <div className="mt-3 max-w-full overflow-x-auto rounded-lg border border-line bg-sheet">
                <table className="w-full min-w-[540px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line bg-page/60 text-left text-xs font-semibold text-soft">
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.qcGateCol}</th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.qcStageCol}</th>
                      <th scope="col" className="px-3 py-2.5">{t.qcCriteriaCol}</th>
                      <th scope="col" className="px-3 py-2.5 whitespace-nowrap">{t.qcStatusCol}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {qcGates.map((gate, idx) => (
                      <tr key={`${gate.gate}-${idx}`} className="border-b border-line align-top last:border-b-0">
                        <td className="px-3 py-2.5 font-mono text-xs font-bold text-ink whitespace-nowrap">
                          {gate.gate}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-ink whitespace-nowrap">
                          {pickText(lang, gate.title_zh, gate.title_en)}
                        </td>
                        <td className="px-3 py-2.5 text-soft wrap-anywhere">
                          {pickText(lang, gate.criteria_zh, gate.criteria_en)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {gate.status ? (
                            <span
                              className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${qcStatusClass(
                                gate.status,
                              )}`}
                            >
                              {t.qcStatus[gate.status]}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. Software UI / Console / OLED Gallery */}
      {softwareUi.length > 0 && (
        <section id="software-ui" className="scroll-mt-16" data-testid="software-ui-section">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-2xl">{t.softwareUiTitle}</h2>
              <p className="mt-1 text-sm text-soft">{t.softwareUiSubtitle}</p>
            </div>
            <span className="text-xs font-medium text-soft tabular-nums">{softwareUi.length}</span>
          </div>
          <div
            className={`mt-4 grid gap-4 ${
              softwareUi.length === 1 ? 'sm:grid-cols-2' : softwareUi.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {softwareUi.map((item, idx) => {
              const title = pickText(lang, item.title_zh, item.title_en);
              const caption = pickText(lang, item.caption_zh, item.caption_en);
              const viewportLabel = item.viewport ? t.uiViewport[item.viewport] : t.badge.software_ui;
              return (
                <figure
                  key={`${item.url}-${idx}`}
                  className="overflow-hidden rounded-lg border border-violet-600/25 bg-sheet shadow-xs dark:border-violet-400/30"
                >
                  <button
                    type="button"
                    data-testid="software-ui-btn"
                    data-viewport={item.viewport ?? ''}
                    aria-label={`${t.openLightbox}: ${title}`}
                    onClick={(e) => openGallery(softwareUiLightboxList, idx, e.currentTarget)}
                    className="group relative block w-full bg-[#eef0f5] text-left dark:bg-[#141724]"
                  >
                    <img
                      src={item.url}
                      alt={title}
                      loading="lazy"
                      className="aspect-[16/10] w-full object-contain p-2 transition-transform duration-200 group-hover:scale-[1.015]"
                    />
                    <span
                      className={`absolute top-2.5 left-2.5 rounded px-2 py-0.5 font-mono text-xs font-semibold shadow-xs ${uiViewportClass(
                        item.viewport,
                      )}`}
                    >
                      {viewportLabel}
                    </span>
                    <span className="absolute right-2.5 bottom-2.5 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs transition-colors group-hover:bg-black/85">
                      {t.openLightbox} ⤢
                    </span>
                  </button>
                  <figcaption className="border-t border-line/70 p-3.5">
                    <h3 className="text-sm font-semibold text-ink wrap-anywhere">{title}</h3>
                    {caption && <p className="mt-1 text-xs text-soft wrap-anywhere">{caption}</p>}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      <ImageLightbox
        images={lightboxItems}
        index={lightboxIndex}
        lang={lang}
        onClose={() => setLightboxIndex(null)}
        onSelect={setLightboxIndex}
        returnFocusTo={returnFocusRef.current}
      />
    </div>
  );
}
