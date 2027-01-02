'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { Lang } from '@/lib/i18n.ts';
import {
  LEAD_TIME_OPTIONS,
  PLATFORMS,
  PROCESS_PRESETS,
  STORE_EVENT,
  analyzeProjectManufacturing,
  broadcastExtensionHandoff,
  countCompletedSteps,
  isManufacturePlatform,
  loadAccountPreferences,
  loadTrackedOrders,
  sanitizeExternalHttpsUrl,
  updateTrackedOrder,
  upsertTrackedOrder,
  type AccountPreferences,
  type AccountReadyState,
  type TrackedOrder,
  type TrackedOrderConfig,
} from '@/lib/manufacture.ts';
import {
  OUTLETS,
  OUTLET_STAGES,
  STAGE_META,
  analyzeProjectOutlets,
  buildOutletBrief,
  buildOutletPackDownloadUrl,
  buildOutletTargetUrl,
  getDefaultPcbFinish,
  resolveStageFinishValue,
  type OutletId,
  type OutletPackConfig,
  type OutletProjectInput,
  type OutletRegion,
  type OutletStage,
} from '@/lib/outlets.ts';

type Props = {
  project: OutletProjectInput;
  lang: Lang;
};

type RegionFilter = 'all' | 'cn' | 'overseas';

const ACCOUNT_STATE_LABEL: Record<Lang, Record<AccountReadyState, string>> = {
  zh: {
    not_registered: '未标记',
    registered: '已注册',
    logged_in: '已登录',
  },
  en: {
    not_registered: 'Unset',
    registered: 'Registered',
    logged_in: 'Signed in',
  },
};

const ACCOUNT_STATE_STYLE: Record<AccountReadyState, string> = {
  not_registered: 'border-line bg-page text-soft',
  registered: 'border-amber-600/35 bg-amber-500/12 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-200',
  logged_in: 'border-mat/40 bg-mat/15 text-link',
};

const REGION_BADGE: Record<OutletRegion, { zh: string; en: string }> = {
  cn: { zh: '国内', en: 'CN' },
  us: { zh: '美国', en: 'US' },
  eu: { zh: '欧洲', en: 'EU' },
  jp: { zh: '日本', en: 'JP' },
  global: { zh: '全球', en: 'Global' },
};

function makeOrderId(slug: string, platform: OutletId): string {
  const short = slug.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'proj';
  const rand = Math.random().toString(36).slice(2, 7);
  return `ord-${platform}-${short}-${Date.now().toString(36)}-${rand}`;
}

