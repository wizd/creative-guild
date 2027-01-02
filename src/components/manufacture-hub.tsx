'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lang } from '@/lib/i18n.ts';
import {
  ACCOUNT_READY_STATES,
  DEFAULT_ACCOUNT_PREFS,
  ORDER_STATUSES,
  STORE_EVENT,
  countCompletedSteps,
  deleteTrackedOrder,
  getActiveOrderId,
  isManufacturePlatform,
  loadAccountPreferences,
  loadTrackedOrders,
  sanitizeExternalHttpsUrl,
  sanitizeMfgPrivateRfqUrl,
  saveAccountPreferences,
  setActiveOrderId,
  updateTrackedOrder,
  upsertTrackedOrder,
  type AccountPreferences,
  type AccountReadyState,
  type OrderStatus,
  type TrackedOrder,
} from '@/lib/manufacture.ts';
import {
  OUTLETS,
  OUTLET_LIST,
  OUTLET_STAGES,
  STAGE_META,
  buildOutletPackDownloadUrl,
  buildUnifiedBookmarkletCode,
  getOutletsByStage,
  isOutletId,
  type OutletId,
  type OutletRegion,
  type OutletStage,
  type ProjectOutletsAnalysis,
} from '@/lib/outlets.ts';

export type HubProjectOption = {
  slug: string;
  title_zh: string;
  title_en: string;
  category: string;
  cost_estimate?: number;
  has_lceda_pcb?: boolean;
  has_pcb_3d?: boolean;
  has_model_gallery?: boolean;
  has_scene_previews?: boolean;
  has_assembly_gallery?: boolean;
  has_software_ui?: boolean;
};

type Props = {
  lang: Lang;
  projects: HubProjectOption[];
};

const STATUS_LABELS: Record<Lang, Record<OrderStatus, string>> = {
  zh: {
    preparing: '准备出口包',
    uploaded: '已上传资料/文件',
    rfq_sent: '已提交/已发起',
    quoted: '已获报价/审核中',
    ordered: '已下单/已上线',
    delivered: '已交付/已收货',
  },
  en: {
    preparing: 'Preparing Pack',
    uploaded: 'Files Uploaded',
    rfq_sent: 'Submitted / Sent',
    quoted: 'Quoted / In Review',
    ordered: 'Ordered / Live',
    delivered: 'Completed',
  },
};

const ACCOUNT_LABELS: Record<Lang, Record<AccountReadyState, string>> = {
  zh: {
    not_registered: '未注册/未标记',
    registered: '已注册账号',
    logged_in: '浏览器已登录',
  },
  en: {
    not_registered: 'Not set',
    registered: 'Registered',
    logged_in: 'Signed in',
  },
};

const REGION_LABEL: Record<OutletRegion, { zh: string; en: string }> = {
  cn: { zh: '国内', en: 'CN' },
  us: { zh: '美国', en: 'US' },
  eu: { zh: '欧洲', en: 'EU' },
  jp: { zh: '日本', en: 'JP' },
  global: { zh: '全球', en: 'Global' },
};

const STEP_SHORT: Record<Lang, readonly string[]> = {
  zh: ['1. 账号就绪', '2. 上传文件/素材', '3. 填规格/文案', '4. 审单/核价/合规', '5. 确认并回填'],
  en: ['1. Account Ready', '2. Upload Files', '3. Fill Specs/Copy', '4. Review & Pricing', '5. Confirm & Log'],
};

function escapeCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

type OverviewResponse = {
  project: {
    slug: string;
    title_zh: string;
    title_en: string;
    category: string;
    cost_estimate: number;
    bomCount: number;
  };
  analysis: ProjectOutletsAnalysis;
};

