import fs from 'node:fs';
import path from 'node:path';
import { resolveAssetFile } from './assets.ts';
import {
  PLATFORMS,
  analyzeProjectManufacturing,
  buildEnglishRfqBrief,
  buildRfqPackDownloadUrl,
  buildVendorTargetUrl,
  isManufacturePlatform,
  sanitizeCadFilename,
  type ManufacturePlatformId,
  type ManufacturingConfig,
} from './manufacture.ts';
import {
  OUTLETS,
  STAGE_META,
  analyzeProjectOutlets,
  buildOutletBrief,
  buildOutletPackDownloadUrl,
  buildOutletTargetUrl,
  buildPcbPrototypeWarningText,
  resolveOutletPackedFilename,
  type OutletId,
  type OutletPackConfig,
} from './outlets.ts';
import type { Project } from './schema.ts';
import { siteUrl } from './site.ts';
import { buildZip, type ZipEntry } from './zip.ts';

/** Hard memory guard on the 1 GB production container (40 MB max total embedded payload). */
export const MAX_RFQ_PACK_BYTES = 40 * 1024 * 1024;
export const MAX_SINGLE_PACKED_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_MEDIA_PACK_BYTES = 15 * 1024 * 1024;
export const MAX_MEDIA_PACK_FILES = 8;

const ALLOWED_PUBLIC_EXTS = new Set([
  'stl',
  '3mf',
  'step',
  'stp',
  'dxf',
  'dwg',
  'plt',
  'glb',
  'gltf',
  'pdf',
  'zip',
  'csv',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'svg',
]);

/**
 * Escapes one cell according to RFC-4180 CSV rules.
 */