export function ManufacturingWorkbench({ project, lang }: Props) {
  const outletAnalysis = useMemo(() => analyzeProjectOutlets(project), [project]);
  const mfgAnalysis = useMemo(() => analyzeProjectManufacturing(project), [project]);
  const defaultPcbFinish = useMemo(() => getDefaultPcbFinish(project), [project]);
  const knownCncFinishes = useMemo(
    () => Array.from(new Set([mfgAnalysis.defaultConfig.finish, ...PROCESS_PRESETS.flatMap((p) => p.finishes)])),
    [mfgAnalysis.defaultConfig.finish],
  );

  const [activeStage, setActiveStage] = useState<OutletStage>(() => outletAnalysis.defaultStage);
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('all');
  const [selectedOutlet, setSelectedOutlet] = useState<OutletId>(() => {
    const stageInfo = outletAnalysis.stages[outletAnalysis.defaultStage];
    return stageInfo.topOutletIds[0] ?? stageInfo.outlets[0].id;
  });

  const [prefs, setPrefs] = useState<AccountPreferences | null>(null);
  const [config, setConfig] = useState<OutletPackConfig>(() => ({
    outlet: outletAnalysis.stages[outletAnalysis.defaultStage].topOutletIds[0] ?? outletAnalysis.stages[outletAnalysis.defaultStage].outlets[0].id,
    process: mfgAnalysis.defaultConfig.process,
    material: mfgAnalysis.defaultConfig.material,
    finish: outletAnalysis.defaultStage === 'pcb' ? defaultPcbFinish : mfgAnalysis.defaultConfig.finish,
    tolerance: mfgAnalysis.defaultConfig.tolerance,
    qty: 5,
    leadTime: LEAD_TIME_OPTIONS[0],
    notes: '',
    thomasMode: 'search',
    pcbAssembly: 'bare',
    printTech: outletAnalysis.print3dAssets.has3mf ? 'Bambu Studio FDM (.3mf)' : 'SLA / SLS / FDM',
    channelMode: 'finished',
    targetPrice: '',
  }));

  const [showBriefPreview, setShowBriefPreview] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [activeOrder, setActiveOrder] = useState<TrackedOrder | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [companionReady, setCompanionReady] = useState(false);
  const [quoteUrlInput, setQuoteUrlInput] = useState('');
  const [quoteAmountInput, setQuoteAmountInput] = useState('');

  useEffect(() => {
    const sync = () => {
      const loadedPrefs = loadAccountPreferences();
      setPrefs(loadedPrefs);
      const orders = loadTrackedOrders();
      const latestForProject = orders.find((o) => o.projectSlug === project.slug && o.status !== 'delivered') ?? null;
      if (latestForProject) {
        setActiveOrder(latestForProject);
        setQuoteUrlInput(latestForProject.quoteUrl || '');
        setQuoteAmountInput(latestForProject.quoteAmount || '');
      }
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener('storage', sync);

    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== window.location.origin) return;
      if (ev.data?.type === 'CREATIVE_GUILD_COMPANION_READY') {
        setCompanionReady(true);
      }
    };
    window.addEventListener('message', onMsg);
    window.postMessage({ type: 'CREATIVE_GUILD_COMPANION_PING' }, window.location.origin);

    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('message', onMsg);
    };
  }, [project.slug]);

  const stageAnalysis = outletAnalysis.stages[activeStage];
  const visibleOutlets = useMemo(() => {
    return stageAnalysis.outlets.filter((item) => {
      if (regionFilter === 'cn') return item.region === 'cn';
      if (regionFilter === 'overseas') return item.region !== 'cn';
      return true;
    });
  }, [stageAnalysis.outlets, regionFilter]);

  const currentSpec = OUTLETS[selectedOutlet];
  const matchedPreset = PROCESS_PRESETS.find((p) => p.label_en === config.process) ?? PROCESS_PRESETS[0];

  const liveBrief = useMemo(
    () =>
      buildOutletBrief(selectedOutlet, project, { ...config, outlet: selectedOutlet }, {
        siteOrigin: typeof window !== 'undefined' ? window.location.origin : 'https://guild.vcorp.ai',
        accountPrefs: prefs ?? undefined,
      }),
    [selectedOutlet, project, config, prefs],
  );

  const targetUrl = useMemo(
    () => buildOutletTargetUrl(selectedOutlet, project, config, prefs ?? undefined),
    [selectedOutlet, project, config, prefs],
  );

  const packUrl = useMemo(
    () => buildOutletPackDownloadUrl(project.slug, selectedOutlet, config),
    [project.slug, selectedOutlet, config],
  );

  function handleSelectStage(stage: OutletStage, preferredOutlet?: OutletId | null) {
    setActiveStage(stage);
    const info = outletAnalysis.stages[stage];
    const nextOutlet =
      preferredOutlet && OUTLETS[preferredOutlet]?.stage === stage
        ? preferredOutlet
        : info.topOutletIds[0] ?? info.outlets[0].id;
    setSelectedOutlet(nextOutlet);
    setConfig((prev) => ({
      ...prev,
      outlet: nextOutlet,
      finish: resolveStageFinishValue({
        nextStage: stage,
        currentFinish: prev.finish,
        cncDefaultFinish: mfgAnalysis.defaultConfig.finish,
        pcbDefaultFinish: defaultPcbFinish,
        knownCncFinishes,
      }),
      channelMode:
        nextOutlet === 'cults3d' || nextOutlet === 'creem'
          ? 'digital'
          : prev.channelMode === 'digital'
            ? 'finished'
            : prev.channelMode,
    }));
    setFeedback(null);
  }

  function handleSelectOutlet(id: OutletId) {
    setSelectedOutlet(id);
    setConfig((prev) => ({
      ...prev,
      outlet: id,
      channelMode:
        id === 'cults3d' || id === 'creem'
          ? 'digital'
          : prev.channelMode === 'digital'
            ? 'finished'
            : prev.channelMode,
    }));
    setFeedback(null);
  }

  function handlePresetChange(processLabelEn: string) {
    const preset = PROCESS_PRESETS.find((p) => p.label_en === processLabelEn);
    setConfig((prev) => ({
      ...prev,
      process: processLabelEn,
      material: preset ? preset.materials[0] : prev.material,
      finish: preset ? preset.finishes[0] : prev.finish,
      tolerance: preset ? preset.tolerances[0] : prev.tolerance,
    }));
  }

  function getAccountState(id: OutletId): AccountReadyState {
    if (!prefs) return 'not_registered';
    if (isManufacturePlatform(id)) return prefs.accounts[id] ?? 'not_registered';
    return prefs.outletAccounts?.[id] ?? 'not_registered';
  }

  async function copyLiveBrief() {
    try {
      await navigator.clipboard.writeText(liveBrief);
      setFeedback(
        lang === 'zh'
          ? currentSpec.briefLang === 'en'
            ? '已复制 100% 纯英文出口规格/文案到剪贴板。'
            : '已复制 100% 纯中文出口规格/文案到剪贴板。'
          : currentSpec.briefLang === 'en'
            ? 'Copied 100% pure English brief to clipboard.'
            : 'Copied 100% pure Chinese brief to clipboard.',
      );
    } catch {
      setFeedback(
        lang === 'zh'
          ? '浏览器未授予剪贴板权限，请展开下方文案预览手动复制。'
          : 'Clipboard unavailable; expand the brief preview below to copy manually.',
      );
      setShowBriefPreview(true);
    }
  }

  function triggerZipDownload(url: string) {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${project.slug}-${selectedOutlet}-outlet-pack.zip`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function handleLaunchOutlet() {
    const now = new Date().toISOString();
    const reusable =
      activeOrder &&
      activeOrder.projectSlug === project.slug &&
      activeOrder.platform === selectedOutlet &&
      activeOrder.status !== 'delivered'
        ? activeOrder
        : null;

    const trackedCfg: TrackedOrderConfig = {
      platform: selectedOutlet,
      process: config.process || STAGE_META[currentSpec.stage].label_en,
      material: config.material || '',
      finish: config.finish || '',
      tolerance: config.tolerance || '',
      qty: config.qty || 1,
      leadTime: config.leadTime || LEAD_TIME_OPTIONS[0],
      notes: config.notes || '',
      thomasMode: config.thomasMode,
      pcbAssembly: config.pcbAssembly,
      printTech: config.printTech,
      channelMode: config.channelMode,
      targetPrice: config.targetPrice,
    };

    const order: TrackedOrder = reusable
      ? {
          ...reusable,
          stage: currentSpec.stage,
          config: trackedCfg,
          targetUrl,
          updatedAt: now,
        }
      : {
          id: makeOrderId(project.slug, selectedOutlet),
          projectSlug: project.slug,
          projectTitleZh: project.title_zh,
          projectTitleEn: project.title_en,
          platform: selectedOutlet,
          stage: currentSpec.stage,
          status: 'preparing',
          config: trackedCfg,
          targetUrl,
          quoteUrl: '',
          quoteAmount: '',
          quoteLeadTime: config.leadTime || LEAD_TIME_OPTIONS[0],
          orderNotes: '',
          stepsDone: [getAccountState(selectedOutlet) === 'logged_in', false, false, false, false],
          createdAt: now,
          updatedAt: now,
        };

    // 1. Persist tracked record & activate floating guide bar
    upsertTrackedOrder(order);
    setActiveOrder(order);
    setQuoteUrlInput(order.quoteUrl);
    setQuoteAmountInput(order.quoteAmount);
    setShowGuide(true);

    // 2. Broadcast handoff to Chrome Companion v2.0 (if installed)
    broadcastExtensionHandoff({
      orderId: order.id,
      projectSlug: project.slug,
      projectTitle: currentSpec.briefLang === 'zh' ? project.title_zh : project.title_en || project.title_zh,
      platform: selectedOutlet,
      stage: currentSpec.stage,
      displayName: lang === 'zh' ? currentSpec.displayName_zh : currentSpec.displayName_en,
      briefLang: currentSpec.briefLang,
      process: trackedCfg.process,
      material: trackedCfg.material,
      finish: trackedCfg.finish,
      tolerance: trackedCfg.tolerance,
      qty: trackedCfg.qty,
      leadTime: trackedCfg.leadTime,
      englishRfqBrief: currentSpec.briefLang === 'en' ? liveBrief : '',
      outletBrief: liveBrief,
      steps: lang === 'zh' ? currentSpec.steps_zh : currentSpec.steps_en,
      lang,
    });

    // 3. Copy single-language brief
    let copied = false;
    try {
      await navigator.clipboard.writeText(liveBrief);
      copied = true;
    } catch {
      copied = false;
    }

    // 4. Download pack .zip
    triggerZipDownload(packUrl);

    // 5. Open verified outlet URL in new tab
    window.open(targetUrl, '_blank', 'noopener,noreferrer');

    const dispName = lang === 'zh' ? currentSpec.displayName_zh : currentSpec.displayName_en;
    setFeedback(
      lang === 'zh'
        ? `已启动「${dispName}」出口流程：打包文件开始下载${copied ? '、单语规格/文案已复制' : ''}、5 步持续指引已激活。请在新标签页用您本人账号核对并手动确认提交或发布。`
        : `Launched ${dispName}: pack downloading${copied ? ', single-language brief copied' : ''}, and 5-step guide active. Review and confirm manually in your own account tab.`,
    );
  }

  function toggleStep(stepIndex: number) {
    if (!activeOrder) return;
    const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...activeOrder.stepsDone] as [
      boolean,
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    nextSteps[stepIndex] = !nextSteps[stepIndex];
    const doneCount = countCompletedSteps(nextSteps);
    const nextStatus =
      doneCount >= 5
        ? 'ordered'
        : doneCount >= 3
          ? 'rfq_sent'
          : doneCount >= 2
            ? 'uploaded'
            : 'preparing';
    updateTrackedOrder(activeOrder.id, { stepsDone: nextSteps, status: nextStatus });
    setActiveOrder({ ...activeOrder, stepsDone: nextSteps, status: nextStatus });
  }

  function saveInlineQuoteBack() {
    if (!activeOrder) return;
    const cleanUrl = quoteUrlInput.trim() ? sanitizeExternalHttpsUrl(quoteUrlInput) : '';
    if (quoteUrlInput.trim() && !cleanUrl) {
      setFeedback(
        lang === 'zh'
          ? '链接必须是合法的 https:// 地址。'
          : 'URL must be a valid https:// address.',
      );
      return;
    }
    const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...activeOrder.stepsDone] as [
      boolean,
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    if (cleanUrl || quoteAmountInput.trim()) nextSteps[4] = true;
    const nextStatus = activeOrder.status === 'delivered' ? 'delivered' : 'quoted';
    updateTrackedOrder(activeOrder.id, {
      quoteUrl: cleanUrl || '',
      quoteAmount: quoteAmountInput.trim().slice(0, 80),
      stepsDone: nextSteps,
      status: nextStatus,
    });
    setActiveOrder({
      ...activeOrder,
      quoteUrl: cleanUrl || '',
      quoteAmount: quoteAmountInput.trim().slice(0, 80),
      stepsDone: nextSteps,
      status: nextStatus,
    });
    setFeedback(
      lang === 'zh'
        ? '已将进度与链接保存到本地追踪台，可在「制造与上架出口中心」随时查看或导出。'
        : 'Saved progress to your local tracker. View or export anytime in the Outlets Hub.',
    );
  }

  const usingCustomMfgPrivate = selectedOutlet === 'mfg' && Boolean(prefs?.mfgPrivateRfqUrl);
  const currentSteps = lang === 'zh' ? currentSpec.steps_zh : currentSpec.steps_en;
  const legacyUsSpec = isManufacturePlatform(selectedOutlet) ? PLATFORMS[selectedOutlet] : null;

  return (
    <section
      id="order-manufacture"
      data-testid="manufacturing-workbench"
      className="mt-12 scroll-mt-16 rounded-xl border border-line bg-sheet p-4 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl">
              {lang === 'zh' ? '创客全链路多出口工作台' : 'Full-Lifecycle Multi-Outlet Workbench'}
            </h2>
            <span className="inline-flex items-center rounded-full border border-mat/40 bg-mat/12 px-2.5 py-0.5 text-xs font-semibold text-link">
              {lang === 'zh' ? '5 大阶段 · 41 个核验出口' : '5 Stages · 41 Verified Outlets'}
            </span>
            <span className="inline-flex items-center rounded-full border border-line bg-page px-2.5 py-0.5 text-xs font-medium text-soft">
              {lang === 'zh' ? '零信任 · 复用本人账号' : 'Zero-Trust · Your Account'}
            </span>
            {companionReady && (
              <span className="inline-flex items-center rounded-full border border-sky-600/35 bg-sky-500/12 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200">
                {lang === 'zh' ? 'Chrome 伴侣插件 v2 已连接' : 'Chrome Companion v2 Ready'}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-soft">
            {lang === 'zh'
              ? '打通 PCB 打板、拓竹/云端 3D 打印、CNC/1688 柔性打样、国内外众筹与全渠道电商/数字上架；一键按平台纯净语言生成规格/上架包，全程不存密码与 Cookie。'
              : 'Go from design files to PCB fab, Bambu/cloud 3D printing, CNC/OEM sampling, crowdfunding, and retail/digital launch with strict single-language kits and zero credential storage.'}
          </p>
        </div>
        <Link href={`/${lang}/manufacture`} className="btn-line shrink-0 text-sm">
          {lang === 'zh' ? '全站出口中心与插件 ↗' : 'Outlets Hub & Companion ↗'}
        </Link>
      </div>

      {/* Top 4-Step Full-Lifecycle Recommended Relay Map */}
      <div
        data-testid="outlet-relay-map"
        className="mt-4 rounded-lg border border-mat/30 bg-page/60 p-3.5 sm:p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-link">
              {lang === 'zh' ? '本项目全链路推荐出口地图（点击任意环节直达）' : 'Recommended 4-Step Lifecycle Relay (Click Any Step)'}
            </p>
            <p className="mt-0.5 text-xs text-soft break-words">
              {lang === 'zh' ? outletAnalysis.recommendedPath.summary_zh : outletAnalysis.recommendedPath.summary_en}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded-full border border-line bg-sheet px-2.5 py-0.5 text-ink tabular-nums">
              {lang === 'zh'
                ? `BOM 参考 ~¥${outletAnalysis.pricing.bomCostCny}`
                : `Est. BOM ~$${outletAnalysis.pricing.bomCostUsd}`}
            </span>
            <span className="rounded-full border border-line bg-sheet px-2.5 py-0.5 text-soft tabular-nums">
              {lang === 'zh'
                ? `早鸟参考 ¥${outletAnalysis.pricing.crowdfundingEarlyBirdCny[0]}–¥${outletAnalysis.pricing.crowdfundingEarlyBirdCny[1]}`
                : `Early Bird $${outletAnalysis.pricing.crowdfundingEarlyBirdUsd[0]}-$${outletAnalysis.pricing.crowdfundingEarlyBirdUsd[1]}`}
            </span>
            <span className="rounded-full border border-line bg-sheet px-2.5 py-0.5 text-soft tabular-nums">
              {lang === 'zh'
                ? `零售参考 ¥${outletAnalysis.pricing.retailSuggestedCny[0]}–¥${outletAnalysis.pricing.retailSuggestedCny[1]}`
                : `Retail $${outletAnalysis.pricing.retailSuggestedUsd[0]}-$${outletAnalysis.pricing.retailSuggestedUsd[1]}`}
            </span>
          </div>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {outletAnalysis.recommendedPath.relay.map((step, idx) => {
            const isCurrent = activeStage === step.stage;
            const statusStyle =
              step.status === 'ready'
                ? 'border-mat/45 bg-mat/10 text-link'
                : step.status === 'warning'
                  ? 'border-amber-600/40 bg-amber-500/12 text-amber-800 dark:border-amber-400/40 dark:text-amber-200'
                  : 'border-line bg-sheet text-soft';
            return (
              <button
                key={`${step.stage}-${idx}`}
                type="button"
                onClick={() => handleSelectStage(step.stage, step.outletId)}
                className={`flex flex-col rounded-lg border p-2.5 text-left transition-colors ${
                  isCurrent
                    ? 'border-mat bg-sheet ring-1 ring-mat'
                    : 'border-line bg-sheet/80 hover:border-mat/60'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-semibold text-soft">
                    {idx + 1}. {lang === 'zh' ? STAGE_META[step.stage].short_zh : STAGE_META[step.stage].short_en}
                  </span>
                  <span className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${statusStyle}`}>
                    {step.status === 'ready'
                      ? lang === 'zh'
                        ? '就绪'
                        : 'Ready'
                      : step.status === 'warning'
                        ? lang === 'zh'
                          ? '待核DRC'
                          : 'Check DRC'
                        : step.status === 'skip'
                          ? lang === 'zh'
                            ? '可跳过'
                            : 'Skip'
                          : lang === 'zh'
                            ? '可用'
                            : 'Open'}
                  </span>
                </div>
                <span className="mt-1 truncate text-xs font-semibold text-ink">
                  {lang === 'zh' ? step.label_zh : step.label_en}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5-Stage Tab Bar + Region Filter */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div
          role="tablist"
          aria-label={lang === 'zh' ? '选择出口阶段' : 'Choose lifecycle stage'}
          className="flex flex-wrap gap-1.5"
        >
          {OUTLET_STAGES.map((stage) => {
            const meta = STAGE_META[stage];
            const selected = activeStage === stage;
            const count = outletAnalysis.stages[stage].outlets.length;
            return (
              <button
                key={stage}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={`stage-tab-${stage}`}
                onClick={() => handleSelectStage(stage)}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  selected
                    ? 'border-mat bg-mat text-on-mat'
                    : 'border-line bg-page/70 text-ink hover:border-mat/60'
                }`}
              >
                <span>{lang === 'zh' ? meta.label_zh : meta.label_en}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${selected ? 'bg-black/20 text-on-mat' : 'bg-sheet text-soft'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-line bg-page p-1 text-xs">
          {(
            [
              ['all', lang === 'zh' ? '全部地区' : 'All'],
              ['cn', lang === 'zh' ? '国内' : 'China'],
              ['overseas', lang === 'zh' ? '海外' : 'Global'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              data-testid={`region-filter-${val}`}
              onClick={() => setRegionFilter(val)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                regionFilter === val ? 'bg-mat text-on-mat' : 'text-soft hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* PCB Engineering Honesty Gate ([P27]) OR Stage Readiness Banner */}
      {activeStage === 'pcb' ? (
        <div
          data-testid="pcb-honest-gate"
          data-pcb-status={outletAnalysis.pcbGate.status}
          className={`mt-4 rounded-lg border p-3.5 text-sm ${
            outletAnalysis.pcbGate.status === 'fab_ready'
              ? 'border-emerald-600/40 bg-emerald-500/12 text-emerald-950 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-100'
              : outletAnalysis.pcbGate.status === 'prototype_warning'
                ? 'border-amber-600/50 bg-amber-500/15 text-amber-950 dark:border-amber-400/50 dark:bg-amber-400/15 dark:text-amber-100'
                : 'border-line bg-page/60 text-soft'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-current/30 bg-sheet/70 px-2.5 py-0.5 text-xs font-bold">
                {lang === 'zh' ? outletAnalysis.pcbGate.badge_zh : outletAnalysis.pcbGate.badge_en}
              </span>
              {outletAnalysis.pcbGate.layers && (
                <span className="text-xs font-medium">
                  {outletAnalysis.pcbGate.layers}L · {outletAnalysis.pcbGate.boardSize || 'FR-4'}
                </span>
              )}
            </div>
            {outletAnalysis.pcbGate.lcedaUrl && (
              <a
                href={outletAnalysis.pcbGate.lcedaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold underline"
              >
                {lang === 'zh' ? '在嘉立创 EDA Pro 核对 DRC ↗' : 'Verify DRC in EasyEDA Pro ↗'}
              </a>
            )}
          </div>
          <p className="mt-1.5 text-xs leading-relaxed">
            {lang === 'zh' ? outletAnalysis.pcbGate.message_zh : outletAnalysis.pcbGate.message_en}
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-page/60 px-3.5 py-2.5 text-xs text-ink">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {activeStage === 'print3d' && outletAnalysis.print3dAssets.has3mf && (
              <span className="rounded-full border border-mat/45 bg-mat/15 px-2.5 py-0.5 font-semibold text-link">
                {lang === 'zh' ? '含 .3MF · 拓竹直打就绪' : '.3MF · Bambu Studio Ready'}
              </span>
            )}
            <span className="text-soft">
              {lang === 'zh' ? stageAnalysis.summary_zh : stageAnalysis.summary_en}
            </span>
          </div>
          {project.github_url && (
            <a
              href={project.github_url}
              target="_blank"
              rel="nofollow ugc noopener noreferrer"
              className="shrink-0 font-medium text-link hover:underline"
            >
              {lang === 'zh' ? 'GitHub 源文件 ↗' : 'GitHub Source ↗'}
            </a>
          )}
        </div>
      )}

      {/* Outlet Cards Grid */}
      <div
        className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        role="radiogroup"
        aria-label={lang === 'zh' ? '选择目标出口平台' : 'Select target outlet platform'}
      >
        {visibleOutlets.map((rec) => {
          const spec = OUTLETS[rec.id];
          const selected = selectedOutlet === rec.id;
          const acctState = getAccountState(rec.id);
          const reg = REGION_BADGE[spec.region];
          return (
            <button
              key={rec.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`platform-card-${rec.id}`}
              onClick={() => handleSelectOutlet(rec.id)}
              className={`flex flex-col rounded-lg border p-3.5 text-left transition-colors ${
                selected
                  ? 'border-mat bg-mat/10 ring-1 ring-mat'
                  : 'border-line bg-page/50 hover:border-mat/60'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-1.5">
                <span className="font-display text-base font-semibold leading-snug text-ink">
                  {lang === 'zh' ? spec.displayName_zh : spec.displayName_en}
                </span>
                <span className="shrink-0 rounded border border-line bg-sheet px-1.5 py-0.5 text-[10px] font-medium text-soft">
                  {lang === 'zh' ? reg.zh : reg.en}
                </span>
              </div>

              <div className="mt-1.5 flex flex-wrap gap-1">
                {rec.recommended && (
                  <span className="rounded-full bg-mat px-2 py-0.5 text-[10px] font-semibold text-on-mat">
                    {lang === 'zh' ? '推荐首选' : 'Top Pick'}
                  </span>
                )}
                {(lang === 'zh' ? rec.badges_zh : rec.badges_en).slice(0, 2).map((b, i) => (
                  <span
                    key={i}
                    className="rounded-full border border-mat/35 bg-sheet px-2 py-0.5 text-[10px] font-medium text-link"
                  >
                    {b}
                  </span>
                ))}
              </div>

              <p className="mt-2 line-clamp-2 text-xs text-soft">
                {lang === 'zh' ? rec.reason_zh : rec.reason_en}
              </p>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-2.5 mt-2.5 border-t border-line/70 text-[10px]">
                <span className={`inline-flex rounded-full border px-2 py-0.5 font-medium ${ACCOUNT_STATE_STYLE[acctState]}`}>
                  {ACCOUNT_STATE_LABEL[lang][acctState]}
                </span>
                <span className="text-soft font-mono">
                  {spec.briefLang === 'en' ? 'EN Brief' : '纯中文'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Stage-Adaptive Parameter Panel */}
      <div className="mt-5 rounded-lg border border-line bg-page/45 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line/70">
          <div>
            <h3 className="text-base font-semibold text-ink">
              {lang === 'zh'
                ? `当前已选：${currentSpec.displayName_zh}`
                : `Selected Outlet: ${currentSpec.displayName_en}`}
            </h3>
            <p className="text-xs text-soft">
              {lang === 'zh' ? currentSpec.notes_zh : currentSpec.notes_en}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {currentSpec.verifiedUrls.secondary && (
              <a
                href={currentSpec.verifiedUrls.secondary}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-link hover:underline"
              >
                {lang === 'zh' ? currentSpec.verifiedUrls.secondaryLabel_zh : currentSpec.verifiedUrls.secondaryLabel_en} ↗
              </a>
            )}
            {currentSpec.verifiedUrls.tertiary && (
              <a
                href={currentSpec.verifiedUrls.tertiary}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-link hover:underline"
              >
                {lang === 'zh' ? currentSpec.verifiedUrls.tertiaryLabel_zh : currentSpec.verifiedUrls.tertiaryLabel_en} ↗
              </a>
            )}
          </div>
        </div>

        {/* Adaptive Fields per Stage */}
        {activeStage === 'pcb' && (
          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '下单模式' : 'Order Mode'}</span>
              <select
                value={config.pcbAssembly || 'bare'}
                onChange={(e) => setConfig((prev) => ({ ...prev, pcbAssembly: e.target.value as 'bare' | 'pcba' }))}
                className="field mt-1 py-2 text-sm max-w-full"
              >
                <option value="bare">{lang === 'zh' ? '仅 PCB 裸板打样' : 'Bare PCB Fabrication'}</option>
                <option value="pcba">{lang === 'zh' ? 'PCB + SMT 贴片组装 (PCBA)' : 'PCB + Turnkey SMT (PCBA)'}</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '打板数量 (片)' : 'Board Quantity'}</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={config.qty ?? 5}
                onChange={(e) => setConfig((prev) => ({ ...prev, qty: Math.max(1, Math.min(100000, Number(e.target.value) || 5)) }))}
                className="field mt-1 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '表面工艺' : 'Surface Finish'}</span>
              <input
                type="text"
                data-testid="pcb-surface-finish-input"
                value={config.finish ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, finish: e.target.value }))}
                placeholder="ENIG / HASL"
                className="field mt-1 py-2 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '期望交期' : 'Lead Time'}</span>
              <select
                value={config.leadTime ?? LEAD_TIME_OPTIONS[0]}
                onChange={(e) => setConfig((prev) => ({ ...prev, leadTime: e.target.value }))}
                className="field mt-1 py-2 text-sm max-w-full"
              >
                {LEAD_TIME_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </label>
          </div>
        )}

        {activeStage === 'print3d' && (
          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '打印工艺 / 生态' : 'Print Workflow'}</span>
              <select
                value={config.printTech || 'Bambu Studio FDM (.3mf)'}
                onChange={(e) => setConfig((prev) => ({ ...prev, printTech: e.target.value }))}
                className="field mt-1 py-2 text-sm max-w-full"
              >
                <option value="Bambu Studio FDM (.3mf)">{lang === 'zh' ? '拓竹 Bambu Studio FDM / AMS (.3mf)' : 'Bambu Studio FDM / AMS (.3mf)'}</option>
                <option value="SLA Industrial Resin">{lang === 'zh' ? '工业级 SLA 光固化树脂（光滑外壳）' : 'Industrial SLA Resin'}</option>
                <option value="SLS / MJF PA12 Nylon">{lang === 'zh' ? 'SLS / MJF 尼龙 PA12（高强度结构件）' : 'SLS / MJF PA12 Nylon'}</option>
                <option value="SLM Metal 3D Print">{lang === 'zh' ? 'SLM 金属 3D 打印（316L/铝合金）' : 'SLM Metal 3D Printing'}</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '耗材 / 树脂材料' : 'Filament / Material'}</span>
              <input
                type="text"
                value={config.material ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, material: e.target.value }))}
                placeholder="PLA+ / PETG / PA12 / 9600 Resin"
                className="field mt-1 py-2 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '打印套数' : 'Quantity (Sets)'}</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={config.qty ?? 1}
                onChange={(e) => setConfig((prev) => ({ ...prev, qty: Math.max(1, Math.min(100000, Number(e.target.value) || 1)) }))}
                className="field mt-1 py-2 text-sm tabular-nums"
              />
            </label>
          </div>
        )}

        {activeStage === 'cnc_mfg' && (
          <div className="mt-3.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '制造工艺 (Process)' : 'Process'}</span>
              <select
                value={PROCESS_PRESETS.some((p) => p.label_en === config.process) ? config.process : matchedPreset.label_en}
                onChange={(e) => handlePresetChange(e.target.value)}
                className="field mt-1 py-2 text-sm max-w-full"
              >
                {PROCESS_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.label_en}>
                    {lang === 'zh' ? preset.label_zh : preset.label_en}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '材料牌号 (Material)' : 'Material'}</span>
              <input
                type="text"
                value={config.material ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, material: e.target.value }))}
                className="field mt-1 py-2 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '表面处理 (Finish)' : 'Finish'}</span>
              <input
                type="text"
                value={config.finish ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, finish: e.target.value }))}
                className="field mt-1 py-2 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '公差等级 (Tolerance)' : 'Tolerance'}</span>
              <input
                type="text"
                value={config.tolerance ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, tolerance: e.target.value }))}
                className="field mt-1 py-2 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '数量 (Qty)' : 'Quantity'}</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={config.qty ?? 5}
                onChange={(e) => setConfig((prev) => ({ ...prev, qty: Math.max(1, Math.min(100000, Number(e.target.value) || 1)) }))}
                className="field mt-1 py-2 text-sm tabular-nums"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '期望交期' : 'Lead Time'}</span>
              <select
                value={config.leadTime ?? LEAD_TIME_OPTIONS[0]}
                onChange={(e) => setConfig((prev) => ({ ...prev, leadTime: e.target.value }))}
                className="field mt-1 py-2 text-sm max-w-full"
              >
                {LEAD_TIME_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </label>

            {selectedOutlet === 'thomasnet' && (
              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3 rounded-md border border-line bg-sheet px-3 py-2 text-xs">
                <span className="font-semibold text-ink">
                  {lang === 'zh' ? 'Thomasnet 入口模式：' : 'Thomasnet Mode:'}
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name={`thomas-mode-${project.slug}`}
                    checked={config.thomasMode !== 'instant_quote'}
                    onChange={() => setConfig((prev) => ({ ...prev, thomasMode: 'search' }))}
                  />
                  <span>{lang === 'zh' ? `美国工厂目录深链（${mfgAnalysis.thomasSearchQuery}）` : `US Directory (${mfgAnalysis.thomasSearchQuery})`}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name={`thomas-mode-${project.slug}`}
                    checked={config.thomasMode === 'instant_quote'}
                    onChange={() => setConfig((prev) => ({ ...prev, thomasMode: 'instant_quote' }))}
                  />
                  <span>{lang === 'zh' ? 'Instant Quote 即时报价' : 'Instant Quote'}</span>
                </label>
              </div>
            )}
            {usingCustomMfgPrivate && (
              <div className="sm:col-span-2 lg:col-span-3 rounded-md border border-mat/35 bg-mat/10 px-3 py-2 text-xs text-ink">
                {lang === 'zh'
                  ? `已启用您绑定的 MFG Private RFQ Intake URL：${prefs?.mfgPrivateRfqUrl}`
                  : `Using your configured MFG Private RFQ Intake URL: ${prefs?.mfgPrivateRfqUrl}`}
              </div>
            )}
          </div>
        )}

        {(activeStage === 'crowdfunding' || activeStage === 'retail') && (
          <div className="mt-3.5 grid gap-3 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '发售形态' : 'Offer Format'}</span>
              <select
                value={config.channelMode || 'finished'}
                onChange={(e) => setConfig((prev) => ({ ...prev, channelMode: e.target.value as 'finished' | 'diy_kit' | 'digital' }))}
                className="field mt-1 py-2 text-sm max-w-full"
              >
                <option value="finished">{lang === 'zh' ? '成品整机 / 成品发货' : 'Finished Assembled Unit'}</option>
                <option value="diy_kit">{lang === 'zh' ? 'DIY 创客组装套件' : 'DIY Maker Kit'}</option>
                <option value="digital">{lang === 'zh' ? '数字文件 / 商业授权（零库存）' : 'Digital Files / Commercial License'}</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '目标定价（可选覆盖参考价）' : 'Target Price (Optional)'}</span>
              <input
                type="text"
                value={config.targetPrice ?? ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, targetPrice: e.target.value }))}
                placeholder={
                  currentSpec.briefLang === 'zh'
                    ? `参考 ¥${outletAnalysis.pricing.retailSuggestedCny[0]}–¥${outletAnalysis.pricing.retailSuggestedCny[1]}`
                    : `Ref $${outletAnalysis.pricing.retailSuggestedUsd[0]}-$${outletAnalysis.pricing.retailSuggestedUsd[1]}`
                }
                className="field mt-1 py-2 text-sm"
              />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-ink">{lang === 'zh' ? '首批计划备货/目标数' : 'Target First Batch'}</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={config.qty ?? 50}
                onChange={(e) => setConfig((prev) => ({ ...prev, qty: Math.max(1, Math.min(100000, Number(e.target.value) || 1)) }))}
                className="field mt-1 py-2 text-sm tabular-nums"
              />
            </label>
          </div>
        )}

        {/* Common Custom Notes */}
        <label className="mt-3 block text-xs">
          <span className="font-medium text-ink">
            {currentSpec.briefLang === 'en'
              ? lang === 'zh'
                ? '补充英文备注（海外出口严格遵循纯英文输出，自动剔除中文）'
                : 'Additional notes (overseas outlet brief enforces 100% pure English)'
              : lang === 'zh'
                ? '补充中文备注（国内出口输出 100% 纯自然中文）'
                : 'Additional notes (China domestic outlet brief outputs pure Chinese)'}
          </span>
          <textarea
            rows={2}
            value={config.notes ?? ''}
            onChange={(e) => setConfig((prev) => ({ ...prev, notes: e.target.value }))}
            placeholder={
              currentSpec.briefLang === 'en'
                ? 'e.g. Include functional QA check, matte black enclosure, eco-friendly retail box.'
                : '例如：请附带出货前通电测试说明、双层防震包装与 7 天发货周期说明。'
            }
            className="field mt-1 text-sm"
          />
        </label>
      </div>

      {/* Live Single-Language Brief Preview ([P24]) */}
      <div className="mt-4 rounded-lg border border-line bg-page/50">
        <button
          type="button"
          onClick={() => setShowBriefPreview((v) => !v)}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-sm font-medium text-ink"
        >
          <span className="flex flex-wrap items-center gap-2">
            <span>
              {lang === 'zh'
                ? `实时出口规格/文案预览 · ${currentSpec.displayName_zh}`
                : `Live Outlet Specification / Copy Preview · ${currentSpec.displayName_en}`}
            </span>
            <span
              data-testid="brief-lang-badge"
              className="rounded bg-mat/15 px-2 py-0.5 text-[11px] font-semibold text-link"
            >
              {currentSpec.briefLang === 'en' ? '100% Pure English' : '100% 纯自然中文'}
            </span>
          </span>
          <span className="text-xs text-soft">{showBriefPreview ? '▲' : '▼'}</span>
        </button>
        {showBriefPreview && (
          <pre
            data-testid="rfq-brief-preview"
            className="max-h-64 overflow-auto border-t border-line bg-sheet p-3.5 font-mono text-xs leading-relaxed text-ink whitespace-pre-wrap"
          >
            {liveBrief}
          </pre>
        )}
      </div>

      {/* Primary Action Buttons */}
      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          data-testid="order-with-account-btn"
          onClick={handleLaunchOutlet}
          className="btn-solid"
        >
          {lang === 'zh'
            ? `一键下载包并前往 ${currentSpec.displayName_zh} ↗`
            : `Download Pack & Open ${currentSpec.displayName_en} ↗`}
        </button>
        <button
          type="button"
          data-testid="copy-rfq-brief-btn"
          onClick={copyLiveBrief}
          className="btn-line"
        >
          {currentSpec.briefLang === 'en'
            ? lang === 'zh'
              ? '复制纯英文规格/文案'
              : 'Copy Pure English Brief'
            : lang === 'zh'
              ? '复制纯中文规格/文案'
              : 'Copy Pure Chinese Brief'}
        </button>
        <a
          href={packUrl}
          download={`${project.slug}-${selectedOutlet}-outlet-pack.zip`}
          data-testid="download-rfq-pack-btn"
          className="btn-line"
        >
          {lang === 'zh' ? '仅下载出口包 (.zip)' : 'Download Outlet Pack (.zip)'}
        </a>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="ml-auto text-sm font-medium text-link hover:underline"
        >
          {showGuide
            ? lang === 'zh'
              ? '收起 5 步持续指引'
              : 'Hide 5-Step Guide'
            : lang === 'zh'
              ? '展开 5 步持续指引'
              : 'Show 5-Step Guide'}
        </button>
      </div>

      {feedback && (
        <p role="status" className="mt-3 rounded-md border border-mat/35 bg-mat/10 px-3.5 py-2 text-sm text-ink">
          {feedback}
        </p>
      )}

      {/* Platform quick auth / official link strip */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soft">
        <span>
          {legacyUsSpec
            ? lang === 'zh'
              ? legacyUsSpec.captchaNote_zh
              : legacyUsSpec.captchaNote_en
            : lang === 'zh'
              ? '零信任提示：请使用您本人在浏览器中已登录的官方账号操作，最终提交/付款/发布均由您本人确认。'
              : 'Zero-trust notice: use your own signed-in browser session and confirm final checkout or publish manually.'}
        </span>
        <a
          href={currentSpec.verifiedUrls.home}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-link hover:underline"
        >
          {lang === 'zh' ? '平台官网 ↗' : 'Official Portal ↗'}
        </a>
        {currentSpec.verifiedUrls.login && (
          <a
            href={currentSpec.verifiedUrls.login}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-link hover:underline"
          >
            {lang === 'zh' ? '登录入口 ↗' : 'Login ↗'}
          </a>
        )}
      </div>

      {/* Inline 5-Step Continuous Guide Panel */}
      {(showGuide || activeOrder) && (
        <div
          data-testid="inline-order-guide"
          className="mt-5 rounded-lg border border-mat/40 bg-page/70 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg">
                {lang === 'zh'
                  ? `5 步持续指引 · ${STAGE_META[currentSpec.stage].short_zh} · ${currentSpec.displayName_zh}`
                  : `5-Step Continuous Guide · ${STAGE_META[currentSpec.stage].short_en} · ${currentSpec.displayName_en}`}
              </h3>
              <p className="text-xs text-soft">
                {activeOrder
                  ? lang === 'zh'
                    ? `已完成 ${countCompletedSteps(activeOrder.stepsDone)} / 5 步 · 跨页切换或刷新浏览器时底部悬浮指引条会自动保留进度。`
                    : `Completed ${countCompletedSteps(activeOrder.stepsDone)} / 5 steps · Progress stays pinned in the floating guide bar across pages.`
                  : lang === 'zh'
                    ? '点击上方「一键下载包并前往平台」即可创建持久追踪单并同步勾选进度。'
                    : 'Click "Download Pack & Open" above to create a persistent tracked record and save checklist progress.'}
              </p>
            </div>
            <a
              href={targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-line min-h-9 px-3 text-xs"
            >
              {lang === 'zh' ? '重新打开目标平台 ↗' : 'Re-open Outlet ↗'}
            </a>
          </div>

          <ol className="mt-3 space-y-2">
            {currentSteps.map((stepText, idx) => {
              const checked = activeOrder?.stepsDone[idx] ?? false;
              return (
                <li
                  key={idx}
                  className={`rounded-md border p-2.5 transition-colors ${
                    checked ? 'border-mat/50 bg-mat/10' : 'border-line bg-sheet'
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!activeOrder}
                      onChange={() => toggleStep(idx)}
                      className="mt-1 size-4 accent-[var(--c-mat)]"
                    />
                    <span className={`min-w-0 text-xs leading-relaxed ${checked ? 'line-through text-soft' : 'text-ink'}`}>
                      <strong className="mr-1.5 text-link">Step {idx + 1}.</strong>
                      {stepText}
                    </span>
                  </label>
                </li>
              );
            })}
          </ol>

          {activeOrder && (
            <div className="mt-4 grid gap-2.5 rounded-md border border-line bg-sheet p-3 sm:grid-cols-[1fr_160px_auto]">
              <input
                type="url"
                value={quoteUrlInput}
                onChange={(e) => setQuoteUrlInput(e.target.value)}
                placeholder={
                  lang === 'zh'
                    ? '回填报价单 / 众筹草稿 / 商品上架链接 (https://...)'
                    : 'Paste quote, campaign, or live listing URL (https://...)'
                }
                aria-label={lang === 'zh' ? '进度链接' : 'Progress URL'}
                className="field py-2 text-xs"
              />
              <input
                type="text"
                value={quoteAmountInput}
                onChange={(e) => setQuoteAmountInput(e.target.value)}
                placeholder={lang === 'zh' ? '报价或定价 (如 ¥199 / $49)' : 'Quote / Price (e.g. $49)'}
                aria-label={lang === 'zh' ? '报价或定价' : 'Quote or price'}
                className="field py-2 text-xs"
              />
              <button
                type="button"
                onClick={saveInlineQuoteBack}
                className="btn-solid min-h-9 px-3 text-xs"
              >
                {lang === 'zh' ? '保存进度' : 'Save Progress'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