export function ManufactureHub({ lang, projects }: Props) {
  const searchParams = useSearchParams();

  // Section 1: Any-project full-lifecycle planner
  const [plannerSlug, setPlannerSlug] = useState<string>(projects[0]?.slug ?? '');
  const [plannerData, setPlannerData] = useState<OverviewResponse | null>(null);
  const [plannerLoading, setPlannerLoading] = useState(false);

  // Section 2: 41-outlet directory & localStorage preferences
  const [dirStageFilter, setDirStageFilter] = useState<'all' | OutletStage>('all');
  const [dirRegionFilter, setDirRegionFilter] = useState<'all' | 'cn' | 'overseas'>('all');
  const [prefs, setPrefs] = useState<AccountPreferences>(() => ({
    ...DEFAULT_ACCOUNT_PREFS,
    accounts: { ...DEFAULT_ACCOUNT_PREFS.accounts },
    outletAccounts: { ...DEFAULT_ACCOUNT_PREFS.outletAccounts },
  }));
  const [mfgUrlDraft, setMfgUrlDraft] = useState('');
  const [mfgUrlError, setMfgUrlError] = useState<string | null>(null);
  const [prefsSavedMsg, setPrefsSavedMsg] = useState<string | null>(null);

  // Section 3: Full-lifecycle tracked records
  const [orders, setOrders] = useState<TrackedOrder[]>([]);
  const [orderStageFilter, setOrderStageFilter] = useState<'all' | OutletStage>('all');
  const [activeOrderId, setActiveId] = useState<string | null>(null);
  const [quickProjectSlug, setQuickProjectSlug] = useState<string>(projects[0]?.slug ?? '');
  const [quickPlatform, setQuickPlatform] = useState<OutletId>('xometry');
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);

  // Section 4: Companion v2.0 & Encyclopedia tab
  const [companionDetected, setCompanionDetected] = useState(false);
  const [bookmarkletCopied, setBookmarkletCopied] = useState(false);
  const [guideTab, setGuideTab] = useState<OutletStage>('pcb');
  const [hydrated, setHydrated] = useState(false);
  const bookmarkletLinkRef = useRef<HTMLAnchorElement | null>(null);

  const bookmarkletCode = useMemo(
    () => buildUnifiedBookmarkletCode(typeof window !== 'undefined' ? window.location.origin : 'https://guild.vcorp.ai'),
    [],
  );

  // Attach javascript: href safely via DOM ref to avoid React console warning
  useEffect(() => {
    if (bookmarkletLinkRef.current) {
      bookmarkletLinkRef.current.setAttribute('href', bookmarkletCode);
    }
  }, [bookmarkletCode]);

  useEffect(() => {
    const sync = () => {
      const loadedPrefs = loadAccountPreferences();
      setPrefs(loadedPrefs);
      setMfgUrlDraft(loadedPrefs.mfgPrivateRfqUrl);
      setOrders(loadTrackedOrders());
      setActiveId(getActiveOrderId());
      setHydrated(true);
    };
    sync();
    window.addEventListener(STORE_EVENT, sync);
    window.addEventListener('storage', sync);

    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== window || ev.origin !== window.location.origin) return;
      if (ev.data?.type === 'CREATIVE_GUILD_COMPANION_READY') {
        setCompanionDetected(true);
      }
    };
    window.addEventListener('message', onMsg);
    window.postMessage({ type: 'CREATIVE_GUILD_COMPANION_PING' }, window.location.origin);

    return () => {
      window.removeEventListener(STORE_EVENT, sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('message', onMsg);
    };
  }, []);

  // Load planner overview whenever plannerSlug changes
  useEffect(() => {
    if (!plannerSlug) return;
    let cancelled = false;
    setPlannerLoading(true);
    fetch(`/api/projects/${encodeURIComponent(plannerSlug)}/outlet-pack?format=overview`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: OverviewResponse | null) => {
        if (!cancelled && data?.analysis) {
          setPlannerData(data);
        }
      })
      .catch(() => {
        // Ignore transient network errors in planner preview
      })
      .finally(() => {
        if (!cancelled) setPlannerLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [plannerSlug]);

  // Receive extension / bookmarklet ?log_order=<id>&quote_url=<encoded> callback
  useEffect(() => {
    const logOrder = searchParams.get('log_order');
    const rawQuoteUrl = searchParams.get('quote_url');
    if (!logOrder && !rawQuoteUrl) return;

    const safeQuote = sanitizeExternalHttpsUrl(rawQuoteUrl);
    const currentOrders = loadTrackedOrders();
    const target = logOrder
      ? currentOrders.find((o) => o.id === logOrder)
      : currentOrders.find((o) => o.id === getActiveOrderId()) ?? currentOrders[0];

    if (target && safeQuote) {
      const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...target.stepsDone] as [
        boolean,
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      nextSteps[4] = true;
      const nextStatus: OrderStatus = target.status === 'delivered' || target.status === 'ordered' ? target.status : 'quoted';
      updateTrackedOrder(target.id, {
        quoteUrl: safeQuote,
        stepsDone: nextSteps,
        status: nextStatus,
      });
      setActiveOrderId(target.id);
      setHandoffBanner(
        lang === 'zh'
          ? `已自动回填链接至记录「${target.projectTitleZh || target.projectSlug}」：${safeQuote}`
          : `Logged URL back to "${target.projectTitleEn || target.projectSlug}": ${safeQuote}`,
      );
    } else if (rawQuoteUrl && !safeQuote) {
      setHandoffBanner(
        lang === 'zh'
          ? '已忽略非 https:// 的链接参数（零信任校验）。'
          : 'Ignored non-HTTPS URL parameter (zero-trust validation).',
      );
    }
  }, [searchParams, lang]);

  function getOutletAccountState(id: OutletId): AccountReadyState {
    if (isManufacturePlatform(id)) return prefs.accounts[id] ?? 'not_registered';
    return prefs.outletAccounts?.[id] ?? 'not_registered';
  }

  function setOutletAccountState(id: OutletId, value: AccountReadyState) {
    setPrefs((prev) => {
      const nextOutletAccounts = { ...(prev.outletAccounts ?? {}), [id]: value };
      const nextAccounts = { ...prev.accounts };
      if (isManufacturePlatform(id)) {
        nextAccounts[id] = value;
      }
      return {
        ...prev,
        accounts: nextAccounts,
        outletAccounts: nextOutletAccounts,
      };
    });
  }

  function handleSavePrefs(e: React.FormEvent) {
    e.preventDefault();
    const trimmedMfg = mfgUrlDraft.trim();
    if (trimmedMfg && !sanitizeMfgPrivateRfqUrl(trimmedMfg)) {
      setMfgUrlError(
        lang === 'zh'
          ? '安全校验未通过：仅允许 https://*.mfg.com/* 域名（如 https://app.mfg.com/...）。'
          : 'Validation failed: only https://*.mfg.com/* URLs are permitted.',
      );
      setPrefsSavedMsg(null);
      return;
    }
    setMfgUrlError(null);
    const cleaned: AccountPreferences = {
      ...prefs,
      mfgPrivateRfqUrl: trimmedMfg ? sanitizeMfgPrivateRfqUrl(trimmedMfg) ?? '' : '',
    };
    saveAccountPreferences(cleaned);
    setPrefs(cleaned);
    setPrefsSavedMsg(
      lang === 'zh'
        ? '已保存到当前浏览器本地存储（41 出口状态与偏好均不上传服务器，零密码与 Cookie 收集）。'
        : 'Saved to local browser storage only (all 41 outlet statuses stay local; zero credentials collected).',
    );
  }

  function handleCreateQuickOrder() {
    const selected = projects.find((p) => p.slug === quickProjectSlug) ?? projects[0];
    if (!selected) return;
    const spec = OUTLETS[quickPlatform];
    const now = new Date().toISOString();
    const targetUrl =
      quickPlatform === 'mfg' && prefs.mfgPrivateRfqUrl
        ? prefs.mfgPrivateRfqUrl
        : spec.verifiedUrls.primary;

    const order: TrackedOrder = {
      id: `ord-${quickPlatform}-${selected.slug.slice(0, 12)}-${Date.now().toString(36)}`,
      projectSlug: selected.slug,
      projectTitleZh: selected.title_zh,
      projectTitleEn: selected.title_en,
      platform: quickPlatform,
      stage: spec.stage,
      status: 'preparing',
      config: {
        platform: quickPlatform,
        process: STAGE_META[spec.stage].label_en,
        material: spec.stage === 'cnc_mfg' ? 'Aluminum 6061-T6' : '',
        finish: '',
        tolerance: prefs.defaultTolerance,
        qty: spec.stage === 'crowdfunding' || spec.stage === 'retail' ? 50 : 5,
        leadTime: 'Standard (5-10 Business Days)',
        notes: '',
      },
      targetUrl,
      quoteUrl: '',
      quoteAmount: '',
      quoteLeadTime: 'Standard (5-10 Business Days)',
      orderNotes: '',
      stepsDone: [getOutletAccountState(quickPlatform) === 'logged_in', false, false, false, false],
      createdAt: now,
      updatedAt: now,
    };
    upsertTrackedOrder(order);
    const dispName = lang === 'zh' ? spec.displayName_zh : spec.displayName_en;
    setHandoffBanner(
      lang === 'zh'
        ? `已为「${selected.title_zh}」新建 ${STAGE_META[spec.stage].short_zh} · ${dispName} 追踪记录并激活底部悬浮指引条。`
        : `Created tracked ${STAGE_META[spec.stage].short_en} · ${dispName} record for "${selected.title_en}" and activated the floating guide bar.`,
    );
  }

  function handleExport(format: 'json' | 'csv') {
    let content: string;
    let mime: string;
    let filename: string;
    if (format === 'json') {
      content = JSON.stringify({ exportedAt: new Date().toISOString(), orders }, null, 2);
      mime = 'application/json;charset=utf-8';
      filename = 'creative-guild-full-lifecycle-outlets.json';
    } else {
      const headers = [
        'Record_ID',
        'Project_Slug',
        'Project_Title_EN',
        'Stage',
        'Outlet_ID',
        'Status',
        'Steps_Done',
        'Process',
        'Qty',
        'Quote_Or_Price',
        'Lead_Time',
        'URL',
        'Notes',
        'Updated_At',
      ];
      const rows = [
        headers.join(','),
        ...orders.map((o) => {
          const st = o.stage ?? (isOutletId(o.platform) ? OUTLETS[o.platform].stage : 'cnc_mfg');
          return [
            o.id,
            o.projectSlug,
            o.projectTitleEn,
            st,
            o.platform,
            o.status,
            `${countCompletedSteps(o.stepsDone)}/5`,
            o.config.process,
            o.config.qty,
            o.quoteAmount,
            o.quoteLeadTime,
            o.quoteUrl,
            o.orderNotes,
            o.updatedAt,
          ]
            .map(escapeCsvCell)
            .join(',');
        }),
      ];
      content = `${rows.join('\r\n')}\r\n`;
      mime = 'text/csv;charset=utf-8';
      filename = 'creative-guild-full-lifecycle-outlets.csv';
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarkletCode);
      setBookmarkletCopied(true);
      setTimeout(() => setBookmarkletCopied(false), 3000);
    } catch {
      setBookmarkletCopied(false);
    }
  }

  const filteredDirectory = useMemo(() => {
    return OUTLET_LIST.filter((o) => {
      if (dirStageFilter !== 'all' && o.stage !== dirStageFilter) return false;
      if (dirRegionFilter === 'cn' && o.region !== 'cn') return false;
      if (dirRegionFilter === 'overseas' && o.region === 'cn') return false;
      return true;
    });
  }, [dirStageFilter, dirRegionFilter]);

  const filteredOrders = useMemo(() => {
    if (orderStageFilter === 'all') return orders;
    return orders.filter((o) => {
      const st = o.stage ?? (isOutletId(o.platform) ? OUTLETS[o.platform].stage : 'cnc_mfg');
      return st === orderStageFilter;
    });
  }, [orders, orderStageFilter]);

  const readyAccountsCount = useMemo(() => {
    return OUTLET_LIST.filter((o) => getOutletAccountState(o.id) !== 'not_registered').length;
  }, [prefs]);

  return (
    <div data-testid="manufacture-hub" data-hydrated={hydrated ? 'true' : 'false'} className="space-y-10 pb-20">
      {/* Hero Banner */}
      <header className="rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-mat/40 bg-mat/15 px-3 py-0.5 text-xs font-semibold text-link">
            {lang === 'zh' ? '创客全链路多出口系统 · 5 大阶段 × 41 个核验出口' : 'Full-Lifecycle Multi-Outlet Ecosystem · 5 Stages × 41 Outlets'}
          </span>
          <span className="rounded-full border border-line bg-page px-3 py-0.5 text-xs font-medium text-soft">
            {lang === 'zh' ? '零信任 · 复用本人浏览器账号' : 'Zero-Trust · Your Own Accounts'}
          </span>
        </div>
        <h1 className="mt-3 text-3xl sm:text-4xl">
          {lang === 'zh' ? '全链路制造与上架出口中心' : 'Full-Lifecycle Outlets & Manufacturing Hub'}
        </h1>
        <p className="mt-2 max-w-3xl text-sm sm:text-base text-soft">
          {lang === 'zh'
            ? '让创客公会全站 104 个开源项目从设计文件一键通达 PCB 打板（嘉立创/JLCPCB/PCBWay/OSH Park 等）、3D 打印（拓竹 MakerWorld / Bambu Studio / 嘉立创 3D / 未来工场）、CNC/1688 柔性打样（Xometry / MFG / Thomasnet）、国内外众筹（Kickstarter / Crowd Supply / 摩点 / 小米有品）与电商/数字上架（淘宝 / 京东 / 拼多多 / 小红书 / 抖音 / Amazon / Etsy / Tindie / Cults3D / Creem）。'
            : 'Take any of the 104 Creative Guild open-source projects from CAD to PCB fab, Bambu/cloud 3D printing, US & China CNC/OEM manufacturing, global crowdfunding, and retail/digital channels — with strict single-language kits and zero credential storage.'}
        </p>
        <nav aria-label={lang === 'zh' ? '页面板块导航' : 'Hub sections'} className="mt-4 flex flex-wrap gap-2">
          <a href="#planner" className="btn-line min-h-9 px-3 text-xs sm:text-sm">
            {lang === 'zh' ? '1. 任意项目出口规划器' : '1. Project Outlet Planner'}
          </a>
          <a href="#accounts" className="btn-line min-h-9 px-3 text-xs sm:text-sm">
            {lang === 'zh' ? `2. 41 出口目录与账号 (${readyAccountsCount}/41)` : `2. 41 Outlets & Accounts (${readyAccountsCount}/41)`}
          </a>
          <a href="#orders" className="btn-line min-h-9 px-3 text-xs sm:text-sm">
            {lang === 'zh' ? `3. 全链路进度追踪 (${orders.length})` : `3. Lifecycle Tracker (${orders.length})`}
          </a>
          <a href="#companion" className="btn-line min-h-9 px-3 text-xs sm:text-sm">
            {lang === 'zh' ? '4. 伴侣插件 v2.0 与五大避坑百科' : '4. Companion v2.0 & 5-Stage Guide'}
          </a>
        </nav>
      </header>

      {handoffBanner && (
        <div role="status" data-testid="hub-status-banner" className="rounded-lg border border-mat/45 bg-mat/12 px-4 py-3 text-sm text-ink">
          {handoffBanner}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SECTION 1: ANY-PROJECT FULL-LIFECYCLE OUTLET PLANNER                  */}
      {/* ===================================================================== */}
      <section id="planner" data-testid="project-outlet-planner" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh' ? '1. 任意项目全链路出口规划器' : '1. Any-Project Full-Lifecycle Outlet Planner'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? `任选全站 ${projects.length} 个项目之一，实时解析 PCB 验真状态、拓竹 .3mf 就绪度、BOM 成本定价参考与 5 大阶段推荐直达出口。`
                : `Pick any of the ${projects.length} projects to inspect PCB fab-readiness, Bambu .3mf status, BOM pricing estimates, and 5-stage recommended outlets.`}
            </p>
          </div>
          {plannerSlug && (
            <Link href={`/${lang}/projects/${plannerSlug}#order-manufacture`} className="btn-solid min-h-10 text-xs sm:text-sm">
              {lang === 'zh' ? '打开该项目多出口工作台 →' : 'Open Project Workbench →'}
            </Link>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] items-center">
          <select
            aria-label={lang === 'zh' ? '选择要规划出口的项目' : 'Select project to plan outlets'}
            data-testid="planner-project-select"
            value={plannerSlug}
            onChange={(e) => setPlannerSlug(e.target.value)}
            className="field py-2.5 text-sm max-w-full"
          >
            {projects.map((p) => (
              <option key={p.slug} value={p.slug}>
                {lang === 'zh' ? `${p.title_zh} (${p.category})` : `${p.title_en} (${p.category})`}
              </option>
            ))}
          </select>
          {plannerLoading && (
            <span className="text-xs text-soft">{lang === 'zh' ? '解析中…' : 'Analyzing…'}</span>
          )}
        </div>

        {plannerData && (
          <div data-testid="planner-result" className="mt-4 space-y-4">
            {/* Summary strip */}
            <div className="rounded-lg border border-mat/35 bg-page/65 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-link">
                  {lang === 'zh'
                    ? plannerData.analysis.recommendedPath.summary_zh
                    : plannerData.analysis.recommendedPath.summary_en}
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span
                    className={`rounded-full border px-2 py-0.5 font-semibold ${
                      plannerData.analysis.pcbGate.fabReady
                        ? 'border-emerald-600/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                        : plannerData.analysis.pcbGate.status === 'prototype_warning'
                          ? 'border-amber-600/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                          : 'border-line bg-sheet text-soft'
                    }`}
                  >
                    {lang === 'zh' ? plannerData.analysis.pcbGate.badge_zh : plannerData.analysis.pcbGate.badge_en}
                  </span>
                  {plannerData.analysis.print3dAssets.has3mf && (
                    <span className="rounded-full border border-mat/45 bg-mat/15 px-2 py-0.5 font-semibold text-link">
                      {lang === 'zh' ? '含 .3MF · 拓竹直打' : '.3MF Bambu Ready'}
                    </span>
                  )}
                  <span className="rounded-full border border-line bg-sheet px-2 py-0.5 text-ink tabular-nums">
                    {lang === 'zh'
                      ? `BOM ~¥${plannerData.analysis.pricing.bomCostCny} · 零售参考 ¥${plannerData.analysis.pricing.retailSuggestedCny[0]}–¥${plannerData.analysis.pricing.retailSuggestedCny[1]}`
                      : `BOM ~$${plannerData.analysis.pricing.bomCostUsd} · Retail $${plannerData.analysis.pricing.retailSuggestedUsd[0]}-$${plannerData.analysis.pricing.retailSuggestedUsd[1]}`}
                  </span>
                </div>
              </div>
              <p className="mt-1.5 text-[11px] text-soft">
                {lang === 'zh' ? plannerData.analysis.pricing.disclaimer_zh : plannerData.analysis.pricing.disclaimer_en}
              </p>
            </div>

            {/* 5-Stage Cards */}
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
              {OUTLET_STAGES.map((stage) => {
                const stInfo = plannerData.analysis.stages[stage];
                const meta = STAGE_META[stage];
                const topIds = stInfo.topOutletIds.length > 0 ? stInfo.topOutletIds.slice(0, 3) : stInfo.outlets.slice(0, 2).map((o) => o.id);
                return (
                  <div key={stage} className="flex flex-col rounded-lg border border-line bg-page/45 p-3">
                    <div className="flex items-center justify-between gap-1">
                      <h3 className="text-sm font-semibold text-ink">
                        {lang === 'zh' ? meta.short_zh : meta.short_en}
                      </h3>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          stInfo.readiness === 'ready'
                            ? 'bg-mat/15 text-link'
                            : stInfo.readiness === 'partial'
                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                              : 'bg-sheet text-soft'
                        }`}
                      >
                        {stInfo.readiness === 'ready'
                          ? lang === 'zh'
                            ? '已就绪'
                            : 'Ready'
                          : stInfo.readiness === 'partial'
                            ? lang === 'zh'
                              ? '可用'
                              : 'Partial'
                            : lang === 'zh'
                              ? '无须'
                              : 'N/A'}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-3 text-[11px] text-soft">
                      {lang === 'zh' ? stInfo.summary_zh : stInfo.summary_en}
                    </p>
                    <ul className="mt-2.5 space-y-1.5 pt-2 border-t border-line/70">
                      {topIds.map((oid) => {
                        const oSpec = OUTLETS[oid];
                        const dlUrl = buildOutletPackDownloadUrl(plannerSlug, oid);
                        return (
                          <li key={oid} className="flex items-center justify-between gap-1 text-[11px]">
                            <a
                              href={oSpec.verifiedUrls.primary}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="truncate font-medium text-ink hover:text-link hover:underline"
                            >
                              {lang === 'zh' ? oSpec.displayName_zh : oSpec.displayName_en} ↗
                            </a>
                            <a
                              href={dlUrl}
                              download
                              className="shrink-0 rounded border border-line bg-sheet px-1.5 py-0.5 font-mono text-[10px] text-link hover:border-mat"
                            >
                              .zip
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* SECTION 2: 41-OUTLET DIRECTORY & LOCAL ACCOUNT READINESS              */}
      {/* ===================================================================== */}
      <section id="accounts" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh' ? '2. 全链路 41 出口全景目录与账号就绪清单' : '2. 41-Outlet Directory & Local Account Readiness'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? '100% 仅保存在您本机浏览器的 localStorage 中。仅记录您的账号就绪状态与收货偏好，绝不收集或上传任何密码、Token 或 Cookie。'
                : 'Stored 100% locally in browser localStorage. Tracks account readiness and shipping defaults only — never asks for passwords or cookies.'}
            </p>
          </div>
          <span className="rounded-md border border-mat/40 bg-mat/10 px-2.5 py-1 text-xs font-semibold text-link">
            {lang === 'zh' ? '零信任 · 本地仅存状态' : 'Zero-Trust · Local Only'}
          </span>
        </div>

        {/* Directory Filters */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setDirStageFilter('all')}
              className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                dirStageFilter === 'all' ? 'border-mat bg-mat text-on-mat' : 'border-line bg-page text-ink hover:border-mat/60'
              }`}
            >
              {lang === 'zh' ? `全部 (${OUTLET_LIST.length})` : `All (${OUTLET_LIST.length})`}
            </button>
            {OUTLET_STAGES.map((st) => (
              <button
                key={st}
                type="button"
                data-testid={`dir-stage-${st}`}
                onClick={() => setDirStageFilter(st)}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                  dirStageFilter === st ? 'border-mat bg-mat text-on-mat' : 'border-line bg-page text-ink hover:border-mat/60'
                }`}
              >
                {lang === 'zh' ? STAGE_META[st].short_zh : STAGE_META[st].short_en} ({getOutletsByStage(st).length})
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-md border border-line bg-page p-1 text-xs">
            {(
              [
                ['all', lang === 'zh' ? '全部' : 'All'],
                ['cn', lang === 'zh' ? '国内 (13)' : 'China (13)'],
                ['overseas', lang === 'zh' ? '海外 (28)' : 'Global (28)'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setDirRegionFilter(val)}
                className={`rounded px-2 py-1 font-medium ${dirRegionFilter === val ? 'bg-mat text-on-mat' : 'text-soft hover:text-ink'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSavePrefs} className="mt-4 space-y-5">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredDirectory.map((spec) => {
              const reg = REGION_LABEL[spec.region];
              return (
                <div key={spec.id} className="flex flex-col rounded-lg border border-line bg-page/50 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-ink">
                        {lang === 'zh' ? spec.displayName_zh : spec.displayName_en}
                      </h3>
                      <p className="text-[11px] text-link font-medium">
                        {lang === 'zh' ? STAGE_META[spec.stage].short_zh : STAGE_META[spec.stage].short_en} ·{' '}
                        {lang === 'zh' ? reg.zh : reg.en} · {spec.briefLang === 'en' ? 'EN' : '中文'}
                      </p>
                    </div>
                    <a
                      href={spec.verifiedUrls.primary}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 rounded border border-line bg-sheet px-2 py-1 text-[11px] font-medium text-link hover:border-mat"
                    >
                      {lang === 'zh' ? '直达 ↗' : 'Open ↗'}
                    </a>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-soft">
                    {lang === 'zh' ? spec.tagline_zh : spec.tagline_en}
                  </p>
                  <div className="mt-auto pt-2.5 flex items-center gap-2">
                    <select
                      aria-label={`${spec.displayName_en} account readiness`}
                      data-testid={`account-status-${spec.id}`}
                      value={getOutletAccountState(spec.id)}
                      onChange={(e) => setOutletAccountState(spec.id, e.target.value as AccountReadyState)}
                      className="field min-h-9 py-1.5 text-xs max-w-full"
                    >
                      {ACCOUNT_READY_STATES.map((st) => (
                        <option key={st} value={st}>
                          {ACCOUNT_LABELS[lang][st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Preserved MFG Private RFQ URL & Default Preferences */}
          <div className="grid gap-4 rounded-lg border border-line bg-page/45 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium text-ink">
                {lang === 'zh'
                  ? 'MFG Private RFQ Intake URL（可选，仅允许 https://*.mfg.com/*）'
                  : 'MFG Private RFQ Intake URL (optional, strictly https://*.mfg.com/*)'}
              </span>
              <input
                type="url"
                data-testid="mfg-private-url-input"
                value={mfgUrlDraft}
                onChange={(e) => setMfgUrlDraft(e.target.value)}
                placeholder="https://app.mfg.com/rfq/private/your-partner-shop"
                className="field mt-1 text-sm"
              />
              {mfgUrlError && (
                <span role="alert" data-testid="mfg-url-error" className="mt-1 block text-xs font-medium text-danger">
                  {mfgUrlError}
                </span>
              )}
            </label>

            <label className="block text-sm">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认收货邮编 (ZIP)' : 'Default ZIP / Postal'}</span>
              <input
                type="text"
                data-testid="default-zip-input"
                value={prefs.defaultZip}
                onChange={(e) => setPrefs((prev) => ({ ...prev, defaultZip: e.target.value }))}
                className="field mt-1 text-sm"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认地区 / 国家' : 'Default Region'}</span>
              <input
                type="text"
                value={prefs.defaultRegion}
                onChange={(e) => setPrefs((prev) => ({ ...prev, defaultRegion: e.target.value }))}
                className="field mt-1 text-sm"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认结算币种' : 'Default Currency'}</span>
              <select
                value={prefs.defaultCurrency}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    defaultCurrency: e.target.value as AccountPreferences['defaultCurrency'],
                  }))
                }
                className="field mt-1 text-sm max-w-full"
              >
                <option value="USD">USD ($)</option>
                <option value="CNY">CNY (¥)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </label>

            <label className="block text-sm sm:col-span-3">
              <span className="font-medium text-ink">{lang === 'zh' ? '默认工程公差标准' : 'Default Tolerance Standard'}</span>
              <input
                type="text"
                value={prefs.defaultTolerance}
                onChange={(e) => setPrefs((prev) => ({ ...prev, defaultTolerance: e.target.value }))}
                className="field mt-1 text-sm"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" data-testid="save-prefs-btn" className="btn-solid">
              {lang === 'zh' ? '保存本地账号状态与偏好' : 'Save Local Account States & Prefs'}
            </button>
            {prefsSavedMsg && (
              <span role="status" data-testid="prefs-saved-msg" className="text-sm text-link font-medium">
                {prefsSavedMsg}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 3: FULL-LIFECYCLE ORDER / CAMPAIGN / LISTING TRACKER          */}
      {/* ===================================================================== */}
      <section id="orders" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh' ? '3. 全链路下单 / 众筹 / 上架进度追踪台' : '3. Full-Lifecycle Order, Campaign & Listing Tracker'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? '按 5 大阶段追踪全部 104 个项目的打板、打印、工业制造、众筹与电商上架记录；兼容旧版制造记录并支持插件一键回传链接与 CSV/JSON 导出。'
                : 'Track PCB, 3D print, CNC/OEM, crowdfunding, and retail progress across all 104 projects with auto-migration of legacy records and CSV/JSON export.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={orders.length === 0}
              onClick={() => handleExport('csv')}
              className="btn-line min-h-9 px-3 text-xs disabled:opacity-50"
            >
              {lang === 'zh' ? '导出 CSV' : 'Export CSV'}
            </button>
            <button
              type="button"
              disabled={orders.length === 0}
              onClick={() => handleExport('json')}
              className="btn-line min-h-9 px-3 text-xs disabled:opacity-50"
            >
              {lang === 'zh' ? '导出 JSON' : 'Export JSON'}
            </button>
          </div>
        </div>

        {/* Stage filter bar */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setOrderStageFilter('all')}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
              orderStageFilter === 'all' ? 'border-mat bg-mat text-on-mat' : 'border-line bg-page text-ink'
            }`}
          >
            {lang === 'zh' ? `全部 (${orders.length})` : `All (${orders.length})`}
          </button>
          {OUTLET_STAGES.map((st) => {
            const cnt = orders.filter((o) => (o.stage ?? (isOutletId(o.platform) ? OUTLETS[o.platform].stage : 'cnc_mfg')) === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setOrderStageFilter(st)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  orderStageFilter === st ? 'border-mat bg-mat text-on-mat' : 'border-line bg-page text-ink'
                }`}
              >
                {lang === 'zh' ? STAGE_META[st].short_zh : STAGE_META[st].short_en} ({cnt})
              </button>
            );
          })}
        </div>

        {/* Quick create bar supporting all 104 projects × 41 outlets */}
        {projects.length > 0 && (
          <div className="mt-4 grid gap-2.5 rounded-lg border border-line bg-page/55 p-3.5 sm:grid-cols-[1fr_240px_auto]">
            <select
              aria-label={lang === 'zh' ? '选择创客项目' : 'Choose maker project'}
              data-testid="quick-order-project-select"
              value={quickProjectSlug}
              onChange={(e) => setQuickProjectSlug(e.target.value)}
              className="field py-2 text-sm max-w-full"
            >
              {projects.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {lang === 'zh' ? p.title_zh : p.title_en}
                </option>
              ))}
            </select>
            <select
              aria-label={lang === 'zh' ? '选择出口平台' : 'Choose outlet platform'}
              data-testid="quick-order-platform-select"
              value={quickPlatform}
              onChange={(e) => setQuickPlatform(e.target.value as OutletId)}
              className="field py-2 text-sm max-w-full"
            >
              {OUTLET_STAGES.map((st) => (
                <optgroup key={st} label={lang === 'zh' ? STAGE_META[st].label_zh : STAGE_META[st].label_en}>
                  {getOutletsByStage(st).map((o) => (
                    <option key={o.id} value={o.id}>
                      {lang === 'zh' ? o.displayName_zh : o.displayName_en}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button
              type="button"
              data-testid="create-quick-order-btn"
              onClick={handleCreateQuickOrder}
              className="btn-solid min-h-10 px-4 text-sm"
            >
              {lang === 'zh' ? '+ 新建追踪记录' : '+ Track Outlet'}
            </button>
          </div>
        )}

        {filteredOrders.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-line bg-page/40 p-6 text-center text-sm text-soft">
            {lang === 'zh'
              ? '当前筛选下暂无追踪记录。可在任意项目页点击「一键下载包并前往平台」，或在上方直接新建记录。'
              : 'No tracked records in this view yet. Launch any outlet from a project page or add one above.'}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {filteredOrders.map((order) => {
              const isPinned = activeOrderId === order.id;
              const done = countCompletedSteps(order.stepsDone);
              const title = lang === 'zh' ? order.projectTitleZh || order.projectTitleEn : order.projectTitleEn || order.projectTitleZh;
              const outletSpec = isOutletId(order.platform) ? OUTLETS[order.platform] : null;
              const stage: OutletStage = order.stage ?? outletSpec?.stage ?? 'cnc_mfg';
              const dispName = outletSpec
                ? lang === 'zh'
                  ? outletSpec.displayName_zh
                  : outletSpec.displayName_en
                : order.platform;
              const packHref = isOutletId(order.platform)
                ? buildOutletPackDownloadUrl(order.projectSlug, order.platform, order.config)
                : `/api/projects/${encodeURIComponent(order.projectSlug)}/rfq-pack?platform=${encodeURIComponent(order.platform)}`;
              return (
                <article
                  key={order.id}
                  data-testid="tracked-order-card"
                  className={`rounded-lg border p-4 ${isPinned ? 'border-mat bg-mat/6' : 'border-line bg-page/45'}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-mat px-2 py-0.5 text-[11px] font-semibold text-on-mat">
                          {lang === 'zh' ? STAGE_META[stage].short_zh : STAGE_META[stage].short_en}
                        </span>
                        <Link
                          href={`/${lang}/projects/${order.projectSlug}#order-manufacture`}
                          className="font-display text-xl font-semibold text-ink hover:text-link hover:underline"
                        >
                          {title}
                        </Link>
                        <span className="rounded-full border border-line bg-sheet px-2.5 py-0.5 text-xs font-semibold text-link">
                          {dispName}
                        </span>
                        <span className="rounded-full bg-mat/15 px-2.5 py-0.5 text-xs font-semibold text-link tabular-nums">
                          {done}/5
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-soft">
                        {order.config.process} · Qty {order.config.qty}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={lang === 'zh' ? '记录状态' : 'Record status'}
                        value={order.status}
                        onChange={(e) => updateTrackedOrder(order.id, { status: e.target.value as OrderStatus })}
                        className="field min-h-9 py-1.5 text-xs max-w-full w-auto"
                      >
                        {ORDER_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {STATUS_LABELS[lang][st]}
                          </option>
                        ))}
                      </select>
                      {!isPinned && order.status !== 'delivered' && (
                        <button
                          type="button"
                          onClick={() => setActiveOrderId(order.id)}
                          className="btn-line min-h-9 px-2.5 text-xs"
                        >
                          {lang === 'zh' ? '置顶指引条' : 'Pin Guide'}
                        </button>
                      )}
                      <a href={packHref} download className="btn-line min-h-9 px-2.5 text-xs">
                        .zip
                      </a>
                      <a href={order.targetUrl} target="_blank" rel="noopener noreferrer" className="btn-line min-h-9 px-2.5 text-xs">
                        {lang === 'zh' ? '去平台 ↗' : 'Open ↗'}
                      </a>
                      <button
                        type="button"
                        onClick={() => deleteTrackedOrder(order.id)}
                        className="inline-flex min-h-9 items-center rounded-md border border-line px-2.5 text-xs text-danger hover:border-danger"
                      >
                        {lang === 'zh' ? '删除' : 'Delete'}
                      </button>
                    </div>
                  </div>

                  {/* 5-step checkboxes */}
                  <div className="mt-3 grid gap-2 sm:grid-cols-5">
                    {STEP_SHORT[lang].map((label, idx) => (
                      <label
                        key={idx}
                        className="flex items-center gap-1.5 rounded border border-line bg-sheet px-2.5 py-1.5 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={order.stepsDone[idx]}
                          onChange={() => {
                            const nextSteps: [boolean, boolean, boolean, boolean, boolean] = [...order.stepsDone] as [
                              boolean,
                              boolean,
                              boolean,
                              boolean,
                              boolean,
                            ];
                            nextSteps[idx] = !nextSteps[idx];
                            updateTrackedOrder(order.id, { stepsDone: nextSteps });
                          }}
                          className="size-3.5 accent-[var(--c-mat)]"
                        />
                        <span className={order.stepsDone[idx] ? 'line-through text-soft' : 'text-ink'}>{label}</span>
                      </label>
                    ))}
                  </div>

                  {/* Editable fields */}
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-4">
                    <input
                      type="url"
                      value={order.quoteUrl}
                      onChange={(e) => updateTrackedOrder(order.id, { quoteUrl: e.target.value })}
                      placeholder={lang === 'zh' ? '报价单 / 众筹 / 上架链接 https://...' : 'Quote / Campaign / Listing URL https://...'}
                      className="field py-1.5 text-xs sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={order.quoteAmount}
                      onChange={(e) => updateTrackedOrder(order.id, { quoteAmount: e.target.value })}
                      placeholder={lang === 'zh' ? '报价或定价 (如 ¥199 / $49)' : 'Quote or Price (e.g. $49)'}
                      className="field py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={order.quoteLeadTime}
                      onChange={(e) => updateTrackedOrder(order.id, { quoteLeadTime: e.target.value })}
                      placeholder={lang === 'zh' ? '交期 / 排期' : 'Lead time / launch date'}
                      className="field py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={order.orderNotes}
                      onChange={(e) => updateTrackedOrder(order.id, { orderNotes: e.target.value })}
                      placeholder={lang === 'zh' ? 'DFM 反馈 / 审核备注 / 物流单号…' : 'DFM feedback, review status, notes…'}
                      className="field py-1.5 text-xs sm:col-span-4"
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* SECTION 4: CHROME COMPANION v2.0 + BOOKMARKLET + 5-STAGE ENCYCLOPEDIA */}
      {/* ===================================================================== */}
      <section id="companion" className="scroll-mt-16 rounded-xl border border-line bg-sheet p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl">
              {lang === 'zh'
                ? '4. Chrome 伴侣插件 v2.0、免安装 Bookmarklet 与五大环节避坑百科'
                : '4. Chrome Companion v2.0, Bookmarklet & 5-Stage Playbook'}
            </h2>
            <p className="mt-1 text-sm text-soft">
              {lang === 'zh'
                ? '开源 Manifest V3 扩展 v2.0：保持最小权限（storage + 明确白名单域名，绝无 <all_urls>），全面覆盖 41 个核验出口页面的 Shadow DOM 悬浮分步卡片。'
                : 'Open-source MV3 extension v2.0 with minimal storage permission + explicit allowlist (zero <all_urls>), rendering a Shadow DOM 5-step guide across all 41 verified outlets.'}
            </p>
          </div>
          <span
            data-testid="companion-status-badge"
            className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${
              companionDetected ? 'border-mat/45 bg-mat/15 text-link' : 'border-line bg-page text-soft'
            }`}
          >
            {companionDetected
              ? lang === 'zh'
                ? '● 已检测到伴侣插件 v2.0'
                : '● Companion Extension v2.0 Detected'
              : lang === 'zh'
                ? '○ 尚未检测到插件（可选安装）'
                : '○ Extension Not Detected (Optional)'}
          </span>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-lg border border-line bg-page/55 p-4">
            <h3 className="text-lg">
              {lang === 'zh' ? '方案 A：Chrome 伴侣插件 v2.0（MV3 开源包）' : 'Option A: Chrome Companion Extension v2.0 (MV3)'}
            </h3>
            <p className="mt-1 text-xs text-soft">
              {lang === 'zh'
                ? '覆盖 PCB / 3D 打印（拓竹）/ CNC / 众筹 / 电商 41 个核验域名，悬浮展示当前阶段徽章、5 步清单、一键复制纯单语文案、安全预填可见字段与高亮上传区。'
                : 'Covers all 41 verified domains with stage badge, interactive 5-step checklist, single-language brief copy, visible field pre-fill, and upload dropzone highlight.'}
            </p>
            <div className="mt-3">
              <a
                href="/api/companion/extension.zip"
                download="creative-guild-order-companion-mv3.zip"
                data-testid="download-companion-zip-btn"
                className="btn-solid text-sm"
              >
                {lang === 'zh' ? '下载伴侣插件 v2.0 (.zip)' : 'Download Companion v2.0 (.zip)'}
              </a>
            </div>
            <ol className="mt-3 space-y-1.5 text-xs text-ink">
              <li className="rounded border border-line bg-sheet p-2">
                <strong>1.</strong> {lang === 'zh' ? '解压下载的 creative-guild-order-companion-mv3.zip。' : 'Unzip creative-guild-order-companion-mv3.zip.'}
              </li>
              <li className="rounded border border-line bg-sheet p-2">
                <strong>2.</strong> {lang === 'zh' ? 'Chrome 打开 chrome://extensions 开启「开发者模式」。' : 'Open chrome://extensions and enable Developer mode.'}
              </li>
              <li className="rounded border border-line bg-sheet p-2">
                <strong>3.</strong> {lang === 'zh' ? '点击「加载已解压的扩展程序」选中目录，刷新本页即生效。' : 'Click Load unpacked, select the folder, and reload this page.'}
              </li>
            </ol>
          </div>

          <div className="rounded-lg border border-line bg-page/55 p-4">
            <h3 className="text-lg">
              {lang === 'zh' ? '方案 B：零安装 Bookmarklet v2.0 书签工具' : 'Option B: Zero-Install Bookmarklet v2.0'}
            </h3>
            <p className="mt-1 text-xs text-soft">
              {lang === 'zh'
                ? '将按钮拖至浏览器书签栏（或复制代码新建书签），在任意核验出口页面一键高亮文件上传区并将当前链接回传创客公会。'
                : 'Drag to your bookmarks bar or copy the snippet. Click on any verified outlet to highlight upload zones and log progress back.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <a
                ref={bookmarkletLinkRef}
                href="#companion"
                onClick={(e) => e.preventDefault()}
                draggable
                data-testid="bookmarklet-drag-link"
                className="btn-line border-dashed border-mat text-sm font-semibold text-link"
              >
                {lang === 'zh' ? '★ 创客公会全链路助手 v2（拖至书签栏）' : '★ Creative Guild Helper v2 (Drag to Bar)'}
              </a>
              <button
                type="button"
                data-testid="copy-bookmarklet-btn"
                onClick={copyBookmarklet}
                className="btn-line text-xs"
              >
                {bookmarkletCopied
                  ? lang === 'zh'
                    ? '已复制 Bookmarklet ✓'
                    : 'Copied ✓'
                  : lang === 'zh'
                    ? '复制书签脚本'
                    : 'Copy Script'}
              </button>
            </div>
            <div className="mt-4 rounded border border-line bg-sheet p-3 text-xs text-soft">
              <strong className="text-ink">{lang === 'zh' ? '零信任边界承诺' : 'Zero-Trust Guarantees'}</strong>
              <p className="mt-1">
                {lang === 'zh'
                  ? '绝不读取密码或 Cookie、绝不绕过 reCAPTCHA / DataDome、绝不自动点击最终付款/提交/发布按钮。'
                  : 'Never touches passwords or cookies, never bypasses CAPTCHAs, and never auto-clicks Checkout, Submit, or Publish.'}
              </p>
            </div>
          </div>
        </div>

        {/* 5-Stage Selection & Pitfall Encyclopedia */}
        <div id="guide" className="scroll-mt-16 rounded-lg border border-line bg-page/45 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
            <h3 className="text-xl">
              {lang === 'zh' ? '五大环节选型对比与避坑百科' : '5-Stage Outlet Selection & Pitfall Encyclopedia'}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {OUTLET_STAGES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setGuideTab(st)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                    guideTab === st ? 'border-mat bg-mat text-on-mat' : 'border-line bg-sheet text-ink'
                  }`}
                >
                  {lang === 'zh' ? STAGE_META[st].short_zh : STAGE_META[st].short_en}
                </button>
              ))}
            </div>
          </div>

          {guideTab === 'pcb' && (
            <div className="mt-4 grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '国内 vs 海外板厂选型' : 'China vs Global PCB Bureaus'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '国内收货首选「嘉立创国内站 + 立创商城」极速低价打板与基础库 SMT；海外直发选 JLCPCB / PCBWay / Seeed Fusion；美国免关税裸板选 OSH Park 紫板，欧盟免清关直传 .kicad_pcb 选 AISLER。'
                    : 'Use JLC China for domestic builds, JLCPCB/PCBWay/Seeed Fusion for global turnkey PCBA, OSH Park for US-domestic purple ENIG bare boards, and AISLER for native KiCad EU fabrication.'}
                </p>
              </div>
              <div className="rounded-lg border border-amber-600/35 bg-amber-500/8 p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '工程诚实门禁：先核 DRC 再投产' : 'Honesty Gate: Always Check DRC'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '仅带绿标「0-ERC/0-DRC 已验真」的项目可直接下单；标注「原型板待检」的项目务必先在嘉立创 EDA Pro 或 KiCad 检查封装、极性与阻抗后再按 5 片小样试产。'
                    : 'Only green "Fab Ready" projects are pre-verified for direct production; prototype boards include PROTOTYPE_WARNING.txt and must pass manual ERC/DRC inspection first.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? 'SMT 省钱技巧' : 'SMT Cost Optimization'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '优先替换立创基础库阻容降低换料费；单面贴片比双面省一倍治具费；复杂整机可在 PCBWay 将电路板与 3D/CNC 外壳同批拼单发运。'
                    : 'Prefer Basic library passives to avoid extended-part fees; keep SMT single-sided when possible; bundle PCBs with enclosures at PCBWay to save international freight.'}
                </p>
              </div>
            </div>
          )}

          {guideTab === 'print3d' && (
            <div className="mt-4 grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '拓竹 .3MF 拿来即打生态' : 'Bambu Lab .3MF Ecosystem'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '项目含 .3mf 时已预置摆盘、层高与 AMS 换色配置：直接用 Bambu Studio 发往 A1/P1S/X1C 打印，或同步发布至 MakerWorld 国内/国际站赚积分与海外自然流量。'
                    : 'Projects with .3mf profiles open directly in Bambu Studio with print orientation and AMS slots ready — ideal for instant desktop prints or MakerWorld CN/Global distribution.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '无打印机怎么选云打印' : 'Choosing Cloud Print Bureaus'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '国内首板验证选「嘉立创 3D」价格极低；需要喷油丝印、透明抛光或 20–100 套真空复模选「未来工场 WeNext」；海外本地交付省邮费选 Craftcloud 实时比价。'
                    : 'Use JLC3DP for ultra-low-cost resin/PA12 prototypes, WeNext for painted/vacuum-cast enclosures, and Craftcloud to compare local US/EU print bureaus automatically.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '材料与壁厚避坑' : 'Material & Wall-Thickness Tips'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '发热电子外壳避免纯 PLA（易软化），改用 PETG / ABS / PA12 尼龙；工业 SLA 光固化外壳最小壁厚建议 ≥1.2 mm，螺柱孔预留热熔螺母余量。'
                    : 'Avoid plain PLA around warm electronics (use PETG, ABS, or PA12 nylon); keep SLA resin walls >=1.2 mm and verify clearances for brass heat-set inserts.'}
                </p>
              </div>
            </div>
          )}

          {guideTab === 'cnc_mfg' && (
            <div className="mt-4 grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '美国三平台分工' : 'US Three-Platform Split'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? 'Xometry 1 分钟出即时价与自动 DFM（勿直接拖 ZIP，PDF 放 Notes/Drawing）；>$500 批量去 MFG.com 发多厂竞价（务必选 I\'m a Buyer）；特种认证或北美原厂走 Thomasnet。'
                    : 'Start on Xometry for instant pricing & DFM (extract ZIP first; put PDFs in Notes/Drawing); use MFG.com for competitive multi-shop bids; source certified US plants on Thomasnet.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '嘉立创 CNC 与 1688 柔性打样' : 'JLC CNC & 1688 Flexible OEM'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '精密铝/钢/POM 结构件国内打样首选嘉立创 CNC（上传 STEP 实体，非 STL 网格）；毛绒玩具与娃衣打样用 1688 动态找厂深链并附 DXF-AAMA/PLT 1:1 纸格。'
                    : 'Use JLC CNC with STEP solids for precision metal parts, and 1688 factory search with 1:1 DXF-AAMA/PLT patterns for plush sampling, molding, and OEM assembly.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '公差与省钱清单' : 'Tolerance Cost Guardrails'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '常规外壳用 ISO 2768-m（±0.125 mm）最具性价比，仅在轴承孔/齿轮轴距标注紧公差，避免全图盲目标 ±0.01 mm 导致报价翻倍。'
                    : 'Default to ISO 2768-m (+/-0.125 mm) globally and reserve tight tolerances strictly for bearing bores and mating shafts.'}
                </p>
              </div>
            </div>
          )}

          {guideTab === 'crowdfunding' && (
            <div className="mt-4 grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '海外众筹平台怎么选' : 'Choosing Global Crowdfunding'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '开源电子/开发板首选 Crowd Supply（带 Mouser 全球代发）；创意消费/3D/桌搭首选 Kickstarter 冲声量，结束后接 Indiegogo InDemand 续卖；高精致单品可加开日本 Makuake。'
                    : 'Open hardware shines on Crowd Supply (with Mouser fulfillment); broad creative/maker gadgets scale best on Kickstarter followed by Indiegogo InDemand; high-craft builds expand well to Makuake Japan.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '国内众筹：摩点 vs 小米有品' : 'China: Modian vs Xiaomi Youpin'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '个人/工作室原创毛绒、潮玩、极客桌搭首选摩点（门槛低、社区黏性强）；具备企业主体、3C/SRRC 认证规划与成熟供应链的智能家居硬件冲击小米有品众筹。'
                    : 'Modian fits indie plush, designer gadgets, and maker hardware; Xiaomi Youpin suits incorporated consumer electronics teams with compliance readiness.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '众筹定价公式防亏损' : 'Pricing Formula to Stay Profitable'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '早鸟价通常须 ≥ 2.5× 实际落地 BOM+组装成本，充分覆盖平台抽成（5–8%）、支付费、认证摊销、包装损耗与 3–5% 售后备机。'
                    : 'Price Super Early Bird >= 2.5x landed BOM + assembly to safely absorb platform fees (5-8%), payment fees, compliance testing, packaging, and 3-5% RMA spares.'}
                </p>
              </div>
            </div>
          )}

          {guideTab === 'retail' && (
            <div className="mt-4 grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '国内五大主流电商组合' : 'China 5-Channel Retail Mix'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '淘宝 C 店快速承接搜索词（套件+成品双 SKU）；京东打 3C 数码与品质溢价；小红书店铺主攻颜值桌搭与毛绒种草；抖音小店靠 30 秒互动短视频爆单；拼多多承接标准化走量配件。'
                    : 'Combine Taobao for search demand, JD for trusted 3C/hardware, Xiaohongshu for aesthetic lifestyle & plush, Douyin Shop for demo-video conversions, and Pinduoduo for high-volume utility parts.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '海外标品与开源硬件垂直站' : 'Global Retail & Open Hardware Stores'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '开源电子套件冷启动必上 Tindie + Lectronz（欧盟 VAT 自动处理）；定制 3D 打印/毛绒走 Etsy；标准化爆品铺 Amazon FBM→FBA 与 Walmart；配合 Shopify 沉淀品牌独立站私域。'
                    : 'Launch open-hardware kits on Tindie & Lectronz (EU VAT handled), custom prints/plush on Etsy, validated SKUs on Amazon/Walmart, and own your audience with Shopify DTC.'}
                </p>
              </div>
              <div className="rounded-lg border border-line bg-sheet p-3.5">
                <h4 className="font-semibold text-sm text-ink">{lang === 'zh' ? '零库存数字变现：Cults3D + Creem' : 'Zero-Inventory Digital: Cults3D & Creem'}</h4>
                <p className="mt-1.5 text-soft">
                  {lang === 'zh'
                    ? '不愿压货也可直接变现：3D 图纸包上架 Cults3D 全球自动收款；商业授权、完整工程包与联网伴侣服务通过 Creem（MoR 自动代缴全球税费，支持中国大陆个人 KYC 与支付宝提现）直接收款。'
                    : 'Monetize without inventory: sell STL/3MF model packs on Cults3D and commercial licenses, CAD bundles, or companion subscriptions globally via Creem (Merchant of Record).'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