export function csvEscape(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

export function buildBomCsv(project: Project): string {
  const header = [
    'Item_EN',
    'Item_ZH',
    'Qty',
    'Unit',
    'Unit_Price_CNY',
    'Subtotal_CNY',
    'Designator',
    'Footprint',
    'SMT_Lib',
    'Side',
    'LCSC_Part',
    'Reference_URL',
  ];
  const rows: string[] = [header.join(',')];
  for (const item of project.bom) {
    const subtotal = Number((item.qty * item.unit_price).toFixed(2));
    rows.push(
      [
        item.name_en,
        item.name_zh,
        item.qty,
        item.unit,
        item.unit_price,
        subtotal,
        item.designator ?? '',
        item.footprint ?? '',
        item.smt_lib ?? '',
        item.side ?? '',
        item.lcsc ?? '',
        item.lcsc_url ?? item.url ?? '',
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  return `${rows.join('\r\n')}\r\n`;
}

/**
 * Resolves a project's local asset URL strictly inside either:
 * 1) `/assets/<kindDir>/<filename>` under the configured uploadDir (via resolveAssetFile), or
 * 2) `/<subdir>/<filename>` under `<publicDir>` (for bundled seed files).
 * Rejects any path traversal (`..`), symlinks, non-files, or disallowed extensions.
 */
export function resolveSafeProjectLocalFile(
  rawUrl: string,
  options?: { uploadBaseDir?: string; publicBaseDir?: string },
): { filePath: string; sizeBytes: number } | null {
  if (!rawUrl || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) return null;
  const cleanUrl = rawUrl.split('?')[0].split('#')[0];
  let decoded: string;
  try {
    decoded = decodeURIComponent(cleanUrl);
  } catch {
    return null;
  }
  if (decoded.includes('..') || decoded.includes('\\') || /[\x00-\x1f]/.test(decoded)) return null;

  let resolvedPath: string | null = null;
  if (decoded.startsWith('/assets/')) {
    const parts = decoded.slice('/assets/'.length).split('/');
    if (parts.length !== 2) return null;
    const found = resolveAssetFile(parts[0], parts[1], options?.uploadBaseDir);
    if (!found) return null;
    resolvedPath = found.filePath;
  } else {
    const publicRoot = path.resolve(options?.publicBaseDir ?? path.join(process.cwd(), 'public'));
    const rel = decoded.replace(/^\/+/, '');
    if (!rel) return null;
    const ext = rel.includes('.') ? rel.slice(rel.lastIndexOf('.') + 1).toLowerCase() : '';
    if (!ALLOWED_PUBLIC_EXTS.has(ext)) return null;
    const candidate = path.resolve(publicRoot, rel);
    if (!candidate.startsWith(publicRoot + path.sep)) return null;
    resolvedPath = candidate;
  }

  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(resolvedPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.isSymbolicLink()) return null;
  return { filePath: resolvedPath, sizeBytes: stat.size };
}

function buildHowToUploadGuide(
  project: Project,
  platform: ManufacturePlatformId,
  targetUrl: string,
  packedCadNames: string[],
  skippedOversized: Array<{ name: string; url: string; reason: string }>,
): string {
  const spec = PLATFORMS[platform];
  const lines: string[] = [
    `CREATIVE GUILD - MANUFACTURING ORDER GUIDE (${spec.displayName})`,
    `创客公会 - 制造下单与上传指引 (${spec.displayName})`,
    '========================================================================',
    `Project / 项目: ${project.title_en} (${project.title_zh})`,
    `Slug: ${project.slug}`,
    `Target Portal / 目标入口: ${targetUrl}`,
    `Buyer Login / 买家登录: ${spec.verifiedUrls.loginEntry}`,
    `Buyer Signup / 买家注册: ${spec.verifiedUrls.signup}`,
    '',
    '[ZERO-TRUST SECURITY / 零信任安全说明]',
    '- Always sign in with YOUR OWN browser session. Creative Guild never collects or stores passwords/cookies.',
    '- Never bypass CAPTCHA (reCAPTCHA on MFG signup / DataDome on Thomasnet). Complete human verification yourself.',
    '- Always review DFM, tolerances, billing, and shipping yourself before clicking Checkout / Submit RFQ.',
    '',
    '[PACKED CAD & MANUFACTURING FILES / 包内制造文件]',
    ...(packedCadNames.length > 0
      ? packedCadNames.map((n) => `  * ${n}`)
      : ['  * No local CAD binaries were embedded. Download native CAD from the GitHub link in RFQ_SPEC_*.txt.']),
    ...(skippedOversized.length > 0
      ? [
          '',
          '[SKIPPED DUE TO SIZE LIMIT / 超体积未打入文件]',
          ...skippedOversized.map((s) => `  * ${s.name}: ${s.reason} (${s.url})`),
        ]
      : []),
    '',
    `[ENGLISH WALKTHROUGH - ${spec.displayName}]`,
    ...spec.orderWalkthroughSteps_en.map((s, i) => `${i + 1}. ${s}`),
    '',
    `[中文分步指引 - ${spec.displayName}]`,
    ...spec.orderWalkthroughSteps_zh.map((s, i) => `${i + 1}. ${s}`),
    '',
    '[FILE UPLOAD NOTES / 上传避坑提示]',
    `- EN: ${spec.maxFileSizeHint_en}`,
    `- ZH: ${spec.maxFileSizeHint_zh}`,
    '',
  ];
  return lines.join('\n');
}

export function resolveEffectiveConfig(
  project: Project,
  overrides: {
    platform?: ManufacturePlatformId;
    process?: string;
    material?: string;
    finish?: string;
    tolerance?: string;
    qty?: number;
    leadTime?: string;
    notes?: string;
    thomasMode?: 'search' | 'instant_quote';
  },
): ManufacturingConfig {
  const analysis = analyzeProjectManufacturing(project);
  const d = analysis.defaultConfig;
  return {
    platform: overrides.platform ?? d.platform,
    process: overrides.process?.trim().slice(0, 140) || d.process,
    material: overrides.material?.trim().slice(0, 140) || d.material,
    finish: overrides.finish?.trim().slice(0, 140) || d.finish,
    tolerance: overrides.tolerance?.trim().slice(0, 140) || d.tolerance,
    qty: Number.isFinite(overrides.qty) && (overrides.qty ?? 0) >= 1 && (overrides.qty ?? 0) <= 100000
      ? Math.round(overrides.qty!)
      : d.qty,
    leadTime: overrides.leadTime?.trim().slice(0, 100) || d.leadTime,
    notes: overrides.notes?.trim().slice(0, 2000) || '',
    thomasMode: overrides.thomasMode === 'instant_quote' ? 'instant_quote' : 'search',
  };
}

export function buildRfqManifest(
  project: Project,
  config: ManufacturingConfig,
  options?: { uploadBaseDir?: string; publicBaseDir?: string; siteOrigin?: string; mfgPrivateRfqUrl?: string },
) {
  const origin = options?.siteOrigin || siteUrl();
  const analysis = analyzeProjectManufacturing(project);
  const platformSpec = PLATFORMS[config.platform];
  const targetUrl = buildVendorTargetUrl(config.platform, project, config, {
    mfgPrivateRfqUrl: options?.mfgPrivateRfqUrl,
  });
  const englishRfqBrief = buildEnglishRfqBrief(project, config, { siteOrigin: origin });

  const filesWithAvailability = analysis.files.map((file) => {
    const resolved = file.isLocalAsset
      ? resolveSafeProjectLocalFile(file.url, {
          uploadBaseDir: options?.uploadBaseDir,
          publicBaseDir: options?.publicBaseDir,
        })
      : null;
    return {
      ...file,
      localExists: Boolean(resolved),
      sizeBytes: resolved?.sizeBytes ?? null,
    };
  });

  return {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    project: {
      slug: project.slug,
      title_zh: project.title_zh,
      title_en: project.title_en,
      category: project.category,
      github_url: project.github_url,
      bomCount: project.bom.length,
    },
    platform: {
      id: platformSpec.id,
      displayName: platformSpec.displayName,
      verifiedUrls: platformSpec.verifiedUrls,
      supportedCadFormats: platformSpec.supportedCadFormats,
      maxFileSizeMb: platformSpec.maxFileSizeMb,
      domHints: platformSpec.domHints,
      captchaNote_zh: platformSpec.captchaNote_zh,
      captchaNote_en: platformSpec.captchaNote_en,
    },
    config,
    targetUrl,
    packDownloadUrl: buildRfqPackDownloadUrl(project.slug, config),
    analysis: {
      ...analysis,
      files: filesWithAvailability,
    },
    englishRfqBrief,
    walkthrough: {
      onboarding_zh: platformSpec.accountOnboardingSteps_zh,
      onboarding_en: platformSpec.accountOnboardingSteps_en,
      order_zh: platformSpec.orderWalkthroughSteps_zh,
      order_en: platformSpec.orderWalkthroughSteps_en,
    },
    zeroTrustNotice:
      'Creative Guild never stores third-party credentials or cookies, never bypasses CAPTCHA, and never auto-clicks checkout or RFQ submit buttons.',
  };
}

export function buildRfqPackZip(
  project: Project,
  config: ManufacturingConfig,
  options?: { uploadBaseDir?: string; publicBaseDir?: string; siteOrigin?: string; mfgPrivateRfqUrl?: string; maxPackBytes?: number },
): { zipBuffer: Buffer; filename: string; packedFiles: string[]; skippedFiles: Array<{ name: string; url: string; reason: string }> } {
  const origin = options?.siteOrigin || siteUrl();
  const maxBytes = options?.maxPackBytes ?? MAX_RFQ_PACK_BYTES;
  const analysis = analyzeProjectManufacturing(project);
  const targetUrl = buildVendorTargetUrl(config.platform, project, config, {
    mfgPrivateRfqUrl: options?.mfgPrivateRfqUrl,
  });
  const englishRfqBrief = buildEnglishRfqBrief(project, config, { siteOrigin: origin });
  const bomCsv = buildBomCsv(project);

  const entries: ZipEntry[] = [];
  const packedCadNames: string[] = [];
  const skippedFiles: Array<{ name: string; url: string; reason: string }> = [];
  let accumulatedBytes = 0;

  for (const file of analysis.files) {
    if (!file.isLocalAsset) continue;
    const resolved = resolveSafeProjectLocalFile(file.url, {
      uploadBaseDir: options?.uploadBaseDir,
      publicBaseDir: options?.publicBaseDir,
    });
    if (!resolved) continue;
    if (resolved.sizeBytes > MAX_SINGLE_PACKED_FILE_BYTES) {
      skippedFiles.push({
        name: file.sanitizedFilename,
        url: `${origin}${file.url}`,
        reason: `Exceeds single-file pack limit (${Math.round(resolved.sizeBytes / (1024 * 1024))} MB > ${Math.round(MAX_SINGLE_PACKED_FILE_BYTES / (1024 * 1024))} MB)`,
      });
      continue;
    }
    if (accumulatedBytes + resolved.sizeBytes > maxBytes) {
      skippedFiles.push({
        name: file.sanitizedFilename,
        url: `${origin}${file.url}`,
        reason: 'Exceeds total RFQ pack memory budget; download individually via URL',
      });
      continue;
    }
    const bytes = fs.readFileSync(resolved.filePath);
    accumulatedBytes += bytes.length;
    const entryPath = `cad/${sanitizeCadFilename(file.sanitizedFilename)}`;
    entries.push({ name: entryPath, data: bytes });
    packedCadNames.push(entryPath);
  }

  const specJson = {
    schema_version: '1.0.0',
    generated_at: new Date().toISOString(),
    project_slug: project.slug,
    project_title_en: project.title_en,
    category: project.category,
    github_url: project.github_url,
    guild_url: `${origin}/en/projects/${project.slug}`,
    platform: config.platform,
    platform_display_name: PLATFORMS[config.platform].displayName,
    target_url: targetUrl,
    config,
    english_rfq_brief: englishRfqBrief,
    packed_files: packedCadNames,
    skipped_files: skippedFiles,
    bom_items: project.bom.map((b) => ({
      name_en: b.name_en,
      qty: b.qty,
      unit: b.unit,
      designator: b.designator ?? null,
      footprint: b.footprint ?? null,
      lcsc: b.lcsc ?? null,
    })),
    dom_hints: PLATFORMS[config.platform].domHints,
    zero_trust_notice:
      'Use only within your own signed-in browser session. No credentials stored; no CAPTCHA bypassed; confirm checkout manually.',
  };

  const howToUpload = buildHowToUploadGuide(project, config.platform, targetUrl, packedCadNames, skippedFiles);

  entries.push(
    { name: 'BOM.csv', data: Buffer.from(bomCsv, 'utf8') },
    { name: `RFQ_SPEC_${config.platform}.txt`, data: Buffer.from(`${englishRfqBrief}\n`, 'utf8') },
    { name: `RFQ_SPEC_${config.platform}.json`, data: Buffer.from(`${JSON.stringify(specJson, null, 2)}\n`, 'utf8') },
    { name: 'HOW_TO_UPLOAD.txt', data: Buffer.from(howToUpload, 'utf8') },
  );

  const zipBuffer = buildZip(entries);
  const safeSlug = project.slug.replace(/[^a-z0-9-]/g, '') || 'project';
  const filename = `${safeSlug}-${config.platform}-rfq-pack.zip`;

  return {
    zipBuffer,
    filename,
    packedFiles: entries.map((e) => e.name),
    skippedFiles,
  };
}

// =========================================================================
// FULL-LIFECYCLE 5-STAGE × 41-OUTLET OVERVIEW, MANIFEST & ZIP PACKER
// =========================================================================

export function buildProjectOutletsOverview(
  project: Project,
  options?: { siteOrigin?: string; mfgPrivateRfqUrl?: string },
) {
  const origin = options?.siteOrigin || siteUrl();
  const analysis = analyzeProjectOutlets(project);
  return {
    schemaVersion: '2.0.0',
    generatedAt: new Date().toISOString(),
    project: {
      slug: project.slug,
      title_zh: project.title_zh,
      title_en: project.title_en,
      category: project.category,
      cost_estimate: project.cost_estimate,
      license: project.license,
      github_url: project.github_url,
      bomCount: project.bom.length,
    },
    analysis,
    stagesMeta: STAGE_META,
    outletCount: Object.keys(OUTLETS).length,
    packEndpoint: `${origin}/api/projects/${encodeURIComponent(project.slug)}/outlet-pack`,
    zeroTrustNotice:
      'Creative Guild never stores third-party credentials or cookies, never bypasses CAPTCHA, and never auto-clicks checkout, submit, or publish buttons.',
  };
}

type StageFileCandidate = { name: string; url: string; dir: string };

function selectStageFiles(project: Project, outletId: OutletId): StageFileCandidate[] {
  const spec = OUTLETS[outletId];
  const analysis = analyzeProjectOutlets(project);
  const mfg = analyzeProjectManufacturing(project);
  const seen = new Set<string>();
  const out: StageFileCandidate[] = [];
  const push = (name: string, url: string, dir: string) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ name, url, dir });
  };

  if (spec.stage === 'pcb') {
    for (const f of analysis.pcbGate.pcbFiles) {
      push(f.name, f.url, 'pcb');
    }
    for (const fab of project.engineering_spec?.pcb?.fab_files ?? []) {
      push(fab.name, fab.url, 'pcb');
    }
  } else if (spec.stage === 'print3d') {
    for (const f of analysis.print3dAssets.files) {
      push(f.name, f.url, 'models');
    }
  } else if (spec.stage === 'cnc_mfg') {
    for (const f of mfg.files) {
      push(f.sanitizedFilename, f.url, 'cad');
    }
    for (const f of analysis.cncMfgAssets.cadFiles) {
      push(f.name, f.url, 'cad');
    }
  } else if (spec.stage === 'crowdfunding' || spec.stage === 'retail') {
    if (outletId === 'cults3d') {
      for (const f of analysis.print3dAssets.files) {
        push(f.name, f.url, 'models');
      }
    }
    for (const imgUrl of analysis.visualAssets.imageUrls.slice(0, MAX_MEDIA_PACK_FILES)) {
      const base = imgUrl.split('/').pop() || 'visual.png';
      push(base, imgUrl, 'media');
    }
  }
  return out;
}

export function buildOutletManifest(
  project: Project,
  outletId: OutletId,
  config: Partial<OutletPackConfig> = {},
  options?: { uploadBaseDir?: string; publicBaseDir?: string; siteOrigin?: string; mfgPrivateRfqUrl?: string },
) {
  const outletSpec = OUTLETS[outletId];
  const origin = options?.siteOrigin || siteUrl();

  // Preserve 100% of R78 response fields for xometry | mfg | thomasnet
  if (isManufacturePlatform(outletId)) {
    const eff = resolveEffectiveConfig(project, {
      platform: outletId,
      process: config.process,
      material: config.material,
      finish: config.finish,
      tolerance: config.tolerance,
      qty: config.qty,
      leadTime: config.leadTime,
      notes: config.notes,
      thomasMode: config.thomasMode,
    });
    const legacy = buildRfqManifest(project, eff, options);
    return {
      ...legacy,
      stage: outletSpec.stage,
      briefLang: outletSpec.briefLang,
      outletBrief: legacy.englishRfqBrief,
      outlet: {
        id: outletSpec.id,
        stage: outletSpec.stage,
        region: outletSpec.region,
        briefLang: outletSpec.briefLang,
        displayName_zh: outletSpec.displayName_zh,
        displayName_en: outletSpec.displayName_en,
        tagline_zh: outletSpec.tagline_zh,
        tagline_en: outletSpec.tagline_en,
        verifiedUrls: outletSpec.verifiedUrls,
        supportedFormats: outletSpec.supportedFormats,
      },
    };
  }

  const analysis = analyzeProjectOutlets(project);
  const targetUrl = buildOutletTargetUrl(outletId, project, config, {
    mfgPrivateRfqUrl: options?.mfgPrivateRfqUrl,
  });
  const brief = buildOutletBrief(outletId, project, { ...config, outlet: outletId }, { siteOrigin: origin });
  const candidates = selectStageFiles(project, outletId);
  const filesWithAvailability = candidates.map((c) => {
    const isLocal = c.url.startsWith('/') && !c.url.startsWith('//');
    const resolved = isLocal
      ? resolveSafeProjectLocalFile(c.url, {
          uploadBaseDir: options?.uploadBaseDir,
          publicBaseDir: options?.publicBaseDir,
        })
      : null;
    return {
      name: c.name,
      sanitizedFilename: resolveOutletPackedFilename(
        c.name,
        c.url,
        resolved ? path.basename(resolved.filePath) : undefined,
      ),
      url: c.url,
      dir: c.dir,
      isLocalAsset: isLocal,
      localExists: Boolean(resolved),
      sizeBytes: resolved?.sizeBytes ?? null,
    };
  });

  return {
    schemaVersion: '2.0.0',
    generatedAt: new Date().toISOString(),
    stage: outletSpec.stage,
    briefLang: outletSpec.briefLang,
    project: {
      slug: project.slug,
      title_zh: project.title_zh,
      title_en: project.title_en,
      category: project.category,
      cost_estimate: project.cost_estimate,
      github_url: project.github_url,
      bomCount: project.bom.length,
    },
    platform: {
      id: outletSpec.id,
      displayName: outletSpec.briefLang === 'zh' ? outletSpec.displayName_zh : outletSpec.displayName_en,
      displayName_zh: outletSpec.displayName_zh,
      displayName_en: outletSpec.displayName_en,
      stage: outletSpec.stage,
      region: outletSpec.region,
      briefLang: outletSpec.briefLang,
      verifiedUrls: outletSpec.verifiedUrls,
      supportedFormats: outletSpec.supportedFormats,
      domHints: outletSpec.domHints,
      notes_zh: outletSpec.notes_zh,
      notes_en: outletSpec.notes_en,
    },
    outlet: {
      id: outletSpec.id,
      stage: outletSpec.stage,
      region: outletSpec.region,
      briefLang: outletSpec.briefLang,
      displayName_zh: outletSpec.displayName_zh,
      displayName_en: outletSpec.displayName_en,
      tagline_zh: outletSpec.tagline_zh,
      tagline_en: outletSpec.tagline_en,
      verifiedUrls: outletSpec.verifiedUrls,
      supportedFormats: outletSpec.supportedFormats,
    },
    config: { ...config, outlet: outletId },
    targetUrl,
    packDownloadUrl: buildOutletPackDownloadUrl(project.slug, outletId, config),
    pcbGate: analysis.pcbGate,
    pricing: analysis.pricing,
    files: filesWithAvailability,
    outletBrief: brief,
    ...(outletSpec.briefLang === 'en' ? { englishRfqBrief: brief } : {}),
    walkthrough: {
      steps_zh: outletSpec.steps_zh,
      steps_en: outletSpec.steps_en,
    },
    zeroTrustNotice:
      'Creative Guild never stores third-party credentials or cookies, never bypasses CAPTCHA, and never auto-clicks checkout, submit, or publish buttons.',
  };
}

export function buildOutletPackZip(
  project: Project,
  outletId: OutletId,
  config: Partial<OutletPackConfig> = {},
  options?: { uploadBaseDir?: string; publicBaseDir?: string; siteOrigin?: string; mfgPrivateRfqUrl?: string; maxPackBytes?: number },
): { zipBuffer: Buffer; filename: string; packedFiles: string[]; skippedFiles: Array<{ name: string; url: string; reason: string }> } {
  // 100% backward compatibility for R78 xometry | mfg | thomasnet ZIP layout
  if (isManufacturePlatform(outletId)) {
    const eff = resolveEffectiveConfig(project, {
      platform: outletId,
      process: config.process,
      material: config.material,
      finish: config.finish,
      tolerance: config.tolerance,
      qty: config.qty,
      leadTime: config.leadTime,
      notes: config.notes,
      thomasMode: config.thomasMode,
    });
    return buildRfqPackZip(project, eff, options);
  }

  const outletSpec = OUTLETS[outletId];
  const origin = options?.siteOrigin || siteUrl();
  const maxBytes = options?.maxPackBytes ?? MAX_RFQ_PACK_BYTES;
  const analysis = analyzeProjectOutlets(project);
  const targetUrl = buildOutletTargetUrl(outletId, project, config, {
    mfgPrivateRfqUrl: options?.mfgPrivateRfqUrl,
  });
  const brief = buildOutletBrief(outletId, project, { ...config, outlet: outletId }, { siteOrigin: origin });
  const bomCsv = buildBomCsv(project);

  const entries: ZipEntry[] = [];
  const packedAssets: string[] = [];
  const skippedFiles: Array<{ name: string; url: string; reason: string }> = [];
  let accumulatedBytes = 0;
  let mediaBytes = 0;
  let mediaCount = 0;
  const usedNames = new Set<string>();

  for (const cand of selectStageFiles(project, outletId)) {
    if (!cand.url.startsWith('/') || cand.url.startsWith('//')) continue;
    const resolved = resolveSafeProjectLocalFile(cand.url, {
      uploadBaseDir: options?.uploadBaseDir,
      publicBaseDir: options?.publicBaseDir,
    });
    if (!resolved) continue;

    if (cand.dir === 'media') {
      if (mediaCount >= MAX_MEDIA_PACK_FILES || mediaBytes + resolved.sizeBytes > MAX_MEDIA_PACK_BYTES) {
        skippedFiles.push({
          name: cand.name,
          url: `${origin}${cand.url}`,
          reason: 'Media pack cap reached; download high-res asset via URL',
        });
        continue;
      }
    }
    if (resolved.sizeBytes > MAX_SINGLE_PACKED_FILE_BYTES) {
      skippedFiles.push({
        name: cand.name,
        url: `${origin}${cand.url}`,
        reason: 'Exceeds single-file pack limit',
      });
      continue;
    }
    if (accumulatedBytes + resolved.sizeBytes > maxBytes) {
      skippedFiles.push({
        name: cand.name,
        url: `${origin}${cand.url}`,
        reason: 'Exceeds total pack memory budget',
      });
      continue;
    }

    const bytes = fs.readFileSync(resolved.filePath);
    accumulatedBytes += bytes.length;
    if (cand.dir === 'media') {
      mediaBytes += bytes.length;
      mediaCount += 1;
    }
    const clean = resolveOutletPackedFilename(cand.name, cand.url, path.basename(resolved.filePath));
    let entryPath = `${cand.dir}/${clean}`;
    let dup = 2;
    while (usedNames.has(entryPath)) {
      const dot = clean.lastIndexOf('.');
      const numbered = dot > 0 ? `${clean.slice(0, dot)}-${dup}${clean.slice(dot)}` : `${clean}-${dup}`;
      entryPath = `${cand.dir}/${numbered}`;
      dup += 1;
    }
    usedNames.add(entryPath);
    entries.push({ name: entryPath, data: bytes });
    packedAssets.push(entryPath);
  }

  // Stage-specific primary spec filename
  const stageTxtName =
    outletSpec.stage === 'pcb'
      ? `PCB_ORDER_SPEC_${outletId}.txt`
      : outletSpec.stage === 'print3d'
        ? `PRINT3D_SPEC_${outletId}.txt`
        : outletSpec.stage === 'cnc_mfg'
          ? `RFQ_SPEC_${outletId}.txt`
          : outletSpec.stage === 'crowdfunding'
            ? `CROWDFUNDING_KIT_${outletId}.txt`
            : `LISTING_KIT_${outletId}.txt`;

  const specJson = {
    schema_version: '2.0.0',
    generated_at: new Date().toISOString(),
    stage: outletSpec.stage,
    outlet: outletId,
    outlet_display_name: outletSpec.briefLang === 'zh' ? outletSpec.displayName_zh : outletSpec.displayName_en,
    region: outletSpec.region,
    brief_lang: outletSpec.briefLang,
    project_slug: project.slug,
    project_title: outletSpec.briefLang === 'zh' ? project.title_zh : project.title_en,
    category: project.category,
    github_url: project.github_url,
    guild_url: `${origin}/${outletSpec.briefLang}/projects/${project.slug}`,
    target_url: targetUrl,
    pcb_fab_ready: outletSpec.stage === 'pcb' ? analysis.pcbGate.fabReady : undefined,
    pricing_reference: analysis.pricing,
    packed_files: packedAssets,
    skipped_files: skippedFiles,
    steps: outletSpec.briefLang === 'zh' ? outletSpec.steps_zh : outletSpec.steps_en,
    brief,
    zero_trust_notice:
      outletSpec.briefLang === 'zh'
        ? '仅在您本人已登录的浏览器会话中使用，绝不存储密码或 Cookie，绝不绕过验证码，最终提交或付款请由您本人手动确认。'
        : 'Use only within your own signed-in browser session. No credentials stored; no CAPTCHA bypassed; confirm checkout or publishing manually.',
  };

  entries.push(
    { name: 'BOM.csv', data: Buffer.from(bomCsv, 'utf8') },
    { name: stageTxtName, data: Buffer.from(`${brief}\n`, 'utf8') },
    { name: `OUTLET_SPEC_${outletId}.txt`, data: Buffer.from(`${brief}\n`, 'utf8') },
    { name: `OUTLET_SPEC_${outletId}.json`, data: Buffer.from(`${JSON.stringify(specJson, null, 2)}\n`, 'utf8') },
  );

  // [P27] PCB Engineering Honesty Gate: always attach PROTOTYPE_WARNING.txt if fab_ready !== true
  if (outletSpec.stage === 'pcb' && !analysis.pcbGate.fabReady) {
    const warningText = buildPcbPrototypeWarningText(project, outletSpec.briefLang);
    entries.push({ name: 'PROTOTYPE_WARNING.txt', data: Buffer.from(`${warningText}\n`, 'utf8') });
  }

  const zipBuffer = buildZip(entries);
  const safeSlug = project.slug.replace(/[^a-z0-9-]/g, '') || 'project';
  const filename = `${safeSlug}-${outletId}-outlet-pack.zip`;

  return {
    zipBuffer,
    filename,
    packedFiles: entries.map((e) => e.name),
    skippedFiles,
  };
}
