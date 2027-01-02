import type { EngineeringSpec } from './engineering.ts';
import {
  DEFAULT_ACCOUNT_PREFS,
  PLATFORMS,
  analyzeProjectManufacturing,
  buildEnglishRfqBrief,
  buildVendorTargetUrl,
  isManufacturePlatform,
  sanitizeCadFilename,
  sanitizeExternalHttpsUrl,
  sanitizeMfgPrivateRfqUrl,
  toPureEnglishText,
  type AccountPreferences,
  type AccountReadyState,
  type ManufacturePlatformId,
  type ManufacturingConfig,
  type ManufacturingProjectInput,
} from './manufacture.ts';
import type { Category, PhaseKey } from './taxonomy.ts';

export const OUTLET_STAGES = ['pcb', 'print3d', 'cnc_mfg', 'crowdfunding', 'retail'] as const;
export type OutletStage = (typeof OUTLET_STAGES)[number];

export const OUTLET_REGIONS = ['cn', 'us', 'eu', 'jp', 'global'] as const;
export type OutletRegion = (typeof OUTLET_REGIONS)[number];

export type OutletBriefLang = 'zh' | 'en';

export const OUTLET_IDS = [
  // Stage 1: PCB / PCBA (8)
  'jlc_cn',
  'jlcpcb',
  'pcbway',
  'seeed_fusion',
  'oshpark',
  'nextpcb',
  'aisler',
  'elecrow',
  // Stage 2: 3D Printing & Communities (8)
  'bambu_cn',
  'bambu_global',
  'jlc3dp_cn',
  'jlc3dp_global',
  'wenext',
  'craftcloud',
  'pcbway_3d',
  'printables',
  // Stage 3: CNC / Sheet Metal / Plush & Industrial Mfg (5)
  'xometry',
  'mfg',
  'thomasnet',
  'jlc_cnc',
  'alibaba_1688',
  // Stage 4: Crowdfunding (7)
  'kickstarter',
  'indiegogo',
  'crowdsupply',
  'backerkit',
  'modian',
  'xiaomiyoupin',
  'makuake',
  // Stage 5: Retail & Digital Assets (13)
  'taobao',
  'jd',
  'pinduoduo',
  'xiaohongshu',
  'douyin_shop',
  'amazon',
  'walmart',
  'etsy',
  'shopify',
  'tindie',
  'lectronz',
  'cults3d',
  'creem',
] as const;

export type OutletId = (typeof OUTLET_IDS)[number];

export type OutletDomHints = {
  title?: string;
  description?: string;
  qty?: string;
  fileInput?: string;
  dropzone?: string;
};

export type OutletSpec = {
  id: OutletId;
  stage: OutletStage;
  region: OutletRegion;
  briefLang: OutletBriefLang;
  displayName_zh: string;
  displayName_en: string;
  tagline_zh: string;
  tagline_en: string;
  verifiedUrls: {
    primary: string;
    home: string;
    login?: string;
    signup?: string;
    help?: string;
    secondary?: string;
    secondaryLabel_zh?: string;
    secondaryLabel_en?: string;
    tertiary?: string;
    tertiaryLabel_zh?: string;
    tertiaryLabel_en?: string;
  };
  supportedFormats: readonly string[];
  bestForCategories: readonly Category[];
  steps_zh: readonly [string, string, string, string, string];
  steps_en: readonly [string, string, string, string, string];
  domHints: OutletDomHints;
  notes_zh: string;
  notes_en: string;
};

export type StageMeta = {
  id: OutletStage;
  label_zh: string;
  label_en: string;
  short_zh: string;
  short_en: string;
  desc_zh: string;
  desc_en: string;
};

export const STAGE_META: Record<OutletStage, StageMeta> = {
  pcb: {
    id: 'pcb',
    label_zh: 'PCB 打板 / SMT',
    label_en: 'PCB / PCBA Fab',
    short_zh: 'PCB打板',
    short_en: 'PCB Fab',
    desc_zh: '在线上传 Gerber / KiCad / BOM / CPL 完成制板与贴片组装（内置工程诚实门禁）。',
    desc_en: 'Order bare PCBs and turnkey SMT assembly from Gerber, KiCad, BOM, and CPL files with fab-readiness guardrails.',
  },
  print3d: {
    id: 'print3d',
    label_zh: '3D 打印 · 拓竹生态',
    label_en: '3D Print · Bambu',
    short_zh: '3D打印',
    short_en: '3D Print',
    desc_zh: '拓竹 MakerWorld / Bambu Studio 一键自印与国内外工业级 SLA/SLS/MJF/金属云打印。',
    desc_en: 'Bambu Lab MakerWorld & Bambu Studio one-click printing plus global SLA/SLS/MJF/metal cloud print bureaus.',
  },
  cnc_mfg: {
    id: 'cnc_mfg',
    label_zh: 'CNC · 钣金 · 柔性打样',
    label_en: 'CNC · Sheet · OEM',
    short_zh: 'CNC制造',
    short_en: 'CNC/OEM',
    desc_zh: '美国三大制造平台（Xometry / MFG / Thomasnet）、嘉立创 CNC 与 1688 柔性打样源头厂。',
    desc_en: 'US instant quoting & factory RFQs (Xometry, MFG.com, Thomasnet) plus JLCCNC and 1688 flexible OEM factories.',
  },
  crowdfunding: {
    id: 'crowdfunding',
    label_zh: '项目整体众筹',
    label_en: 'Crowdfunding',
    short_zh: '众筹',
    short_en: 'Crowdfund',
    desc_zh: '国内外主流硬件、潮玩与创意众筹平台：一键打包众筹故事大纲、档位定价与视觉素材包。',
    desc_en: 'Global and domestic hardware/maker crowdfunding outlets with pre-built campaign outline, reward tiers, and media kit.',
  },
  retail: {
    id: 'retail',
    label_zh: '国内外电商 · 数字上架',
    label_en: 'Retail & Digital',
    short_zh: '电商上架',
    short_en: 'Retail',
    desc_zh: '覆盖国内主流电商、海外标品与极客硬件商城、以及 3D 模型与商业授权零库存数字变现。',
    desc_en: 'Domestic & global e-commerce marketplaces, open-hardware stores, and zero-inventory digital file / license sales.',
  },
};

const DEFAULT_DOM_HINTS: OutletDomHints = {
  title: 'input[name*="title" i], input[name*="name" i], input[placeholder*="title" i], input[placeholder*="标题" i]',
  description: 'textarea[name*="desc" i], textarea[name*="note" i], textarea[name*="detail" i], textarea',
  qty: 'input[type="number"][name*="qty" i], input[name*="quantity" i], input[type="number"]',
  fileInput: 'input[type="file"]',
  dropzone: '[class*="dropzone" i], [class*="upload" i]',
};

export const OUTLETS: Record<OutletId, OutletSpec> = {
  // =========================================================================
  // STAGE 1: PCB / PCBA (8)
  // =========================================================================
  jlc_cn: {
    id: 'jlc_cn',
    stage: 'pcb',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '嘉立创国内站 PCB / SMT',
    displayName_en: 'JLC China PCB / SMT',
    tagline_zh: '国内高性价比打板 + 嘉立创 EDA Pro 与立创商城一站式 BOM 贴片',
    tagline_en: 'China fast-turn PCB & turnkey SMT tightly integrated with EasyEDA Pro and LCSC.',
    verifiedUrls: {
      primary: 'https://www.jlc.com/',
      home: 'https://www.jlc.com/',
      login: 'https://www.jlc.com/',
      help: 'https://www.jlc.com/',
      secondary: 'https://www.szlcsc.com/',
      secondaryLabel_zh: '立创商城配单',
      secondaryLabel_en: 'LCSC Parts',
      tertiary: 'https://pro.lceda.cn/',
      tertiaryLabel_zh: '嘉立创 EDA Pro',
      tertiaryLabel_en: 'EasyEDA Pro',
    },
    supportedFormats: ['Gerber ZIP', 'EPRO', 'BOM CSV', 'CPL CSV', 'DXF'],
    bestForCategories: ['electronics', 'hybrid', 'online-service'],
    steps_zh: [
      '确认浏览器已登录本人嘉立创国内站账号（如需先改板，点击进入嘉立创 EDA Pro 核对 DRC）。',
      '解压下载的打板包，先核对是否存在原型板告警，再将 Gerber ZIP 拖入嘉立创在线计价上传区。',
      '按规格书确认板厚（如 1.6mm）、层数、沉金/喷锡工艺与免费打样券或贴片数量。',
      '如需 SMT 贴片，勾选「需要 SMT 贴片」并上传 BOM.csv 与坐标文件，核对立创基础库/扩展库料号与元件方向。',
      '本人核对收货地址、交期与费用明细后确认下单，并将订单/报价链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to your JLC China account (or open EasyEDA Pro first to inspect DRC/ERC if needed).',
      'Extract the pack, check for any prototype warning, and upload the Gerber ZIP to JLC online quote.',
      'Confirm layer count, thickness, copper weight, surface finish, and target quantity.',
      'For SMT assembly, upload BOM.csv and CPL placement files and inspect part rotation and LCSC stock.',
      'Review shipping and pricing yourself before checkout, then log your order link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '国内创客首选：支持免费/低价小批量打样与立创商城直连 SMT 贴片；1–2 层与 4 层常规板交期极快。',
    notes_en: 'Top domestic China PCB/SMT bureau with tight EasyEDA Pro and LCSC parts integration.',
  },
  jlcpcb: {
    id: 'jlcpcb',
    stage: 'pcb',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'JLCPCB 嘉立创国际站',
    displayName_en: 'JLCPCB Global',
    tagline_zh: '全球包邮高性价比 PCB + PCBA，支持海外直发与英文 DFM 报告',
    tagline_en: 'Global low-cost PCB & PCBA prototyping with instant online quote and worldwide shipping.',
    verifiedUrls: {
      primary: 'https://cart.jlcpcb.com/quote',
      home: 'https://jlcpcb.com/',
      login: 'https://jlcpcb.com/',
      help: 'https://jlcpcb.com/help',
    },
    supportedFormats: ['Gerber ZIP', 'BOM CSV', 'CPL CSV'],
    bestForCategories: ['electronics', 'hybrid', 'online-service'],
    steps_zh: [
      '登录您的 JLCPCB 国际站账号，进入 Instant Quote 页面。',
      '上传解压后的 Gerber ZIP（确认无原型告警后再投产），等待在线 Gerber 预览核验层叠。',
      '核对层数、阻抗控制、板厚、ENIG/HASL 工艺与数量，复制纯英文 PCB 规格备注。',
      '如需 PCBA 贴片，开启 PCB Assembly 并上传 BOM.csv 与 CPL，检查缺料与极性预览。',
      '本人核对国际运费与关税选项后确认付款，并将报价/订单链接回填追踪台。',
    ],
    steps_en: [
      'Sign in to your own JLCPCB account and open the Instant Quote page.',
      'Upload the extracted Gerber ZIP (verify fab-ready status first) and inspect the Gerber viewer.',
      'Confirm layer stackup, thickness, copper weight, surface finish, and quantity; paste the pure English spec notes.',
      'For turnkey PCBA, toggle PCB Assembly, upload BOM.csv and CPL, and verify component polarity in 3D preview.',
      'Confirm shipping/customs and checkout manually, then log your quote URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '海外发货首选：价格透明、基础库贴片费用低，支持 DHL/FedEx/全球专线直达欧美。',
    notes_en: 'Best value for global shipping; Basic library SMT parts minimize setup fees.',
  },
  pcbway: {
    id: 'pcbway',
    stage: 'pcb',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'PCBWay 捷多邦国际站',
    displayName_en: 'PCBWay',
    tagline_zh: '支持特殊板材、软硬结合板、CNC/3D 外壳与 PCBA 拼单发货',
    tagline_en: 'Quick-turn PCB, flex/rigid-flex, turnkey PCBA, plus combined shipping with 3D/CNC enclosures.',
    verifiedUrls: {
      primary: 'https://www.pcbway.com/orderonline.aspx',
      home: 'https://www.pcbway.com/',
      login: 'https://www.pcbway.com/',
      help: 'https://www.pcbway.com/helpcenter/',
    },
    supportedFormats: ['Gerber ZIP', 'KiCad PCB', 'BOM CSV', 'CPL CSV'],
    bestForCategories: ['electronics', 'hybrid'],
    steps_zh: [
      '登录您的 PCBWay 账号，进入 PCB Instant Quote 在线计价页。',
      '填写板框尺寸、层数、数量与工艺参数，或直接点 Quick-order 上传 Gerber ZIP。',
      '复制粘贴纯英文 PCB 工程说明；如需贴片勾选 Assembly Service 并附 BOM.csv。',
      '等待 PCBWay 工程师人工审单通过并确认最终运费与拼单选项（可同批加购 3D/CNC 外壳）。',
      '本人核对账单后确认付款，并将订单链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to your PCBWay account and open PCB Instant Quote.',
      'Upload the extracted Gerber ZIP (or KiCad file) and verify board dimensions and layer count.',
      'Paste the pure English PCB spec notes; enable Assembly Service and attach BOM.csv for turnkey PCBA.',
      'Wait for PCBWay engineer review and optionally combine with 3D printing or CNC enclosure orders.',
      'Confirm billing and checkout yourself, then log the quote/order URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合特种工艺（如彩印丝印、软板、厚铜）以及需要电路板与外壳同批发货的综合项目。',
    notes_en: 'Great for specialty stackups, custom solder-mask colors, and consolidating PCB + enclosure orders.',
  },
  seeed_fusion: {
    id: 'seeed_fusion',
    stage: 'pcb',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Seeed Fusion 矽递开源硬件 PCBA',
    displayName_en: 'Seeed Fusion PCBA',
    tagline_zh: '专注开源硬件与小批量 OEM，内置 OPL 开源器件库与联合发售通道',
    tagline_en: 'Open-source hardware specialist for PCB/PCBA, OPL parts library, and low-volume OEM.',
    verifiedUrls: {
      primary: 'https://www.seeedstudio.com/fusion.html',
      home: 'https://www.seeedstudio.com/fusion.html',
      help: 'https://www.seeedstudio.com/fusion.html',
    },
    supportedFormats: ['Gerber ZIP', 'BOM CSV', 'CPL CSV'],
    bestForCategories: ['electronics', 'hybrid', 'online-service'],
    steps_zh: [
      '登录您的 Seeed Studio 账号，进入 Seeed Fusion PCB / PCBA 计价页。',
      '上传解压后的 Gerber ZIP，核对在线预览层叠与钻孔文件。',
      '若做 PCBA 组装，上传 BOM.csv 并优先匹配 Seeed OPL 现货库缩短交期。',
      '在备注栏粘贴纯英文技术说明（含测试治具与烧录需求），核对人工报价与交期。',
      '本人核对明细后完成下单，并将订单编号回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to your Seeed Studio account and open Seeed Fusion PCB/PCBA.',
      'Upload your extracted Gerber ZIP and check the layer preview.',
      'Attach BOM.csv and match parts against the Seeed OPL library for faster lead times.',
      'Paste the pure English engineering notes (including firmware flashing/testing notes) and review DFM.',
      'Complete checkout manually and log your order link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '对开源硬件极度友好，支持小批量烧录测试以及与 Seeed Bazaar 渠道联合推广。',
    notes_en: 'Open-hardware friendly with optional functional testing, firmware flashing, and Seeed co-selling.',
  },
  oshpark: {
    id: 'oshpark',
    stage: 'pcb',
    region: 'us',
    briefLang: 'en',
    displayName_zh: 'OSH Park 美区紫板制造',
    displayName_en: 'OSH Park (US)',
    tagline_zh: '美国本土制造标志性紫板 ENIG 沉金，支持直传 .kicad_pcb 与 Gerber',
    tagline_en: 'US-fabricated purple ENIG boards; accepts native .kicad_pcb or Gerber ZIP directly.',
    verifiedUrls: {
      primary: 'https://oshpark.com/',
      home: 'https://oshpark.com/',
      help: 'https://docs.oshpark.com/',
    },
    supportedFormats: ['KiCad PCB (.kicad_pcb)', 'Gerber ZIP', 'Eagle BRD'],
    bestForCategories: ['electronics', 'hybrid'],
    steps_zh: [
      '登录您的 OSH Park 账号（美国本土制造，免国际报关）。',
      '直接拖入 .kicad_pcb 或 Gerber ZIP，等待系统自动渲染正反面紫板预览图。',
      '逐层核对 Top/Bottom 铜层、阻焊开窗与丝印，确认无短路或漏边。',
      '选择 2 层/4 层/After Dark 工艺与 3 片倍数数量，按需填写纯英文项目名称。',
      '本人核对美国本土收件地址后确认付款，并将项目链接回填追踪台。',
    ],
    steps_en: [
      'Sign in to your OSH Park account for US-domestic bare PCB fabrication.',
      'Drag your native .kicad_pcb or extracted Gerber ZIP onto the uploader.',
      'Inspect every rendered copper, mask, silkscreen, and outline preview carefully.',
      'Choose 2-layer, 4-layer, or After Dark service in multiples of 3 boards with English project notes.',
      'Verify US shipping and confirm checkout manually, then log your board URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '美国创客极简裸板打样首选，全系 ENIG 沉金工艺，按面积计价且美国包邮。',
    notes_en: 'Fast US-made bare PCBs with ENIG finish included; ideal for small-area prototypes.',
  },
  nextpcb: {
    id: 'nextpcb',
    stage: 'pcb',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'NextPCB 华秋国际站 HQDFM',
    displayName_en: 'NextPCB (HQDFM)',
    tagline_zh: '华秋国际站高多层 PCB / PCBA，配套免费 HQDFM 可制造性检查',
    tagline_en: 'Turnkey PCB & PCBA fabrication backed by HQDFM manufacturability checks and global delivery.',
    verifiedUrls: {
      primary: 'https://www.nextpcb.com/pcb-quote',
      home: 'https://www.nextpcb.com/',
      help: 'https://www.nextpcb.com/help',
    },
    supportedFormats: ['Gerber ZIP', 'BOM CSV', 'CPL CSV'],
    bestForCategories: ['electronics', 'hybrid'],
    steps_zh: [
      '登录您的 NextPCB 账号并打开 PCB Instant Quote 页面。',
      '上传解压后的 Gerber ZIP，利用在线 HQDFM 检查线宽/线距与过孔风险。',
      '核对层数、阻抗、表面工艺与数量，粘贴纯英文 PCB 工程规格说明。',
      '如需 PCBA 贴片，切至 PCBA 标签上传 BOM.csv 并确认元器件替代审核。',
      '本人核对最终报价与运费后确认付款，并将订单链接回填追踪台。',
    ],
    steps_en: [
      'Sign in to your NextPCB account and open the PCB Quote calculator.',
      'Upload the extracted Gerber ZIP and review automated HQDFM clearance and via checks.',
      'Confirm layer count, impedance control, finish, and quantity with the pure English spec notes.',
      'Upload BOM.csv and CPL if ordering turnkey PCBA and approve component sourcing.',
      'Review totals and complete checkout yourself, then log your quote URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合 4–8 层中复杂板卡，HQDFM 审单细致，支持小批量 PCBA 与全球快递。',
    notes_en: 'Strong for 4-8 layer boards with thorough HQDFM review and competitive turnkey PCBA.',
  },
  aisler: {
    id: 'aisler',
    stage: 'pcb',
    region: 'eu',
    briefLang: 'en',
    displayName_zh: 'AISLER 欧洲本土制造',
    displayName_en: 'AISLER (EU)',
    tagline_zh: '德国/欧洲本土制造，支持直传 .kicad_pcb，免欧盟进口关税',
    tagline_en: 'European PCB & assembly fab accepting native .kicad_pcb directly with EU-domestic shipping.',
    verifiedUrls: {
      primary: 'https://aisler.net/',
      home: 'https://aisler.net/',
      help: 'https://aisler.net/help',
    },
    supportedFormats: ['KiCad PCB (.kicad_pcb)', 'Gerber ZIP', 'BOM CSV'],
    bestForCategories: ['electronics', 'hybrid'],
    steps_zh: [
      '登录您的 AISLER 账号，点击新建项目并上传 .kicad_pcb 或 Gerber ZIP。',
      '在 AISLER 3D/2D 渲染器中核对所有焊盘、钻孔与板框尺寸。',
      '按需选择裸板（Beautiful Boards）或钢网/小批量贴片组装并上传 BOM。',
      '粘贴纯英文工程备注，核对欧盟境内快递交期与增值税明细。',
      '本人确认下单付款后，将项目链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to your AISLER account and upload a native .kicad_pcb or extracted Gerber ZIP.',
      'Inspect the rendered top/bottom board views and drill hits in the AISLER viewer.',
      'Choose bare boards, stencil, or turnkey assembly and upload BOM.csv if assembling.',
      'Add pure English build notes and review EU-local delivery tiers and VAT.',
      'Confirm payment manually and log your AISLER project URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '欧盟创客首选：德国/荷兰产线直发，无清关等待，KiCad 工程上传极度丝滑。',
    notes_en: 'Best choice for European makers: fast EU-local shipping, no customs delays, native KiCad support.',
  },
  elecrow: {
    id: 'elecrow',
    stage: 'pcb',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Elecrow 开源硬件打板与代工',
    displayName_en: 'Elecrow PCB & Partner Seller',
    tagline_zh: '一站式 PCB/PCBA + 亚克力/外壳加工，且支持开源硬件寄售合作',
    tagline_en: 'Maker-focused PCB/PCBA, acrylic/enclosure fab, and Partner Seller fulfillment for open hardware.',
    verifiedUrls: {
      primary: 'https://www.elecrow.com/pcb-manufacturing.html',
      home: 'https://www.elecrow.com/',
      help: 'https://www.elecrow.com/pcb-manufacturing.html',
    },
    supportedFormats: ['Gerber ZIP', 'BOM CSV', 'CPL CSV', 'DXF'],
    bestForCategories: ['electronics', 'hybrid'],
    steps_zh: [
      '登录您的 Elecrow 账号，进入 PCB Manufacturing 计价页面。',
      '上传解压后的 Gerber ZIP，配置板框、层数、板厚与颜色参数。',
      '如需贴片或配套亚克力/3D 外壳，勾选 Assembly 并上传 BOM.csv 与纯英文规格书。',
      '审单通过后核对运费与批量阶梯价（如需后期代售可同步了解 Partner Seller 计划）。',
      '本人核对付款信息确认下单，并将订单链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to your Elecrow account and open the PCB Manufacturing quote page.',
      'Upload the extracted Gerber ZIP and set dimensions, layer count, thickness, and finish.',
      'Enable PCBA assembly with BOM.csv and paste the pure English spec notes if ordering assembled units.',
      'Review engineer feedback and shipping tiers (or explore Partner Seller if launching a kit).',
      'Confirm checkout manually and log your order link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '特别适合 ESP32/开发板/开源套件：打板后可直接衔接 Elecrow 商城寄售与全球履约。',
    notes_en: 'Well-suited for ESP32 kits and maker boards; bridges prototyping with Partner Seller fulfillment.',
  },

  // =========================================================================
  // STAGE 2: 3D PRINTING & COMMUNITIES (8)
  // =========================================================================
  bambu_cn: {
    id: 'bambu_cn',
    stage: 'print3d',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '拓竹 MakerWorld 国内站 + Bambu Studio',
    displayName_en: 'Bambu MakerWorld CN + Bambu Studio',
    tagline_zh: '有 .3mf 拿来即打！一键导入 Bambu Studio / AMS 多色打印或发布赚积分',
    tagline_en: 'China Bambu Lab MakerWorld & Bambu Studio — ready-to-print .3mf profiles and AMS multi-color.',
    verifiedUrls: {
      primary: 'https://makerworld.com.cn/zh',
      home: 'https://makerworld.com.cn/zh',
      secondary: 'https://bambulab.com/zh-cn/download/studio',
      secondaryLabel_zh: '下载 Bambu Studio',
      secondaryLabel_en: 'Bambu Studio',
      help: 'https://makerworld.com.cn/zh',
    },
    supportedFormats: ['3MF (推荐/含打印配置)', 'STL', 'STEP'],
    bestForCategories: ['3d-print', 'mechanical', 'hybrid', 'electronics'],
    steps_zh: [
      '下载并解压 3D 打印包，优先取出 .3mf（含摆盘/支撑预设）或 .stl / .step 文件。',
      '本地自印：双击用 Bambu Studio 打开，选择机型（A1 / P1S / X1C / H2D）与耗材（PLA/PETG）一键切片直发打印机。',
      '云端分享/变现：在浏览器登录本人拓竹 MakerWorld 国内站账号，点击上传模型并附上 .3mf 打印配置与高清成品图。',
      '粘贴自动生成的纯中文打印规格与耗材说明，核对开源协议（MIT/CC）与支撑/层高提示。',
      '本人确认切片预览无悬垂碰撞后启动打印或点击发布，并将链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Download and extract the 3D print pack; prefer .3mf (print-profile ready) or .stl/.step.',
      'For local printing, open in Bambu Studio, pick your printer (A1/P1S/X1C) and filament, slice, and print.',
      'For MakerWorld CN publishing, sign in to your own account and upload the .3mf print profile and photos.',
      'Paste the generated Chinese print guide and double-check layer height, walls, and support tips.',
      'Confirm slice preview or publish manually, then log your MakerWorld link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '拓竹生态首选：拥有 Bambu A1/P1/X1 打印机可直接用 .3mf 零调参开打，上传 MakerWorld 还可获得积分兑换耗材。',
    notes_en: 'Flagship China desktop 3D printing ecosystem with native .3mf profiles and Bambu Studio AMS workflow.',
  },
  bambu_global: {
    id: 'bambu_global',
    stage: 'print3d',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Bambu Lab MakerWorld 国际站',
    displayName_en: 'Bambu Lab MakerWorld Global',
    tagline_zh: '全球最大拓竹 3MF 打印社区，一键云切片 / Bambu Handy 手机直打',
    tagline_en: 'Global Bambu Lab MakerWorld & Bambu Studio — cloud slicing, Bambu Handy mobile print & points.',
    verifiedUrls: {
      primary: 'https://makerworld.com/en',
      home: 'https://makerworld.com/en',
      secondary: 'https://bambulab.com/en/download/studio',
      secondaryLabel_zh: 'Bambu Studio 国际版',
      secondaryLabel_en: 'Download Bambu Studio',
      help: 'https://makerworld.com/en',
    },
    supportedFormats: ['3MF (Recommended)', 'STL', 'STEP'],
    bestForCategories: ['3d-print', 'mechanical', 'hybrid', 'electronics'],
    steps_zh: [
      '解压下载的 3D 打印包，优先取 .3mf 文件（或将 .stl/.step 拖入 Bambu Studio 导出带参数 .3mf）。',
      '本地自印：在 Bambu Studio 中确认层高、填充率与 AMS 换色槽位，一键发送打印。',
      '社区分发：登录 MakerWorld Global 账号，上传 .3mf 打印配置与多角度成品图。',
      '粘贴 100% 纯英文打印参数与装配说明，检查开源许可证标注。',
      '本人核对切片与模型信息后确认打印/发布，并将链接回填追踪台。',
    ],
    steps_en: [
      'Extract the 3D print pack and select the .3mf file (or import .stl/.step into Bambu Studio to save a .3mf profile).',
      'For local printing, verify nozzle size, filament (PLA/PETG), infill, and AMS slots in Bambu Studio and start printing.',
      'For global distribution, sign in to MakerWorld Global and upload the .3mf profile with clean product photos.',
      'Paste the 100% pure English print specification and license attribution.',
      'Verify slice preview and submit/publish manually, then log your MakerWorld URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '面向全球拓竹用户分发 .3mf 的头号阵地，Boost/积分机制能带来持续海外自然流量。',
    notes_en: 'Top global hub for Bambu Lab .3mf distribution, one-click Bambu Handy prints, and creator rewards.',
  },
  jlc3dp_cn: {
    id: 'jlc3dp_cn',
    stage: 'print3d',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '嘉立创 3D 打印国内站',
    displayName_en: 'JLC3DP China',
    tagline_zh: '工业级 SLA 光固化 / SLS 尼龙 / MJF / 金属 3D 打印，国内单件低至几元',
    tagline_en: 'China industrial SLA resin, SLS/MJF nylon, and metal 3D printing at ultra-low prototype cost.',
    verifiedUrls: {
      primary: 'https://www.jlc-3dp.cn/',
      home: 'https://www.jlc-3dp.cn/',
      help: 'https://www.jlc-3dp.cn/',
    },
    supportedFormats: ['STL', 'STEP', 'STP', '3MF', 'OBJ'],
    bestForCategories: ['3d-print', 'electronics', 'mechanical', 'hybrid'],
    steps_zh: [
      '登录本人嘉立创 3D 打印国内站账号，进入在线自助报价上传区。',
      '解压下载包并拖入单件 STL / STEP / 3MF 文件（避免整包 ZIP），等待薄壁自动体检。',
      '按中文规格书选择工艺与材料（外壳推荐 9600/8228 光固化树脂或 MJF/SLS 尼龙 PA12）。',
      '核对去支撑、喷砂或上色后处理选项以及阶梯数量价格。',
      '本人确认收货地址与风险提示后下单付款，并将订单链接回填追踪台。',
    ],
    steps_en: [
      'Sign in to your JLC3DP China account and open the instant 3D print quote uploader.',
      'Upload extracted STL/STEP/3MF parts individually and inspect wall-thickness checks.',
      'Select SLA resin (e.g. 9600/LEDO), SLS/MJF PA12 nylon, or metal per the Chinese print spec.',
      'Verify post-processing options, quantity breaks, and domestic shipping lead time.',
      'Complete checkout yourself and log the order link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '没有家用 3D 打印机或需要光滑工业级外壳时的国内性价比之王，支持金属与高精度树脂。',
    notes_en: 'Unbeatable China pricing for smooth industrial SLA resin, nylon, and metal prototypes.',
  },
  jlc3dp_global: {
    id: 'jlc3dp_global',
    stage: 'print3d',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'JLC3DP 嘉立创 3D 打印国际站',
    displayName_en: 'JLC3DP Global',
    tagline_zh: '面向海外用户的低价工业级 SLA/SLS/MJF/SLM 金属 3D 打印直邮',
    tagline_en: 'Global industrial SLA, SLS, MJF, and metal 3D printing starting around $1/part + worldwide shipping.',
    verifiedUrls: {
      primary: 'https://jlc3dp.com/',
      home: 'https://jlc3dp.com/',
      help: 'https://jlc3dp.com/',
    },
    supportedFormats: ['STL', 'STEP', 'STP', '3MF', 'OBJ'],
    bestForCategories: ['3d-print', 'electronics', 'mechanical', 'hybrid'],
    steps_zh: [
      '登录您的 JLC3DP 国际站账号（与 JLCPCB 账号互通）。',
      '上传解压后的单个 STL / STEP / 3MF 模型，检查自动薄壁检测提示。',
      '选择材料（Resin / PA12 Nylon / 316L Metal）、颜色与表面处理，粘贴纯英文备注。',
      '核对 DFM 风险确认项与国际物流方式（可与 JLCPCB 订单合并了解运费）。',
      '本人核对账单完成付款，并将订单链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to JLC3DP Global (shares account with JLCPCB).',
      'Upload extracted individual STL/STEP/3MF files and check automated thin-wall warnings.',
      'Choose SLA resin, MJF/SLS nylon, or metal, set quantity, and paste the pure English spec notes.',
      'Review build-risk acknowledgments and international shipping options.',
      'Confirm checkout manually and log your quote/order URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '与 JLCPCB 同账号体系，海外打样外壳成本极低。',
    notes_en: 'Shares login with JLCPCB; lowest-cost industrial resin and nylon 3D printing shipped globally.',
  },
  wenext: {
    id: 'wenext',
    stage: 'print3d',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '未来工场 WeNext 云打印',
    displayName_en: 'WeNext China 3D Print & Vacuum Casting',
    tagline_zh: '国内专业手板云打印、真空复模、喷油丝印与多材料小批量外壳工厂',
    tagline_en: 'China industrial 3D printing, urethane vacuum casting, spray painting, and small-batch enclosures.',
    verifiedUrls: {
      primary: 'https://www.wenext.cn/',
      home: 'https://www.wenext.cn/',
      help: 'https://www.wenext.cn/',
    },
    supportedFormats: ['STL', 'STEP', 'STP', 'IGS', '3MF'],
    bestForCategories: ['3d-print', 'electronics', 'mechanical', 'hybrid'],
    steps_zh: [
      '登录本人未来工场 WeNext 账号，进入 3D 打印 / 手板复模实时计价页。',
      '上传解压后的 STL 或 STEP 实体模型，系统自动测算体积与报价。',
      '按中文规格书选择材料（高韧树脂 / 尼龙 / 透明亚克力）与喷油、丝印、攻丝嵌件等后处理。',
      '核对公差说明与表面外观等级（如 A 面哑光喷漆），确认加急或标准交期。',
      '本人确认金额与收件信息后付款，并将单号回填追踪台。',
    ],
    steps_en: [
      'Sign in to your WeNext account and open the 3D printing / prototyping instant quote page.',
      'Upload extracted STL or STEP parts for automatic volume calculation.',
      'Choose resin/nylon material plus finishing options (spray paint, silkscreen, brass inserts) per Chinese spec.',
      'Confirm cosmetic surface grade and lead time.',
      'Complete checkout yourself and log the order URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '需要精修喷油、透明抛光、预埋热熔螺母或 10–100 套真空复模外观手板时的优选。',
    notes_en: 'Excels at cosmetic finishing, painting, heat-set inserts, and 10-100 pcs urethane vacuum casting.',
  },
  craftcloud: {
    id: 'craftcloud',
    stage: 'print3d',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Craftcloud 全球 3D 打印比价聚合',
    displayName_en: 'Craftcloud Global 3D Print Marketplace',
    tagline_zh: '一次上传模型，实时对比欧美亚数十家认证 3D 打印工厂报价与交期',
    tagline_en: 'Upload once to compare real-time prices & lead times across vetted US/EU/global 3D print bureaus.',
    verifiedUrls: {
      primary: 'https://craftcloud3d.com/',
      home: 'https://craftcloud3d.com/',
      help: 'https://craftcloud3d.com/',
    },
    supportedFormats: ['STL', 'OBJ', '3MF', 'STEP', 'STP'],
    bestForCategories: ['3d-print', 'mechanical', 'hybrid', 'electronics'],
    steps_zh: [
      '打开 Craftcloud 上传页，拖入解压后的单件 STL / 3MF / STEP 模型。',
      '选择收货国家/邮编，筛选本地或国际工厂（如美国本土/欧盟本土交付省运费）。',
      '选择工艺与材料（PLA / PETG / PA12 MJF / SLA Resin / Metal）对比各厂价格与星级评分。',
      '粘贴纯英文打印要求备注，核对含运费总价与预计送达日期。',
      '本人核对收件与支付信息确认下单，并将订单链接回填创客公会。',
    ],
    steps_en: [
      'Open Craftcloud and drag your extracted STL, 3MF, or STEP files onto the uploader.',
      'Set your destination country/ZIP to compare local US/EU and global print manufacturers.',
      'Pick material and process (PLA, PETG, PA12 MJF, SLA Resin, Metal) and sort by price or speed.',
      'Add any pure English print notes and review total landed cost including shipping.',
      'Confirm checkout manually and log your Craftcloud quote/order URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '海外买家免逐家询价利器，支持按国家筛本地打印厂降低跨国邮费与周期。',
    notes_en: 'Instant multi-bureau price comparison across US, EU, and Asia with local fulfillment filters.',
  },
  pcbway_3d: {
    id: 'pcbway_3d',
    stage: 'print3d',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'PCBWay 3D Printing（可与 PCB 拼单）',
    displayName_en: 'PCBWay 3D Printing',
    tagline_zh: '工业级 SLA/SLS/MJF/FDM/金属打印，支持与 PCB 订单合并发运',
    tagline_en: 'Industrial SLA/SLS/MJF/FDM/metal 3D printing that can ship together with your PCBWay PCBs.',
    verifiedUrls: {
      primary: 'https://www.pcbway.com/rapid-prototyping/3d-printing/',
      home: 'https://www.pcbway.com/',
      help: 'https://www.pcbway.com/helpcenter/',
    },
    supportedFormats: ['STL', 'STEP', 'STP', '3MF', 'OBJ'],
    bestForCategories: ['electronics', 'hybrid', '3d-print', 'mechanical'],
    steps_zh: [
      '登录您的 PCBWay 账号，进入 Rapid Prototyping -> 3D Printing 报价页。',
      '上传解压后的 STL / STEP 外壳模型，选择工艺、树脂/尼龙材料与数量。',
      '粘贴纯英文外壳尺寸与装配配合备注，确认是否与同项目 PCB 合并发货。',
      '等待工程师审单确认结构壁厚与孔径公差。',
      '本人核对账单完成支付，并将报价/订单链接回填追踪台。',
    ],
    steps_en: [
      'Sign in to your PCBWay account and open the 3D Printing instant quote page.',
      'Upload extracted STL or STEP enclosure models and pick technology, material, and quantity.',
      'Paste pure English fit/finish notes and optionally bundle shipping with your PCB order.',
      'Review engineer manufacturability feedback before finalizing.',
      'Complete checkout yourself and log the order URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '电子+外壳混合项目一站式省运费选择：PCB 与 3D 外壳同厂同单交付。',
    notes_en: 'Ideal for electronics + enclosure builds when you want PCBs and 3D housings in one shipment.',
  },
  printables: {
    id: 'printables',
    stage: 'print3d',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Printables（Prusa 开源 3D 模型社区）',
    displayName_en: 'Printables (Prusa Community)',
    tagline_zh: '全球高活跃开源 3D 模型社区，支持 Prusameters 奖励与 Printables Store',
    tagline_en: 'Leading open-source 3D model hub by Prusa with high organic maker reach and Printables Store.',
    verifiedUrls: {
      primary: 'https://www.printables.com/',
      home: 'https://www.printables.com/',
      help: 'https://help.prusa3d.com/',
    },
    supportedFormats: ['3MF', 'STL', 'STEP', 'BGCode'],
    bestForCategories: ['3d-print', 'mechanical', 'hybrid'],
    steps_zh: [
      '登录本人 Printables 账号，点击右上角 Create -> Upload Model。',
      '上传解压后的 .3mf / .stl / .step 文件，并配上项目高清多视图/场景图。',
      '粘贴 100% 纯英文模型说明、推荐层高/填充/耗材参数与 BOM 配件清单。',
      '选择合适的开源协议（MIT / CC-BY）与标签，方便欧美创客检索复刻。',
      '本人核对预览页后点击发布，并将模型页链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to your Printables account and click Create -> Upload Model.',
      'Upload extracted .3mf, .stl, and .step files along with high-res product/assembly photos.',
      'Paste the 100% pure English model overview, print settings, and BOM hardware list.',
      'Select category tags and open-source license (MIT/CC-BY) accurately.',
      'Preview and publish manually, then log the Printables URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '与 MakerWorld 形成欧美双阵地互补，Prusa 社区对机械结构与实用工具类项目互动率极高。',
    notes_en: 'High engagement for functional/mechanical prints; complements MakerWorld for global reach.',
  },

  // =========================================================================
  // STAGE 3: CNC / SHEET METAL / PLUSH & INDUSTRIAL MFG (5)
  // =========================================================================
  xometry: {
    id: 'xometry',
    stage: 'cnc_mfg',
    region: 'us',
    briefLang: 'en',
    displayName_zh: 'Xometry.com（美国即时报价与 DFM）',
    displayName_en: 'Xometry.com',
    tagline_zh: '美国制造业核心即时报价与自动 DFM 核验，支持 CNC / 钣金 / 3D 打印 / 复模',
    tagline_en: 'Core US instant quoting & automated DFM for CNC, sheet metal, industrial 3D print, and casting.',
    verifiedUrls: {
      primary: PLATFORMS.xometry.verifiedUrls.quoteOrRfq,
      home: PLATFORMS.xometry.verifiedUrls.home,
      login: PLATFORMS.xometry.verifiedUrls.loginEntry,
      signup: PLATFORMS.xometry.verifiedUrls.signup,
      help: PLATFORMS.xometry.verifiedUrls.help,
    },
    supportedFormats: PLATFORMS.xometry.supportedCadFormats,
    bestForCategories: ['mechanical', 'hybrid', '3d-print', 'electronics'],
    steps_zh: [
      PLATFORMS.xometry.orderWalkthroughSteps_zh[0],
      PLATFORMS.xometry.orderWalkthroughSteps_zh[1],
      PLATFORMS.xometry.orderWalkthroughSteps_zh[2],
      PLATFORMS.xometry.orderWalkthroughSteps_zh[3],
      PLATFORMS.xometry.orderWalkthroughSteps_zh[4],
    ],
    steps_en: [
      PLATFORMS.xometry.orderWalkthroughSteps_en[0],
      PLATFORMS.xometry.orderWalkthroughSteps_en[1],
      PLATFORMS.xometry.orderWalkthroughSteps_en[2],
      PLATFORMS.xometry.orderWalkthroughSteps_en[3],
      PLATFORMS.xometry.orderWalkthroughSteps_en[4],
    ],
    domHints: {
      title: PLATFORMS.xometry.domHints.title_input.selector,
      description: PLATFORMS.xometry.domHints.notes_input.selector,
      qty: PLATFORMS.xometry.domHints.qty_input.selector,
      fileInput: PLATFORMS.xometry.domHints.file_input.selector,
      dropzone: PLATFORMS.xometry.domHints.dropzone.selector,
    },
    notes_zh: PLATFORMS.xometry.summary_zh,
    notes_en: PLATFORMS.xometry.summary_en,
  },
  mfg: {
    id: 'mfg',
    stage: 'cnc_mfg',
    region: 'us',
    briefLang: 'en',
    displayName_zh: 'MFG.com（北美多厂竞价 RFQ）',
    displayName_en: 'MFG.com',
    tagline_zh: '一份纯英文 RFQ 面向多家认证北美工厂发标比价，支持无 3D 图 Partial RFQ',
    tagline_en: 'Multi-shop competitive RFQ marketplace across vetted US/North American factories + Partial RFQ.',
    verifiedUrls: {
      primary: PLATFORMS.mfg.verifiedUrls.quoteOrRfq,
      home: PLATFORMS.mfg.verifiedUrls.home,
      login: PLATFORMS.mfg.verifiedUrls.loginEntry,
      signup: PLATFORMS.mfg.verifiedUrls.signup,
      help: PLATFORMS.mfg.verifiedUrls.help,
      secondary: PLATFORMS.mfg.verifiedUrls.partialRfq,
      secondaryLabel_zh: '无 CAD 走 Partial RFQ',
      secondaryLabel_en: 'MFG Partial RFQ',
    },
    supportedFormats: PLATFORMS.mfg.supportedCadFormats,
    bestForCategories: ['mechanical', 'hybrid', 'electronics', '3d-print'],
    steps_zh: [
      PLATFORMS.mfg.orderWalkthroughSteps_zh[0],
      PLATFORMS.mfg.orderWalkthroughSteps_zh[1],
      PLATFORMS.mfg.orderWalkthroughSteps_zh[2],
      PLATFORMS.mfg.orderWalkthroughSteps_zh[3],
      PLATFORMS.mfg.orderWalkthroughSteps_zh[4],
    ],
    steps_en: [
      PLATFORMS.mfg.orderWalkthroughSteps_en[0],
      PLATFORMS.mfg.orderWalkthroughSteps_en[1],
      PLATFORMS.mfg.orderWalkthroughSteps_en[2],
      PLATFORMS.mfg.orderWalkthroughSteps_en[3],
      PLATFORMS.mfg.orderWalkthroughSteps_en[4],
    ],
    domHints: {
      title: PLATFORMS.mfg.domHints.title_input.selector,
      description: PLATFORMS.mfg.domHints.notes_input.selector,
      qty: PLATFORMS.mfg.domHints.qty_input.selector,
      fileInput: PLATFORMS.mfg.domHints.file_input.selector,
      dropzone: PLATFORMS.mfg.domHints.dropzone.selector,
    },
    notes_zh: PLATFORMS.mfg.summary_zh,
    notes_en: PLATFORMS.mfg.summary_en,
  },
  thomasnet: {
    id: 'thomasnet',
    stage: 'cnc_mfg',
    region: 'us',
    briefLang: 'en',
    displayName_zh: 'Thomasnet.com（50 万+美国原厂目录）',
    displayName_en: 'Thomasnet.com',
    tagline_zh: '按工艺与认证直连 50 万+北美工厂，适配毛绒软体 / 认证 PCBA / 特种加工',
    tagline_en: '500,000+ vetted US factory directory by process & certification + Instant Quote.',
    verifiedUrls: {
      primary: PLATFORMS.thomasnet.verifiedUrls.supplierDirectory || PLATFORMS.thomasnet.verifiedUrls.home,
      home: PLATFORMS.thomasnet.verifiedUrls.home,
      login: PLATFORMS.thomasnet.verifiedUrls.loginEntry,
      signup: PLATFORMS.thomasnet.verifiedUrls.signup,
      help: PLATFORMS.thomasnet.verifiedUrls.help,
      secondary: PLATFORMS.thomasnet.verifiedUrls.quoteOrRfq,
      secondaryLabel_zh: 'Instant Quote 即时报价',
      secondaryLabel_en: 'Instant Quote',
    },
    supportedFormats: PLATFORMS.thomasnet.supportedCadFormats,
    bestForCategories: ['plush', 'electronics', 'mechanical', 'hybrid'],
    steps_zh: [
      PLATFORMS.thomasnet.orderWalkthroughSteps_zh[0],
      PLATFORMS.thomasnet.orderWalkthroughSteps_zh[1],
      PLATFORMS.thomasnet.orderWalkthroughSteps_zh[2],
      PLATFORMS.thomasnet.orderWalkthroughSteps_zh[3],
      PLATFORMS.thomasnet.orderWalkthroughSteps_zh[4],
    ],
    steps_en: [
      PLATFORMS.thomasnet.orderWalkthroughSteps_en[0],
      PLATFORMS.thomasnet.orderWalkthroughSteps_en[1],
      PLATFORMS.thomasnet.orderWalkthroughSteps_en[2],
      PLATFORMS.thomasnet.orderWalkthroughSteps_en[3],
      PLATFORMS.thomasnet.orderWalkthroughSteps_en[4],
    ],
    domHints: {
      title: PLATFORMS.thomasnet.domHints.title_input.selector,
      description: PLATFORMS.thomasnet.domHints.notes_input.selector,
      qty: PLATFORMS.thomasnet.domHints.qty_input.selector,
      fileInput: PLATFORMS.thomasnet.domHints.file_input.selector,
      dropzone: PLATFORMS.thomasnet.domHints.dropzone.selector,
    },
    notes_zh: PLATFORMS.thomasnet.summary_zh,
    notes_en: PLATFORMS.thomasnet.summary_en,
  },
  jlc_cnc: {
    id: 'jlc_cnc',
    stage: 'cnc_mfg',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '嘉立创 CNC / 钣金加工',
    displayName_en: 'JLC CNC / Sheet Metal',
    tagline_zh: '国内透明阶梯报价 CNC 铝件/不锈钢与激光切割钣金（亦支持国际站 jlccnc.com）',
    tagline_en: 'Transparent-pricing CNC milling/turning & sheet-metal fabrication in China (global: jlccnc.com).',
    verifiedUrls: {
      primary: 'https://www.jlc-cnc.com/',
      home: 'https://www.jlc-cnc.com/',
      secondary: 'https://jlccnc.com/',
      secondaryLabel_zh: 'JLCCNC 国际站',
      secondaryLabel_en: 'JLCCNC Global',
      help: 'https://www.jlc-cnc.com/',
    },
    supportedFormats: ['STEP', 'STP', 'IGS', 'DXF', 'PDF'],
    bestForCategories: ['mechanical', 'hybrid', 'electronics'],
    steps_zh: [
      '登录本人嘉立创 CNC 国内站账号（海外发货可切换至国际站 jlccnc.com）。',
      '解压制造包并上传 STEP/STP 实体模型（钣金件上传 STEP/DXF），核对 3D 自动解析尺寸。',
      '选择材料（如 6061 铝合金 / 304 不锈钢 / POM）、表面氧化/喷砂工艺及公差等级。',
      '如有螺纹攻丝或关键配合孔，附 2D PDF 图纸并粘贴纯中文加工规格备注。',
      '本人核对审核后的报价与交期完成支付，并将单号回填创客公会追踪台。',
    ],
    steps_en: [
      'Sign in to JLC CNC (or jlccnc.com for international shipping).',
      'Upload extracted STEP/STP solids (or DXF for sheet metal) and verify auto-detected bounding box.',
      'Select material (6061 aluminum, 304 stainless, POM), anodizing/finish, and tolerance.',
      'Attach 2D PDF for tapped holes/threads and paste the Chinese machining notes.',
      'Review quote and lead time, checkout manually, and log your order link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '小批量金属结构件与散热外壳的国内高性价比出口，支持 1 件起做与氧化/激光打标。',
    notes_en: 'Cost-effective CNC aluminum and sheet-metal enclosures starting at qty 1.',
  },
  alibaba_1688: {
    id: 'alibaba_1688',
    stage: 'cnc_mfg',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '1688 源头工厂柔性打样',
    displayName_en: '1688 China Source Factories (OEM)',
    tagline_zh: '动态生成按品类工艺的找厂深链：专攻毛绒娃衣 DXF-AAMA 样衣、注塑开模与小批量 OEM',
    tagline_en: 'Dynamic factory search deep-links for China OEM: custom plush DXF-AAMA samples, molding & assembly.',
    verifiedUrls: {
      primary: 'https://s.1688.com/',
      home: 'https://www.1688.com/',
      help: 'https://www.1688.com/',
    },
    supportedFormats: ['DXF-AAMA', 'PLT', 'PDF 1:1 纸格', 'STEP', 'BOM CSV'],
    bestForCategories: ['plush', 'hybrid', 'mechanical', 'electronics', '3d-print'],
    steps_zh: [
      '点击下方动态生成的 1688 品类找厂深链，在本人已登录的浏览器中筛选「实力商家 / 深度验厂 / 支持来图打样」。',
      '挑选 3–5 家近 90 天回头率高的源头厂，复制纯中文打样询价单发旺旺沟通。',
      '毛绒/娃衣类重点发送解压包里的 1:1 纸格（DXF-AAMA/PLT/PDF）与面料充棉要求；硬体类发送 STEP 与 BOM.csv。',
      '明确打样费（可否大货抵扣）、样衣/首板交期、起订量（MOQ）及质检标准（如 EN71 / 3C）。',
      '确认首样实物无误后再本人走 1688 诚e赊/担保交易下单，并将供应商链接与报价回填追踪台。',
    ],
    steps_en: [
      'Open the project-tailored 1688 factory search deep-link in your own browser and filter verified factories.',
      'Shortlist 3-5 responsive factories and send the pure Chinese sampling brief.',
      'Share extracted DXF-AAMA/PLT/PDF patterns (for plush) or STEP + BOM.csv (for hardware).',
      'Confirm sample fee refundability, lead time, MOQ, and compliance testing.',
      'Approve physical golden samples before placing guaranteed orders, and log quotes back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '毛绒玩具、娃衣打版、软包缝制、硅胶/注塑开模与整机 OEM 组装的核心国内供应链出口。',
    notes_en: 'Primary China OEM sourcing outlet for plush soft-goods sampling, injection molding, and small-batch assembly.',
  },

  // =========================================================================
  // STAGE 4: CROWDFUNDING (7)
  // =========================================================================
  kickstarter: {
    id: 'kickstarter',
    stage: 'crowdfunding',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Kickstarter 全球创意/硬件众筹',
    displayName_en: 'Kickstarter',
    tagline_zh: '全球流量最大的创意硬件、桌搭、3D 打印与设计众筹首发阵地',
    tagline_en: 'World’s largest crowdfunding platform for creative hardware, design products, and maker kits.',
    verifiedUrls: {
      primary: 'https://www.kickstarter.com/start',
      home: 'https://www.kickstarter.com/',
      help: 'https://help.kickstarter.com/',
    },
    supportedFormats: ['Crowdfunding Kit TXT', 'Hero/Scene Images', 'BOM CSV'],
    bestForCategories: ['hybrid', 'electronics', 'mechanical', '3d-print', 'plush', 'online-service'],
    steps_zh: [
      '下载并解压众筹资料包，检查包内 100% 纯英文众筹故事大纲、档位表与主图/场景图素材。',
      '在浏览器登录本人 Kickstarter 创作者账号，进入 Start a Project 创建草稿并选择对应类目（Hardware / Design / Crafts）。',
      '粘贴纯英文标题、副标题、项目故事、实物原型视频/图集与风险说明（硬件类须展示真实工作原型）。',
      '按参考成本区间配置 Super Early Bird / Early Bird / Maker Kit 档位，核算运费与 Kickstarter 5% + 支付手续费。',
      '开启 Pre-launch 页面收集意向订阅，本人核对合规与银行收款后手动提交审核并回填项目链接。',
    ],
    steps_en: [
      'Download and extract the Crowdfunding Kit; review the pure English story outline, reward tiers, and visual assets.',
      'Sign in to your own Kickstarter creator account at /start and create a draft in Hardware, Design, or Crafts.',
      'Paste the pure English title, subtitle, story structure, prototype photos, and Risks & Challenges section.',
      'Configure Super Early Bird, Early Bird, and Maker Kit reward tiers factoring in shipping and platform fees.',
      'Enable your Pre-launch page to build followers, submit for review manually, and log your campaign URL in Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '硬件项目须备齐真实可运行原型演示图/视频，善用 Pre-launch 页在上线前积累种子支持者。',
    notes_en: 'Hardware campaigns must show a real working prototype; use a Pre-launch page to build day-one momentum.',
  },
  indiegogo: {
    id: 'indiegogo',
    stage: 'crowdfunding',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Indiegogo 硬科技众筹 + InDemand',
    displayName_en: 'Indiegogo (+ InDemand)',
    tagline_zh: '适合消费电子与智能硬件，众筹结束后可无缝转入 InDemand 持续预售',
    tagline_en: 'Tech & hardware crowdfunding with Flexible Funding and continuous post-campaign InDemand sales.',
    verifiedUrls: {
      primary: 'https://www.indiegogo.com/start-a-campaign',
      home: 'https://www.indiegogo.com/',
      help: 'https://support.indiegogo.com/',
    },
    supportedFormats: ['Crowdfunding Kit TXT', 'Hero/Scene Images', 'BOM CSV'],
    bestForCategories: ['electronics', 'hybrid', 'online-service', 'mechanical'],
    steps_zh: [
      '解压众筹资料包，审阅 100% 纯英文众筹页面文案、卖点模块与高清渲染/实拍图。',
      '登录本人 Indiegogo 账号，进入 Start a Campaign 选择 Tech & Innovation 等类目。',
      '填入标题、卖点卡片与 Perk 档位表，并决定 Fixed 或 Flexible 筹资模式。',
      '补充打样进度时间线、合规认证计划（FCC/CE）与发货履约说明。',
      '本人核对审核并上线，众筹结束后可一键转入 InDemand 持续售卖，回填链接至追踪台。',
    ],
    steps_en: [
      'Extract the Crowdfunding Kit and review the pure English pitch, feature blocks, and media assets.',
      'Sign in to your Indiegogo account and start a campaign under Tech & Innovation or Design.',
      'Configure your Perks, add-ons, and Fixed vs. Flexible funding model.',
      'Add realistic production milestones, FCC/CE compliance notes, and shipping estimates.',
      'Review and launch manually, transition to InDemand after funding, and log the campaign URL in Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '对跨境硬件团队非常友好，且支持把已结束的 Kickstarter 爆款迁移至 InDemand 二次变现。',
    notes_en: 'Hardware-friendly with InDemand continuity — also works great as a follow-on after Kickstarter.',
  },
  crowdsupply: {
    id: 'crowdsupply',
    stage: 'crowdfunding',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Crowd Supply 开源硬件众筹 + Mouser 履约',
    displayName_en: 'Crowd Supply (Open Hardware)',
    tagline_zh: '全球开源硬件黄金标杆：强工程背书 + Mouser 全球仓储代发履约',
    tagline_en: 'Premier open-source hardware crowdfunding with engineering vetting and Mouser global fulfillment.',
    verifiedUrls: {
      primary: 'https://www.crowdsupply.com/create',
      home: 'https://www.crowdsupply.com/',
      help: 'https://www.crowdsupply.com/guide',
    },
    supportedFormats: ['Crowdfunding Kit TXT', 'BOM CSV', 'GitHub Open-Source Repo', 'PCB/3D Images'],
    bestForCategories: ['electronics', 'hybrid', 'online-service'],
    steps_zh: [
      '核对项目 GitHub 开源协议（MIT/OSHWA）、PCB 原理图与完整 BOM，解压 Crowd Supply 英文方案包。',
      '登录本人 Crowd Supply 账号，进入 /create 填写项目提交表（纯英文）。',
      '粘贴技术规格、硬件架构框图、开源承诺与预估小批量生产成本结构。',
      '与 Crowd Supply 编辑/工程团队异步邮件对齐生产排期、Mouser 履约费率与样机测试。',
      '本人签署协议并确认预热页上线，将项目链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Verify your GitHub open-source repo, schematics, and BOM, then extract the Crowd Supply kit.',
      'Sign in to Crowd Supply and submit your project proposal at /create in pure English.',
      'Include hardware specs, open-source commitments, prototype proof, and target unit economics.',
      'Work asynchronously with Crowd Supply editors on Mouser fulfillment, testing, and campaign launch.',
      'Approve your pre-launch page manually and log the URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: 'ESP32 / FPGA / 开源测试仪器 / 联网硬件的顶级出口，自带极高信任度与 Mouser 全球代发。',
    notes_en: 'Gold standard for open-source electronics & connected hardware with built-in Mouser fulfillment.',
  },
  backerkit: {
    id: 'backerkit',
    stage: 'crowdfunding',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'BackerKit Crowdfunding 硬核极客众筹',
    displayName_en: 'BackerKit Crowdfunding',
    tagline_zh: '内置 Pledge Manager、问卷加购与硬核极客/桌游/工具社区联动',
    tagline_en: 'Creator-first crowdfunding with built-in Pledge Manager, add-ons, and deep maker/geek community.',
    verifiedUrls: {
      primary: 'https://www.backerkit.com/crowdfunding',
      home: 'https://www.backerkit.com/',
      help: 'https://www.backerkit.com/crowdfunding',
    },
    supportedFormats: ['Crowdfunding Kit TXT', 'Hero/Scene Images', 'BOM CSV'],
    bestForCategories: ['mechanical', '3d-print', 'hybrid', 'electronics', 'plush'],
    steps_zh: [
      '解压众筹资料包，整理 100% 纯英文众筹故事、加购配件（Add-ons）与视觉素材。',
      '登录本人 BackerKit 账号并申请开启 Crowdfunding 项目草稿。',
      '利用内置 Teaser 页面收集订阅邮箱并测试不同档位定价接受度。',
      '配置主档位、配件加购与阶梯解锁目标（Stretch Goals），核算海外运费。',
      '本人核对审核并上线发布，将众筹页链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Crowdfunding Kit and prepare your pure English pitch, add-ons, and visual assets.',
      'Sign in to BackerKit and start a Crowdfunding campaign draft.',
      'Launch a Teaser page to collect emails and validate reward tiers before launch.',
      'Configure rewards, add-ons, stretch goals, and integrated Pledge Manager shipping rules.',
      'Submit and launch manually, then log your campaign URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '把众筹与后期问卷/加购管理合二为一，极适合多配色/多配件的机械结构与极客潮玩项目。',
    notes_en: 'Unifies crowdfunding with post-campaign Pledge Manager — great for multi-variant kits and add-ons.',
  },
  modian: {
    id: 'modian',
    stage: 'crowdfunding',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '摩点 Modian 国内众筹',
    displayName_en: 'Modian Crowdfunding (CN)',
    tagline_zh: '国内文创、潮玩、毛绒公仔、桌搭与硬核极客硬件首选众筹社区',
    tagline_en: 'Leading China crowdfunding community for designer plush, maker gadgets, desk gear, and hardware.',
    verifiedUrls: {
      primary: 'https://www.modian.com/',
      home: 'https://www.modian.com/',
      help: 'https://www.modian.com/',
    },
    supportedFormats: ['纯中文众筹方案 TXT', '场景/成品主图', 'BOM CSV'],
    bestForCategories: ['plush', '3d-print', 'mechanical', 'hybrid', 'electronics'],
    steps_zh: [
      '下载并解压摩点众筹包，审阅 100% 纯中文项目故事、早鸟档位表与高清场景/成品图。',
      '登录本人摩点创作者账号（完成个人或企业实名认证），点击「发起项目」。',
      '选择「设计 / 科技 / 潮玩模型 / 动漫周边」类目，填入中文标题、头图与详情图文。',
      '设置早鸟档、标准档与解锁福利（如限量贴纸/替换外壳），并提前挂创意预热页吸粉。',
      '本人核对资质与回款账户后提交平台审核，并将预热/正式众筹链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Extract the Modian Chinese Crowdfunding Kit with pure Chinese story outline, tiers, and photos.',
      'Sign in to your verified Modian creator account and create a new project.',
      'Select Design, Tech, or Designer Toy category and paste the Chinese copy and images.',
      'Set Early Bird tiers and stretch-goal unlocks, then open a pre-launch teaser page.',
      'Submit for Modian review manually and log the live URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '毛绒玩具、创意 3D 打印摆件与极客桌面硬件在国内最容易冷启动破圈的众筹社区。',
    notes_en: 'Top domestic China crowdfunding launchpad for plush, creative 3D prints, and desk hardware.',
  },
  xiaomiyoupin: {
    id: 'xiaomiyoupin',
    stage: 'crowdfunding',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '小米有品众筹',
    displayName_en: 'Xiaomi Youpin Crowdfunding (CN)',
    tagline_zh: '国内智能家居、消费电子与精品生活硬件高流量招商众筹频道',
    tagline_en: 'High-traffic China crowdfunding & merchant portal for smart home and consumer electronics.',
    verifiedUrls: {
      primary: 'https://zhaoshang.xiaomiyoupin.com/',
      home: 'https://zhaoshang.xiaomiyoupin.com/',
      help: 'https://zhaoshang.xiaomiyoupin.com/',
    },
    supportedFormats: ['纯中文立项方案 TXT', 'BOM 成本表', '工业设计与实拍图'],
    bestForCategories: ['electronics', 'hybrid', 'online-service', 'mechanical'],
    steps_zh: [
      '解压小米有品众筹方案包，核对产品定位、目标零售/众筹价与 BOM 成本区间。',
      '准备企业主体资质、商标/专利证明与 3C/SRRC 等检测认证规划（小米有品要求企业入驻）。',
      '登录本人小米有品招商平台账号，提交品类入驻与众筹选品提报表单（粘贴纯中文方案）。',
      '附高清工业设计渲染图、场景图与可运行工程样机说明，等待品类买手初审反馈。',
      '通过初审后本人跟进寄样评审与众筹排期，并将提报进度链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Chinese Youpin proposal kit and review pricing and BOM cost structure.',
      'Prepare business entity documents, IP records, and 3C/SRRC certification plans.',
      'Sign in to the Xiaomi Youpin merchant portal and submit your pure Chinese pitch.',
      'Attach industrial renders, scene shots, and working prototype proof for buyer review.',
      'Track sample review and launch slot manually, and log status back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合已具备成熟原型与量产供应链规划的消费级智能硬件，单品曝光与转化体量极大。',
    notes_en: 'High-scale China consumer electronics launchpad (requires business entity and compliance readiness).',
  },
  makuake: {
    id: 'makuake',
    stage: 'crowdfunding',
    region: 'jp',
    briefLang: 'en',
    displayName_zh: 'Makuake 日本高客单众筹',
    displayName_en: 'Makuake (Japan)',
    tagline_zh: '日本头部新品应援预售平台，硬件与精致设计品类客单价和复购率极高',
    tagline_en: 'Japan’s leading pre-order crowdfunding platform with strong average order values for hardware & design.',
    verifiedUrls: {
      primary: 'https://www.makuake.com/',
      home: 'https://www.makuake.com/',
      help: 'https://www.makuake.com/',
    },
    supportedFormats: ['English Crowdfunding Kit TXT', 'Hero/Scene Images', 'BOM CSV'],
    bestForCategories: ['electronics', 'mechanical', 'hybrid', '3d-print'],
    steps_zh: [
      '解压众筹资料包，审阅纯英文产品方案（海外团队提交给 Makuake 国际窗口后可配合日文精修）。',
      '在 Makuake 官网提交创作者/项目入驻咨询，确认无线产品 TELEC（技适）或 PSE 电源合规要求。',
      '基于参考成本规划超早鸟（超早割 25–30% OFF）与早鸟档位，保留日本本土物流与代理预算。',
      '准备高细节场景图、尺寸对比图与日本家庭/桌面使用场景说明。',
      '本人核对审核并确认上线档期后，将项目链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Extract the Crowdfunding Kit and review the pure English product pitch (ready for Makuake global intake / JP localization).',
      'Submit your project inquiry on Makuake and verify Japan compliance needs (TELEC for Wi-Fi/BLE, PSE for power).',
      'Design Super Early Bird (25-30% off) tiers factoring in Japan customs and domestic delivery.',
      'Supply crisp lifestyle and scale-comparison photos showing everyday desktop/home use.',
      'Confirm review and launch date manually, then log your Makuake URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合已跑通欧美众筹或工艺精致的硬件/桌搭项目做第二增长曲线；含无线模块需注意日本技适认证。',
    notes_en: 'High-AOV Japanese pre-order market; check TELEC/PSE certification early for wireless/powered devices.',
  },

  // =========================================================================
  // STAGE 5: RETAIL & DIGITAL ASSETS (13) — ZERO FORBIDDEN PLATFORMS [P12]
  // =========================================================================
  taobao: {
    id: 'taobao',
    stage: 'retail',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '淘宝 / 天猫（千牛开店）',
    displayName_en: 'Taobao / Tmall (China)',
    tagline_zh: '国内创客成品、DIY 套件与定制 3D 打印件最成熟的搜索电商主阵地',
    tagline_en: 'China’s flagship search marketplace for finished maker products, DIY kits, and custom 3D prints.',
    verifiedUrls: {
      primary: 'https://openshop.taobao.com/',
      home: 'https://myseller.taobao.com/',
      secondary: 'https://myseller.taobao.com/',
      secondaryLabel_zh: '千牛卖家中心',
      secondaryLabel_en: 'Seller Center',
      help: 'https://openshop.taobao.com/',
    },
    supportedFormats: ['纯中文商品详情包 TXT', '主图/细节图', 'BOM CSV'],
    bestForCategories: ['3d-print', 'plush', 'electronics', 'mechanical', 'hybrid', 'online-service'],
    steps_zh: [
      '下载并解压电商上架包，审阅 100% 纯中文商品标题、核心卖点、详情页结构与视觉主图。',
      '登录本人淘宝/千牛卖家中心（个人店零门槛开店，品牌旗舰走天猫招商），点击「发布宝贝」。',
      '选择精准类目，粘贴优化后的中文标题与 SKU 规格（如裸板/DIY套件/成品整机），上传 5 张主图与细节图。',
      '结合参考成本设置定价、运费模板与 7 天无理由/定制发货时效说明（含 3C 强制类目自检）。',
      '本人核对合规与库存后点击发布上架，并将商品链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Extract the Chinese Listing Kit containing pure Chinese title, bullets, detail structure, and product images.',
      'Sign in to your Taobao/Qianniu seller center and open Publish Product.',
      'Pick the right category, configure SKUs (kit vs. assembled), and upload main & detail images.',
      'Set pricing, shipping templates, and lead-time notes (verify CCC compliance where required).',
      'Publish the listing manually and log the live product URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '个人创客开淘宝 C 店极快，搜索精准度高，适合同时上架「散件套件」和「成品代工版」双 SKU。',
    notes_en: 'Fast personal store onboarding in China; strong search intent for both DIY kits and finished units.',
  },
  jd: {
    id: 'jd',
    stage: 'retail',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '京东（招商 / 京麦后台）',
    displayName_en: 'JD.com Marketplace (China)',
    tagline_zh: '国内 3C 数码、智能硬件与高客单工具最受信任的品质电商渠道',
    tagline_en: 'High-trust China retail channel for 3C electronics, smart hardware, and precision tools.',
    verifiedUrls: {
      primary: 'https://zhaoshang.jd.com/',
      home: 'https://jm.jd.com/',
      secondary: 'https://jm.jd.com/',
      secondaryLabel_zh: '京麦商家后台',
      secondaryLabel_en: 'JD Merchant Portal',
      help: 'https://zhaoshang.jd.com/',
    },
    supportedFormats: ['纯中文商品详情包 TXT', '主图/参数图', 'BOM CSV'],
    bestForCategories: ['electronics', 'hybrid', 'mechanical', 'online-service'],
    steps_zh: [
      '解压京东上架包，核对纯中文标题、规格参数表、售后质保条款与高清单品图。',
      '登录本人京东招商或京麦商家后台，按企业/个体资质完成店铺入驻与类目审核。',
      '创建商品档案，粘贴纯中文卖点、技术参数表与包装清单（含配件与说明书说明）。',
      '核对质检报告、3C/无线电核准等合规材料并配置京东物流或自发货运费模板。',
      '本人核对价格与发票设置后提交上架审核，并将商品链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Chinese Listing Kit and review specs, warranty terms, and product photos.',
      'Sign in to JD Merchant Portal and complete store/category verification.',
      'Create the SKU with pure Chinese titles, parameter tables, and in-the-box list.',
      'Attach required compliance/QC certificates and configure JD Logistics or self-shipping.',
      'Submit for listing review manually and log the URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '数码电子与精密机械工具在京东客单价与转化率显著优于泛流量平台，重视开票与质保。',
    notes_en: 'Strong conversion and AOV for electronics and precision hardware in China.',
  },
  pinduoduo: {
    id: 'pinduoduo',
    stage: 'retail',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '拼多多商家后台',
    displayName_en: 'Pinduoduo Merchant (China)',
    tagline_zh: '高周转走量与实用型 3D 打印件/桌搭/家居小配件爆单渠道',
    tagline_en: 'High-volume China value marketplace for practical 3D-printed accessories, desk gear, and plush.',
    verifiedUrls: {
      primary: 'https://mms.pinduoduo.com/',
      home: 'https://mms.pinduoduo.com/',
      help: 'https://mms.pinduoduo.com/',
    },
    supportedFormats: ['纯中文商品详情包 TXT', '主图/场景图', 'BOM CSV'],
    bestForCategories: ['3d-print', 'plush', 'mechanical', 'hybrid'],
    steps_zh: [
      '解压拼多多上架包，确认极简直观的纯中文标题与主图首屏卖点。',
      '登录本人拼多多商家后台（个人或企业店），进入商品管理 -> 发布新商品。',
      '合理拆分为引流基础款与高利润套装 SKU，上传实拍白底/场景主图。',
      '严格核算包邮价、48 小时发货履约能力与售后退换损耗预算。',
      '本人核对价格与限购设置后点击提交上架，并将链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Chinese Listing Kit and verify concise Chinese titles and high-clarity hero images.',
      'Sign in to Pinduoduo Merchant Portal and open New Product Listing.',
      'Structure entry-tier and bundle SKUs with clear real-world photos.',
      'Verify free-shipping unit economics and 48-hour dispatch SLA.',
      'Publish manually and log the product URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合已压低单件成本的实用结构件、3D 打印收纳与标准化配件快速起量。',
    notes_en: 'Best for cost-optimized functional prints, accessories, and standardized small goods.',
  },
  xiaohongshu: {
    id: 'xiaohongshu',
    stage: 'retail',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '小红书店铺（千帆后台）',
    displayName_en: 'Xiaohongshu Shop (China)',
    tagline_zh: '颜值桌搭、毛绒娃衣、创意 3D 打印与小众美学硬件的内容种草闭环',
    tagline_en: 'Content-to-commerce China platform ideal for aesthetic desk setups, designer plush, and 3D prints.',
    verifiedUrls: {
      primary: 'https://ark.xiaohongshu.com/',
      home: 'https://ark.xiaohongshu.com/',
      help: 'https://ark.xiaohongshu.com/',
    },
    supportedFormats: ['纯中文种草与商品包 TXT', '场景渲染/实拍图', 'BOM CSV'],
    bestForCategories: ['plush', '3d-print', 'hybrid', 'mechanical', 'electronics'],
    steps_zh: [
      '解压小红书上架包，取出高颜值场景图与纯中文商品详情/种草笔记大纲。',
      '登录本人小红书千帆商家后台，创建商品并绑定到内容账号橱窗。',
      '填入生活化场景标题、尺寸细节与手作/开源设计故事，上传 3:4 竖版高质感主图。',
      '配套发布 1–2 篇制作过程/桌面实景种草笔记挂载商品卡，零冷启动广告也能获精准客群。',
      '本人核对预售发货天数与售后说明后确认上架，并将链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Chinese Xiaohongshu Listing Kit with scene images and product/note outlines.',
      'Sign in to Xiaohongshu Ark (Qianfan) merchant portal and create your listing.',
      'Use aesthetic 3:4 lifestyle photos and authentic maker-story copy.',
      'Pair the listing with behind-the-scenes build notes to drive organic conversion.',
      'Confirm lead-time and publish manually, then log the URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '毛绒玩具、高颜值 3D 桌搭与创意电子小物的溢价率最高阵地，内容种草直接成交。',
    notes_en: 'High margin and strong organic discovery for plush, aesthetic 3D prints, and maker desk gear.',
  },
  douyin_shop: {
    id: 'douyin_shop',
    stage: 'retail',
    region: 'cn',
    briefLang: 'zh',
    displayName_zh: '抖音小店（抖店后台）',
    displayName_en: 'Douyin Shop (China)',
    tagline_zh: '短视频演示驱动成交：适合强视觉互动的硬件、机械结构与趣味潮玩',
    tagline_en: 'Short-video driven China e-commerce ideal for visually demonstrable gadgets, mechanisms & toys.',
    verifiedUrls: {
      primary: 'https://fxg.jinritemai.com/',
      home: 'https://fxg.jinritemai.com/',
      help: 'https://fxg.jinritemai.com/',
    },
    supportedFormats: ['纯中文商品与短视频脚本包 TXT', '主图/动效图', 'BOM CSV'],
    bestForCategories: ['electronics', 'hybrid', 'mechanical', 'plush', '3d-print'],
    steps_zh: [
      '解压抖音小店上架包，审阅纯中文商品详情文案、核心卖点与实拍展示素材。',
      '登录本人抖店商家后台，进入商品创建页面并绑定官方演示账号橱窗。',
      '粘贴商品标题与规格属性，重点突出 3 秒内可看懂的互动演示卖点与使用场景。',
      '核对发货时效、运费险与类目资质要求（电子/玩具类需提前准备合规检测）。',
      '本人核对库存与价格后手动发布上架，并将商品链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Extract the Chinese Douyin Shop kit with listing copy and visual demo prompts.',
      'Sign in to Douyin Shop (fxg.jinritemai.com) and link your creator storefront.',
      'Fill Chinese titles, SKU options, and clear 3-second visual hook selling points.',
      'Check dispatch SLA, shipping insurance, and category compliance rules.',
      'Publish manually and log your storefront link back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '搭配 15–30 秒实物运转/拆装短视频挂小黄车，适合把硬核创客作品放大为爆款。',
    notes_en: 'Great when paired with 15-30s working demo clips showing motion, lighting, or assembly.',
  },
  amazon: {
    id: 'amazon',
    stage: 'retail',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Amazon Seller Central (FBA / FBM)',
    displayName_en: 'Amazon Seller Central',
    tagline_zh: '欧美最大标品电商，支持 FBA 仓配次日达与自发货 FBM 测款',
    tagline_en: 'Largest global retail marketplace with FBA Prime fulfillment and FBM test-launch flexibility.',
    verifiedUrls: {
      primary: 'https://sell.amazon.com/',
      home: 'https://sell.amazon.com/',
      help: 'https://sell.amazon.com/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'Product Images', 'BOM CSV'],
    bestForCategories: ['electronics', 'mechanical', 'hybrid', '3d-print', 'online-service'],
    steps_zh: [
      '解压 Amazon 上架包，审阅 100% 纯英文商品标题、5 点卖点（Bullet Points）、A+ 描述与 SEO 关键词。',
      '登录本人 Amazon Seller Central 卖家后台，进入 Catalog -> Add Products。',
      '准备 GTIN/UPC 条码（或申请 GTIN Exemption），确认 FCC/UL/CPSIA 等美国合规证书。',
      '粘贴纯英文标题与五点卖点，上传纯白底主图与多角度场景图，选择 FBM 测款或 FBA 入仓。',
      '本人核对推荐零售价、FBA 佣金与头程运费后手动提交发布，并将 ASIN 链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Amazon Listing Kit and review the 100% pure English title, 5 bullet points, description, and SEO keywords.',
      'Sign in to your own Amazon Seller Central account and open Catalog -> Add Products.',
      'Prepare a GS1 UPC/GTIN (or GTIN exemption) and verify applicable FCC/UL/CPSIA compliance.',
      'Paste the pure English listing copy, upload white-background hero & lifestyle images, and pick FBM or FBA.',
      'Verify fees, margins, and inventory yourself before publishing, then log the ASIN URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合已通过众筹验证或标准化程度高的硬件与工具产品，建议先 FBM 小批量测款再铺 FBA。',
    notes_en: 'Top scale channel for validated hardware and tools; start FBM to test demand before sending FBA stock.',
  },
  walmart: {
    id: 'walmart',
    stage: 'retail',
    region: 'us',
    briefLang: 'en',
    displayName_zh: 'Walmart Marketplace 北美标品',
    displayName_en: 'Walmart Marketplace (US)',
    tagline_zh: '北美第二大电商平台，竞争密度低于 Amazon，支持 WFS 官方仓配',
    tagline_en: 'Second-largest US retail marketplace with lower seller saturation and WFS fulfillment.',
    verifiedUrls: {
      primary: 'https://marketplace.walmart.com/',
      home: 'https://marketplace.walmart.com/',
      help: 'https://marketplace.walmart.com/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'Product Images', 'BOM CSV'],
    bestForCategories: ['electronics', 'mechanical', 'hybrid', 'plush'],
    steps_zh: [
      '解压上架包，审阅 100% 纯英文商品标题、关键特性列表与规范参数。',
      '登录本人 Walmart Seller Center（需完成企业资质与美国税务审核）。',
      '通过单品或表格导入纯英文标题、卖点、UPC 条码与合规文档。',
      '核算极具竞争力的零售价与 WFS / 自发货履约时效。',
      '本人核对审核状态并确认上架后，将商品链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Listing Kit and review the pure English title, key features, and specifications.',
      'Sign in to your approved Walmart Seller Center account.',
      'Submit the pure English listing copy, GS1 UPC, high-res images, and compliance attributes.',
      'Verify competitive US pricing and WFS or seller-fulfilled shipping templates.',
      'Confirm publication manually and log your Walmart item URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合已有稳定供应链的成熟标品做北美双渠道增量。',
    notes_en: 'Strong US secondary retail channel for established SKUs with lower ad competition than Amazon.',
  },
  etsy: {
    id: 'etsy',
    stage: 'retail',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Etsy 定制 3D 打印 / 手作毛绒 / 桌搭',
    displayName_en: 'Etsy Marketplace',
    tagline_zh: '欧美定制 3D 打印成品、手工毛绒公仔与原创设计礼物的天然高溢价市场',
    tagline_en: 'Global marketplace for custom 3D-printed objects, handmade plush, and unique desk designs.',
    verifiedUrls: {
      primary: 'https://www.etsy.com/sell',
      home: 'https://www.etsy.com/',
      help: 'https://help.etsy.com/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'Lifestyle/Detail Images', 'Digital Files (Optional)'],
    bestForCategories: ['3d-print', 'plush', 'mechanical', 'hybrid'],
    steps_zh: [
      '解压 Etsy 上架包，检查 100% 纯英文长尾标题、13 个 SEO 标签与定制说明。',
      '登录本人合规 Etsy 卖家店铺后台，点击 Add a listing。',
      '上传温暖自然光实拍主图与细节图，粘贴纯英文标题、材质说明与个性化定制选项。',
      '明确标注为原创设计成品/小批量自印或数字图纸，设置处理天数与国际运费模板。',
      '本人核对 $0.20 上架费与交易抽成后手动发布，并将商品链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Etsy Listing Kit and review the pure English title, 13 long-tail SEO tags, and story copy.',
      'Sign in to your own Etsy Shop Manager and click Add a listing.',
      'Upload crisp lifestyle/detail photos, paste the English description, and configure color/size variations.',
      'Set accurate production partner disclosures, processing times, and shipping profiles.',
      'Review fees and publish manually, then log your Etsy listing URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '适合欧美主体或已稳定运营的 Etsy 店铺售卖高颜值 3D 打印成品与原创手作毛绒。',
    notes_en: 'High buyer intent for custom 3D-printed desk accessories, handmade plush, and maker gifts.',
  },
  shopify: {
    id: 'shopify',
    stage: 'retail',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Shopify 品牌独立站 DTC',
    displayName_en: 'Shopify Brand Store (DTC)',
    tagline_zh: '100% 掌控品牌、客户邮箱与社媒引流转化，零平台竞品比价干扰',
    tagline_en: 'Own your brand, customer list, and social-media traffic conversion with full DTC control.',
    verifiedUrls: {
      primary: 'https://www.shopify.com/',
      home: 'https://www.shopify.com/',
      help: 'https://help.shopify.com/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'Hero/Scene/UI Images', 'BOM CSV'],
    bestForCategories: ['electronics', 'hybrid', 'mechanical', '3d-print', 'plush', 'online-service'],
    steps_zh: [
      '解压独立站上架包，审阅 100% 纯英文落地页标题、五点卖点、FAQ 与高清场景图。',
      '登录本人 Shopify 后台，进入 Products -> Add product 创建单品页。',
      '配置多版本变体（如标准版 / 开发者套件 / 商业授权）并设置清晰 SEO Meta 信息。',
      '核对收款网关、全球运费区间、退换政策与社媒内容引流追踪链接。',
      '本人预览桌面与移动端结账流无误后手动设为 Active，并将商品页链接回填追踪台。',
    ],
    steps_en: [
      'Extract the DTC Listing Kit and review the pure English product copy, bullets, FAQ, and visual media.',
      'Sign in to your Shopify Admin and open Products -> Add product.',
      'Set up variants (Assembled Unit, Maker Kit, Add-ons), high-res imagery, and SEO metadata.',
      'Verify payment gateway, shipping zones, refund policy, and social-media landing links.',
      'Preview desktop/mobile checkout and set the product Active manually, then log the URL in Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '配合 YouTube / X / Reddit / TikTok 内容营销引流的终极品牌沉淀出口。',
    notes_en: 'Best long-term DTC home for traffic from YouTube, Reddit, X, and post-crowdfunding pre-orders.',
  },
  tindie: {
    id: 'tindie',
    stage: 'retail',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Tindie 全球开源硬件商城',
    displayName_en: 'Tindie (Open Hardware Store)',
    tagline_zh: '专为独立硬件极客打造：开发板、传感器模块、PCB 套件零门槛直卖全球',
    tagline_en: 'Built specifically for indie hardware makers selling dev boards, kits, and assembled PCBs worldwide.',
    verifiedUrls: {
      primary: 'https://www.tindie.com/stores/apply/',
      home: 'https://www.tindie.com/',
      help: 'https://www.tindie.com/stores/apply/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'PCB/3D/UI Images', 'GitHub Repo Link'],
    bestForCategories: ['electronics', 'hybrid', 'online-service', 'mechanical'],
    steps_zh: [
      '解压 Tindie 上架包，确认 100% 纯英文硬件规格、引脚图、开源文档与 GitHub 链接。',
      '登录本人 Tindie 账号（首次开店提交 /stores/apply/ 审核），新建 Product Listing。',
      '粘贴纯英文介绍、What is it / Why did you make it / What makes it special 三段式极客文档。',
      '清晰拆分 SKU（仅 PCB 裸板 / 焊接好成品 / 含 3D 外壳整机）并配置全球挂号小包运费。',
      '本人核对库存与提现方式后提交审核发布，并将 Tindie 链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Extract the Tindie Listing Kit and verify pure English specs, pinouts, and GitHub documentation links.',
      'Sign in to your Tindie seller account (or apply at /stores/apply/) and create a new product.',
      'Fill in Tindie’s signature sections (What is it, Why did you make it, What makes it special) in pure English.',
      'Offer tiered variants (Bare PCB, Assembled Board, Full Enclosure Kit) and set international postage.',
      'Submit for approval manually and log your Tindie product URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '开源电子与 ESP32/传感器项目最精准的垂直冷启动商城，买家懂硬件、退货率极低。',
    notes_en: 'Highly targeted audience of hardware engineers & makers; minimal support friction and strong kit demand.',
  },
  lectronz: {
    id: 'lectronz',
    stage: 'retail',
    region: 'eu',
    briefLang: 'en',
    displayName_zh: 'Lectronz 欧洲/全球开源硬件商城',
    displayName_en: 'Lectronz (EU/Global Hardware)',
    tagline_zh: '欧洲新锐开源硬件商城，内置欧盟 VAT/IOSS 税务代收与现代化体验',
    tagline_en: 'Modern open-source hardware marketplace with built-in EU VAT/IOSS handling and worldwide shipping.',
    verifiedUrls: {
      primary: 'https://lectronz.com/',
      home: 'https://lectronz.com/',
      help: 'https://lectronz.com/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'PCB/3D/UI Images', 'GitHub Repo Link'],
    bestForCategories: ['electronics', 'hybrid', 'online-service'],
    steps_zh: [
      '解压 Lectronz 上架包，核对 100% 纯英文硬件规格、固件开源地址与包装清单。',
      '登录本人 Lectronz 卖家后台，创建新硬件商品并关联开源仓库与文档链接。',
      '粘贴纯英文产品详情与技术亮点，上传 PCB 实图、3D 外壳与软件界面截图。',
      '配置发货地区、库存数量与欧盟 VAT/IOSS 设置，核对净到手利润。',
      '本人预览并手动提交审核上架，并将商品链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Lectronz Listing Kit and verify pure English hardware specs and open-source repo links.',
      'Sign in to Lectronz Seller Dashboard and add a new hardware product.',
      'Paste the pure English overview, specs, and upload PCB, enclosure, and UI images.',
      'Configure stock, shipping zones, and EU VAT/IOSS settings.',
      'Publish manually after review and log your Lectronz URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '与 Tindie 双平台同步铺货的最佳拍档，免去欧盟跨境小包繁琐的 VAT 申报。',
    notes_en: 'Ideal companion to Tindie — handles EU VAT/IOSS cleanly and has an engaged open-hardware community.',
  },
  cults3d: {
    id: 'cults3d',
    stage: 'retail',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Cults3D 3D 模型图纸数字售卖',
    displayName_en: 'Cults3D (Digital 3D Files)',
    tagline_zh: '零库存数字变现：直接面向全球创客售卖 STL / 3MF / STEP 付费图纸包',
    tagline_en: 'Zero-inventory digital storefront for selling paid STL, 3MF, and STEP maker model packs globally.',
    verifiedUrls: {
      primary: 'https://cults3d.com/',
      home: 'https://cults3d.com/',
      help: 'https://cults3d.com/',
    },
    supportedFormats: ['STL', '3MF', 'STEP', 'Pure English Listing Kit TXT', 'Renders'],
    bestForCategories: ['3d-print', 'mechanical', 'hybrid', 'plush'],
    steps_zh: [
      '解压数字上架包，整理水密无错的 .3mf / .stl 文件与 5–8 张高清多角度成品图。',
      '登录本人 Cults3D 创作者账号，点击 Upload a 3D model。',
      '粘贴 100% 纯英文标题、打印参数（层高/壁厚/耗材/支撑）与长尾英文搜索标签。',
      '设置合理的数字下载定价（或免费引流 + 进阶商用包）与授权协议类型。',
      '本人核对预览与收款配置后手动发布，并将链接回填创客公会追踪台。',
    ],
    steps_en: [
      'Extract the Listing Kit and verify watertight .3mf/.stl files plus crisp multi-angle renders.',
      'Sign in to your Cults3D creator account and click Upload a 3D model.',
      'Paste the 100% pure English title, description, slicer settings, and search tags.',
      'Set your digital file price and usage license (personal vs. commercial print rights).',
      'Preview and publish manually, then log your Cults3D URL back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '无需备货与物流即可实现全球 24 小时被动变现，适合高精细度 3D 模型与机械结构件。',
    notes_en: 'Zero inventory and zero shipping; ideal for monetizing print-ready STL/3MF designs worldwide.',
  },
  creem: {
    id: 'creem',
    stage: 'retail',
    region: 'global',
    briefLang: 'en',
    displayName_zh: 'Creem 跨境数字商品与商业授权收款',
    displayName_en: 'Creem (Global Digital & License Checkout)',
    tagline_zh: '中国大陆个人友好 MoR 收款：零库存售卖商用授权、完整工程包与固件订阅',
    tagline_en: 'Merchant-of-Record global checkout for commercial licenses, CAD/firmware bundles & SaaS add-ons.',
    verifiedUrls: {
      primary: 'https://www.creem.io/',
      home: 'https://www.creem.io/',
      help: 'https://docs.creem.io/',
    },
    supportedFormats: ['Pure English Listing Kit TXT', 'Digital License Bundle', 'Product Images'],
    bestForCategories: ['online-service', '3d-print', 'electronics', 'hybrid', 'plush', 'mechanical'],
    steps_zh: [
      '解压数字变现包，确认纯英文产品名称、商业授权条款、交付文件清单与主图。',
      '登录本人 Creem 控制台（已完成 KYC），进入 Products -> Create Product。',
      '选择一次性买断（商业授权 / CAD+PCB 工程包 / 纸格套装）或周期订阅（云端固件/托管服务）。',
      '粘贴纯英文商品说明、定价与支付后自动跳转/下载交付链接，核对税费由 Creem MoR 自动代缴。',
      '本人核对结账页预览后生成 Checkout Link 挂载到项目推广页，并将链接回填追踪台。',
    ],
    steps_en: [
      'Extract the Digital Listing Kit and review the pure English product title, license scope, and deliverables.',
      'Sign in to your verified Creem dashboard and click Products -> Create Product.',
      'Choose one-time payment (commercial license / engineering bundle) or subscription (hosted companion service).',
      'Paste the pure English copy, set pricing, and attach your post-purchase delivery URL (MoR taxes handled automatically).',
      'Verify the live checkout link manually and log it back to Creative Guild.',
    ],
    domHints: DEFAULT_DOM_HINTS,
    notes_zh: '中国大陆个人海外收款首选（Merchant of Record 自动代缴全球税费并支持支付宝 CNY 提现），适合零库存数字资产与商业授权变现。',
    notes_en: 'Handles global VAT/sales tax as Merchant of Record — ideal for commercial licenses, CAD packs, and companion software.',
  },
};

export const OUTLET_LIST: readonly OutletSpec[] = OUTLET_IDS.map((id) => OUTLETS[id]);

export function isOutletId(value: string | null | undefined): value is OutletId {
  return Boolean(value && (OUTLET_IDS as readonly string[]).includes(value));
}

export function isOutletStage(value: string | null | undefined): value is OutletStage {
  return Boolean(value && (OUTLET_STAGES as readonly string[]).includes(value));
}

export function getOutletsByStage(stage: OutletStage): OutletSpec[] {
  return OUTLET_LIST.filter((o) => o.stage === stage);
}

// =========================================================================
// FULL-LIFECYCLE RECOMMENDATION ENGINE
// =========================================================================

export type OutletProjectInput = ManufacturingProjectInput & {
  cost_estimate?: number;
  thumbnail?: string | null;
  license?: string;
  difficulty?: number;
};

export type OutletRecommendationItem = {
  id: OutletId;
  stage: OutletStage;
  region: OutletRegion;
  briefLang: OutletBriefLang;
  score: number;
  recommended: boolean;
  badges_zh: string[];
  badges_en: string[];
  reason_zh: string;
  reason_en: string;
};

export type StageAnalysis = {
  stage: OutletStage;
  applicable: boolean;
  readiness: 'ready' | 'partial' | 'not_applicable';
  summary_zh: string;
  summary_en: string;
  topOutletIds: OutletId[];
  outlets: OutletRecommendationItem[];
};

export type PcbHonestGate = {
  hasPcbSpec: boolean;
  hasPcbAssets: boolean;
  fabReady: boolean;
  status: 'fab_ready' | 'prototype_warning' | 'none';
  badge_zh: string;
  badge_en: string;
  message_zh: string;
  message_en: string;
  ercErrors: number | null;
  drcErrors: number | null;
  layers: number | null;
  boardSize: string | null;
  lcedaUrl: string | null;
  pcbFiles: Array<{ name: string; url: string; ext: string }>;
};

export type PricingEstimate = {
  bomCostCny: number;
  bomCostUsd: number;
  crowdfundingEarlyBirdCny: [number, number];
  crowdfundingEarlyBirdUsd: [number, number];
  retailSuggestedCny: [number, number];
  retailSuggestedUsd: [number, number];
  disclaimer_zh: string;
  disclaimer_en: string;
};

export type ProjectOutletsAnalysis = {
  projectSlug: string;
  category: Category;
  defaultStage: OutletStage;
  pcbGate: PcbHonestGate;
  print3dAssets: {
    has3mf: boolean;
    hasStl: boolean;
    hasStep: boolean;
    hasGlbOnly: boolean;
    bambuReady: boolean;
    files: Array<{ name: string; url: string; ext: string }>;
  };
  cncMfgAssets: {
    hasDirectCad: boolean;
    hasDxfPltPdf: boolean;
    cadFiles: Array<{ name: string; url: string; ext: string }>;
  };
  visualAssets: {
    totalImages: number;
    hasHero: boolean;
    hasModelGallery: boolean;
    hasScenePreviews: boolean;
    hasAssemblyGallery: boolean;
    hasSoftwareUi: boolean;
    readyForCampaign: boolean;
    imageUrls: string[];
  };
  pricing: PricingEstimate;
  stages: Record<OutletStage, StageAnalysis>;
  recommendedPath: {
    summary_zh: string;
    summary_en: string;
    relay: Array<{
      stage: OutletStage;
      outletId: OutletId | null;
      label_zh: string;
      label_en: string;
      status: 'ready' | 'warning' | 'optional' | 'skip';
    }>;
  };
};

export const DEFAULT_PCB_SURFACE_FINISH = 'ENIG / HASL';

export function getDefaultPcbFinish(project: Pick<OutletProjectInput, 'engineering_spec'>): string {
  const specFinish = project.engineering_spec?.pcb?.surface_finish?.trim();
  return specFinish || DEFAULT_PCB_SURFACE_FINISH;
}

export function resolveStageFinishValue(params: {
  nextStage: OutletStage;
  currentFinish?: string;
  cncDefaultFinish: string;
  pcbDefaultFinish: string;
  knownCncFinishes?: readonly string[];
}): string {
  const cur = (params.currentFinish ?? '').trim();
  const isUnsetOrCncDefault =
    !cur ||
    cur === params.cncDefaultFinish ||
    Boolean(params.knownCncFinishes?.includes(cur));
  const isUnsetOrPcbDefault =
    !cur ||
    cur === params.pcbDefaultFinish ||
    cur === DEFAULT_PCB_SURFACE_FINISH;

  if (params.nextStage === 'pcb') {
    return isUnsetOrCncDefault ? params.pcbDefaultFinish : cur;
  }
  if (params.nextStage === 'cnc_mfg') {
    return isUnsetOrPcbDefault ? params.cncDefaultFinish : cur;
  }
  return cur;
}

function extractBasenameFromPathOrUrl(raw: string): string {
  const clean = raw.split('?')[0].split('#')[0].replaceAll('\\', '/');
  if (/^https?:\/\//i.test(clean)) {
    try {
      const pathname = decodeURIComponent(new URL(clean).pathname).replace(/\/+$/, '');
      return pathname.includes('/') ? pathname.slice(pathname.lastIndexOf('/') + 1) : pathname;
    } catch {
      return '';
    }
  }
  const trimmed = clean.replace(/\/+$/, '');
  let base = trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : trimmed;
  try {
    base = decodeURIComponent(base);
  } catch {
    // keep raw basename if percent-encoding is malformed
  }
  return base;
}

function hasCleanFileExtension(filename: string): boolean {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0 || dot === filename.length - 1) return false;
  const rawExt = filename.slice(dot + 1);
  return /^[a-zA-Z0-9_]{1,12}$/.test(rawExt);
}

/**
 * Resolves a clean ZIP entry filename using the real local file basename (preserving original
 * extensions like .zip / .dxf / .csv) instead of sanitizing a descriptive display label.
 */
export function resolveOutletPackedFilename(
  displayName: string,
  url: string,
  localBasename?: string,
): string {
  const candidates: string[] = [];
  if (localBasename) {
    candidates.push(extractBasenameFromPathOrUrl(localBasename));
  }
  if (url && url.startsWith('/') && !url.startsWith('//')) {
    candidates.push(extractBasenameFromPathOrUrl(url));
  }
  for (const cand of candidates) {
    if (cand && hasCleanFileExtension(cand)) {
      return sanitizeCadFilename(cand);
    }
  }
  const urlBase = extractBasenameFromPathOrUrl(url);
  if (urlBase && hasCleanFileExtension(urlBase)) {
    return sanitizeCadFilename(urlBase);
  }
  return sanitizeCadFilename(displayName);
}

function getExt(name: string, url: string): string {
  const urlBase = extractBasenameFromPathOrUrl(url);
  for (const cand of [urlBase, name]) {
    const base = cand.includes('/') ? cand.slice(cand.lastIndexOf('/') + 1) : cand;
    const dot = base.lastIndexOf('.');
    if (dot > 0 && dot < base.length - 1) {
      const rawExt = base.slice(dot + 1);
      if (/^[a-zA-Z0-9_]{1,12}$/.test(rawExt)) {
        return rawExt.toLowerCase();
      }
    }
  }
  const labelMatch = name.match(/\.([a-zA-Z0-9_]{1,12})(?:[\s()\[\]（）]|$)/);
  return labelMatch ? labelMatch[1].toLowerCase() : '';
}

function collectProjectFiles(project: OutletProjectInput): Array<{ name: string; url: string; ext: string; source: 'phase_model' | 'phase_file' | 'pcb_fab' }> {
  const out: Array<{ name: string; url: string; ext: string; source: 'phase_model' | 'phase_file' | 'pcb_fab' }> = [];
  const seen = new Set<string>();
  const add = (name: string, url: string, source: 'phase_model' | 'phase_file' | 'pcb_fab') => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ name, url, ext: getExt(name, url), source });
  };
  for (const phase of project.phases) {
    if (phase.model_url) {
      add(phase.model_url.split('/').pop() || `${project.slug}-${phase.key}.stl`, phase.model_url, 'phase_model');
    }
    for (const f of phase.files) {
      add(f.name, f.url, 'phase_file');
    }
  }
  for (const fab of project.engineering_spec?.pcb?.fab_files ?? []) {
    add(fab.name, fab.url, 'pcb_fab');
  }
  return out;
}

function collectVisualUrls(project: OutletProjectInput): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  const push = (u?: string | null) => {
    if (!u || seen.has(u)) return;
    seen.add(u);
    urls.push(u);
  };
  const spec = project.engineering_spec;
  for (const s of spec?.scene_previews ?? []) push(s.url);
  for (const m of spec?.model_gallery ?? []) push(m.url);
  for (const a of spec?.assembly_gallery ?? []) push(a.url);
  for (const u of spec?.software_ui ?? []) push(u.url);
  for (const p of spec?.pcb?.images ?? []) push(p.url);
  push(project.thumbnail);
  return urls;
}

function estimatePricing(project: OutletProjectInput): PricingEstimate {
  const bomSum = project.bom.reduce((acc, item) => acc + Math.max(0, item.qty * item.unit_price), 0);
  const baseCny = Math.round(
    bomSum > 0
      ? bomSum
      : typeof project.cost_estimate === 'number' && project.cost_estimate > 0
        ? project.cost_estimate
        : project.category === 'plush'
          ? 45
          : project.category === '3d-print'
            ? 38
            : project.category === 'electronics' || project.category === 'hybrid'
              ? 120
              : 85,
  );
  const fx = 7.2;
  const baseUsd = Math.max(5, Math.round(baseCny / fx));
  const cfLowCny = Math.max(39, Math.round((baseCny * 2.1) / 10) * 10 - 1);
  const cfHighCny = Math.max(cfLowCny + 20, Math.round((baseCny * 2.9) / 10) * 10 - 1);
  const rtLowCny = Math.max(cfLowCny + 20, Math.round((baseCny * 2.8) / 10) * 10 - 1);
  const rtHighCny = Math.max(rtLowCny + 30, Math.round((baseCny * 4.0) / 10) * 10 - 1);

  const cfLowUsd = Math.max(15, Math.round((baseUsd * 2.4) / 5) * 5 - 1);
  const cfHighUsd = Math.max(cfLowUsd + 10, Math.round((baseUsd * 3.4) / 5) * 5 - 1);
  const rtLowUsd = Math.max(cfLowUsd + 10, Math.round((baseUsd * 3.2) / 5) * 5 - 1);
  const rtHighUsd = Math.max(rtLowUsd + 15, Math.round((baseUsd * 4.5) / 5) * 5 - 1);

  return {
    bomCostCny: baseCny,
    bomCostUsd: baseUsd,
    crowdfundingEarlyBirdCny: [cfLowCny, cfHighCny],
    crowdfundingEarlyBirdUsd: [cfLowUsd, cfHighUsd],
    retailSuggestedCny: [rtLowCny, rtHighCny],
    retailSuggestedUsd: [rtLowUsd, rtHighUsd],
    disclaimer_zh: '以上区间基于 BOM/预估成本自动推算，仅作参考，请以实际打样报价、认证与运费为准。',
    disclaimer_en: 'Reference estimate derived from BOM/cost data only; verify with actual prototyping quotes, certifications, and shipping.',
  };
}

export function analyzeProjectOutlets(project: OutletProjectInput): ProjectOutletsAnalysis {
  const allFiles = collectProjectFiles(project);
  const mfg = analyzeProjectManufacturing(project);
  const spec = project.engineering_spec ?? null;
  const pcb = spec?.pcb;

  // 1. PCB Honesty Gate ([P27])
  const pcbFiles = allFiles.filter(
    (f) =>
      f.source === 'pcb_fab' ||
      /gerber|fab|kicad_pcb|cpl|smt|pick.*place|pcb/i.test(f.name) ||
      f.ext === 'kicad_pcb' ||
      f.ext === 'epro',
  );
  const hasPcbSpec = Boolean(pcb);
  const hasPcbAssets = hasPcbSpec || pcbFiles.length > 0 || project.category === 'electronics';
  const fabReady = Boolean(pcb && pcb.fab_ready === true);

  let pcbStatus: PcbHonestGate['status'] = 'none';
  let pcbBadgeZh = '无 PCB 模块';
  let pcbBadgeEn = 'No PCB';
  let pcbMsgZh = '本项目不含 PCB 电路板，推荐直接进入 3D 打印 / 柔性打样 / 众筹 / 电商出口。';
  let pcbMsgEn = 'This project does not include a PCB; proceed directly to 3D printing, industrial sampling, crowdfunding, or retail.';

  if (fabReady) {
    pcbStatus = 'fab_ready';
    pcbBadgeZh = '0-ERC/0-DRC 已验真 · 可投产打板';
    pcbBadgeEn = '0-ERC/0-DRC Verified · Fab Ready';
    pcbMsgZh = '本项目 PCB 已标记为 Fab Ready（0-ERC/0-DRC 已验真），可直接打包 Gerber / BOM / CPL 前往嘉立创、JLCPCB 或 PCBWay 投产打板与 SMT 贴片。';
    pcbMsgEn = 'This PCB is marked Fab Ready (0-ERC/0-DRC verified). You can package Gerber, BOM, and CPL directly for JLCPCB, PCBWay, OSH Park, or turnkey PCBA.';
  } else if (hasPcbSpec || pcbFiles.length > 0 || project.category === 'electronics' || (project.category === 'hybrid' && project.bom.some((b) => /esp32|stm32|mcu|pcb|ic|电容|电阻/i.test(`${b.name_zh} ${b.name_en}`)))) {
    pcbStatus = 'prototype_warning';
    pcbBadgeZh = '原型/预览态 · 下单前须核对 DRC';
    pcbBadgeEn = 'Prototype State · Verify DRC First';
    pcbMsgZh = '工程诚实告警：当前项目 PCB 处于预览原型态或尚未通过投板验真（fab_ready ≠ true）。严禁直接批量投产——下单前请务必先在嘉立创 EDA Pro 或 KiCad 中逐项核对原理图、封装、DRC 规则与立创料号！';
    pcbMsgEn = 'Engineering honesty notice: this project PCB is in prototype/preview state (fab_ready is not verified true). Do NOT send straight to mass production — inspect schematic, footprints, DRC rules, and part numbers in EasyEDA Pro or KiCad first.';
  }

  const pcbGate: PcbHonestGate = {
    hasPcbSpec,
    hasPcbAssets: pcbStatus !== 'none',
    fabReady,
    status: pcbStatus,
    badge_zh: pcbBadgeZh,
    badge_en: pcbBadgeEn,
    message_zh: pcbMsgZh,
    message_en: pcbMsgEn,
    ercErrors: typeof pcb?.erc_errors === 'number' ? pcb.erc_errors : null,
    drcErrors: typeof pcb?.drc_errors === 'number' ? pcb.drc_errors : null,
    layers: typeof pcb?.layers === 'number' ? pcb.layers : null,
    boardSize: pcb?.board_size_mm ?? null,
    lcedaUrl: pcb?.lceda_url ?? null,
    pcbFiles: pcbFiles.map(({ name, url, ext }) => ({ name, url, ext })),
  };

  // 2. 3D Print Assets (Bambu .3mf highlight)
  const printFiles = allFiles.filter((f) => ['3mf', 'stl', 'step', 'stp', 'obj'].includes(f.ext));
  const has3mf = printFiles.some((f) => f.ext === '3mf');
  const hasStl = printFiles.some((f) => f.ext === 'stl');
  const hasStep = printFiles.some((f) => f.ext === 'step' || f.ext === 'stp');
  const hasGlbOnly = printFiles.length === 0 && allFiles.some((f) => f.ext === 'glb' || f.ext === 'gltf');
  const bambuReady = has3mf;

  // 3. CNC / Plush / Industrial Mfg Assets
  const hasDxfPltPdf = allFiles.some((f) => ['dxf', 'plt', 'pdf'].includes(f.ext));
  const cadFiles = allFiles.filter((f) => ['step', 'stp', 'stl', '3mf', 'dxf', 'dwg', 'pdf', 'plt', 'iges', 'igs'].includes(f.ext));
  const hasDirectCad = mfg.directCadFiles.length > 0;

  // 4. Visual Assets
  const imageUrls = collectVisualUrls(project);
  const visualAssets = {
    totalImages: imageUrls.length,
    hasHero: Boolean(project.thumbnail) || imageUrls.length > 0,
    hasModelGallery: Boolean(spec?.model_gallery && spec.model_gallery.length > 0),
    hasScenePreviews: Boolean(spec?.scene_previews && spec.scene_previews.length > 0),
    hasAssemblyGallery: Boolean(spec?.assembly_gallery && spec.assembly_gallery.length > 0),
    hasSoftwareUi: Boolean(spec?.software_ui && spec.software_ui.length > 0),
    readyForCampaign: imageUrls.length >= 2,
    imageUrls,
  };

  const pricing = estimatePricing(project);

  // Category-specific priority rankings per stage
  const cat = project.category;

  const rankOutlets = (
    stage: OutletStage,
    preferredOrder: OutletId[],
    reasonMap: Partial<Record<OutletId, { zh: string; en: string }>>,
  ): OutletRecommendationItem[] => {
    const stageOutlets = getOutletsByStage(stage);
    const items: OutletRecommendationItem[] = stageOutlets.map((specItem) => {
      const idx = preferredOrder.indexOf(specItem.id);
      const score = idx >= 0 ? 100 - idx * 8 : 55;
      const recommended = idx >= 0 && idx < 4;
      const badges_zh: string[] = [];
      const badges_en: string[] = [];

      if (stage === 'pcb') {
        if (pcbGate.fabReady) {
          badges_zh.push('0-ERC/0-DRC 已验真');
          badges_en.push('Fab Ready');
        } else if (pcbGate.status === 'prototype_warning') {
          badges_zh.push('原型板待检');
          badges_en.push('Prototype Warning');
        }
        if (pcbFiles.length > 0) {
          badges_zh.push('含 Gerber/工程包');
          badges_en.push('Gerber/Fab Ready');
        }
      } else if (stage === 'print3d') {
        if ((specItem.id === 'bambu_cn' || specItem.id === 'bambu_global') && has3mf) {
          badges_zh.push('含 3MF · 拓竹直打');
          badges_en.push('.3MF · Bambu Ready');
        } else if (hasStl || hasStep || has3mf) {
          badges_zh.push('3D 模型已就绪');
          badges_en.push('3D Files Ready');
        } else if (hasGlbOnly) {
          badges_zh.push('建议从 GitHub 取 STL/3MF');
          badges_en.push('Get STL/3MF from GitHub');
        }
      } else if (stage === 'cnc_mfg') {
        if (specItem.id === 'alibaba_1688' && cat === 'plush') {
          badges_zh.push(hasDxfPltPdf ? '含纸格 DXF/PDF' : '毛绒样衣直连');
          badges_en.push(hasDxfPltPdf ? 'Pattern DXF/PDF' : 'Plush Sampling');
        } else if (hasDirectCad) {
          badges_zh.push('CAD 已就绪');
          badges_en.push('CAD Ready');
        }
      } else if (stage === 'crowdfunding' || stage === 'retail') {
        if (visualAssets.readyForCampaign) {
          badges_zh.push(`含 ${visualAssets.totalImages} 张视觉素材`);
          badges_en.push(`${visualAssets.totalImages} Visual Assets`);
        }
        if (specItem.id === 'cults3d' || specItem.id === 'creem') {
          badges_zh.push('零库存数字变现');
          badges_en.push('Zero-Inventory Digital');
        }
      }

      const custom = reasonMap[specItem.id];
      return {
        id: specItem.id,
        stage,
        region: specItem.region,
        briefLang: specItem.briefLang,
        score,
        recommended,
        badges_zh,
        badges_en,
        reason_zh: custom?.zh ?? specItem.tagline_zh,
        reason_en: custom?.en ?? specItem.tagline_en,
      };
    });
    return items.sort((a, b) => b.score - a.score);
  };

  // Stage 1: PCB
  const pcbApplicable = pcbGate.status !== 'none';
  const pcbOrder: OutletId[] = ['jlc_cn', 'jlcpcb', 'pcbway', 'seeed_fusion', 'oshpark', 'nextpcb', 'aisler', 'elecrow'];
  const pcbItems = rankOutlets('pcb', pcbApplicable ? pcbOrder : [], {
    jlc_cn: {
      zh: pcbGate.fabReady
        ? '已验真真板，国内首推嘉立创直连立创商城一键打板+SMT 贴片。'
        : '国内高性价比打板与立创商城配单（下单前请先在嘉立创 EDA Pro 核对 DRC）。',
      en: pcbGate.fabReady
        ? 'Fab-ready board: ideal for JLC China rapid PCB & LCSC SMT assembly.'
        : 'Domestic China PCB & LCSC assembly (verify DRC in EasyEDA Pro before fab).',
    },
    jlcpcb: {
      zh: '海外发货首选，全球直邮且支持英文 DFM 与低价基础库 PCBA。',
      en: 'Top global value for PCB & turnkey PCBA with Basic-library SMT pricing.',
    },
    oshpark: {
      zh: '美国本土紫板 ENIG 沉金，直传 .kicad_pcb 免跨国报关。',
      en: 'US-made purple ENIG boards; upload .kicad_pcb directly with US domestic shipping.',
    },
  });

  // Stage 2: 3D Print
  const printApplicable = cat !== 'plush' && (printFiles.length > 0 || hasGlbOnly || cat === '3d-print' || cat === 'mechanical' || cat === 'hybrid' || cat === 'electronics');
  const printOrder: OutletId[] =
    cat === '3d-print'
      ? ['bambu_cn', 'bambu_global', 'jlc3dp_cn', 'wenext', 'craftcloud', 'jlc3dp_global', 'printables', 'pcbway_3d']
      : cat === 'electronics' || cat === 'hybrid'
        ? ['bambu_cn', 'jlc3dp_cn', 'jlc3dp_global', 'pcbway_3d', 'bambu_global', 'wenext', 'craftcloud', 'printables']
        : ['bambu_cn', 'bambu_global', 'jlc3dp_cn', 'craftcloud', 'jlc3dp_global', 'wenext', 'pcbway_3d', 'printables'];
  const printItems = rankOutlets('print3d', printApplicable ? printOrder : ['bambu_cn', 'jlc3dp_cn'], {
    bambu_cn: {
      zh: has3mf
        ? '已检测到 .3mf 打印配置！打开 Bambu Studio 即可零调参一键自印或上架拓竹 MakerWorld 国内站。'
        : '拥有拓竹打印机首选：导入 STL/STEP 到 Bambu Studio 切片自印或发布至 MakerWorld 国内站。',
      en: has3mf
        ? 'Ready-to-print .3mf detected! Open in Bambu Studio for one-click printing or publish to MakerWorld CN.'
        : 'Import STL/STEP into Bambu Studio for desktop printing or MakerWorld CN sharing.',
    },
    bambu_global: {
      zh: has3mf
        ? '已含 .3mf 文件，海外分发首推 Bambu Lab MakerWorld 国际站，支持 Bambu Handy 手机直打。'
        : '全球拓竹用户核心社区，适合分发打印配置并获取自然流量与积分激励。',
      en: has3mf
        ? '.3mf profile ready for Bambu Lab MakerWorld Global and one-tap Bambu Handy printing.'
        : 'Top global Bambu Lab community for sharing print profiles and earning creator boosts.',
    },
  });

  // Stage 3: CNC / Industrial / Plush OEM
  const cncOrder: OutletId[] =
    cat === 'plush'
      ? ['alibaba_1688', 'thomasnet', 'mfg', 'xometry', 'jlc_cnc']
      : cat === 'mechanical'
        ? ['xometry', 'jlc_cnc', 'mfg', 'thomasnet', 'alibaba_1688']
        : ['xometry', 'jlc_cnc', 'mfg', 'alibaba_1688', 'thomasnet'];
  const cncItems = rankOutlets('cnc_mfg', cncOrder, {
    alibaba_1688: {
      zh:
        cat === 'plush'
          ? '毛绒玩具/娃衣柔性打样首推：动态直达 1688 毛绒样衣源头厂，附 DXF-AAMA/PLT 纸格与充棉工艺单。'
          : '小批量外壳开模、手板复模与整机 OEM 组装首选国内源头工厂。',
      en:
        cat === 'plush'
          ? 'Top choice for plush/doll-clothing sampling with DXF-AAMA/PLT patterns on 1688 factories.'
          : 'China OEM factory search for molding, enclosures, and small-batch production.',
    },
    xometry: {
      zh: mfg.recommendationReason_zh,
      en: mfg.recommendationReason_en,
    },
  });

  // Stage 4: Crowdfunding
  const cfOrder: OutletId[] =
    cat === 'electronics' || cat === 'hybrid'
      ? ['crowdsupply', 'kickstarter', 'modian', 'xiaomiyoupin', 'indiegogo', 'backerkit', 'makuake']
      : cat === 'plush'
        ? ['modian', 'kickstarter', 'backerkit', 'indiegogo', 'makuake', 'crowdsupply', 'xiaomiyoupin']
        : cat === '3d-print'
          ? ['kickstarter', 'modian', 'backerkit', 'indiegogo', 'makuake', 'crowdsupply', 'xiaomiyoupin']
          : cat === 'mechanical'
            ? ['kickstarter', 'backerkit', 'modian', 'indiegogo', 'makuake', 'xiaomiyoupin', 'crowdsupply']
            : ['crowdsupply', 'kickstarter', 'indiegogo', 'modian', 'xiaomiyoupin', 'backerkit', 'makuake'];
  const cfItems = rankOutlets('crowdfunding', cfOrder, {
    crowdsupply: {
      zh: '开源硬件黄金众筹出口：工程背书强，并由 Mouser 承接全球仓储履约。',
      en: 'Top open-source hardware crowdfunding outlet with built-in Mouser worldwide fulfillment.',
    },
    modian: {
      zh: '国内文创/潮玩/毛绒与极客桌搭冷启动首选，支持中文故事与早鸟解锁档位。',
      en: 'Premier China launchpad for plush, designer maker objects, and desk hardware.',
    },
  });

  // Stage 5: Retail & Digital
  const retailOrder: OutletId[] =
    cat === 'electronics' || cat === 'hybrid'
      ? ['amazon', 'taobao', 'jd', 'tindie', 'douyin_shop', 'lectronz', 'shopify', 'xiaohongshu', 'creem', 'walmart', 'pinduoduo', 'etsy', 'cults3d']
      : cat === '3d-print'
        ? ['etsy', 'taobao', 'xiaohongshu', 'cults3d', 'douyin_shop', 'pinduoduo', 'amazon', 'shopify', 'creem', 'jd', 'walmart', 'tindie', 'lectronz']
        : cat === 'plush'
          ? ['xiaohongshu', 'taobao', 'douyin_shop', 'etsy', 'pinduoduo', 'shopify', 'creem', 'amazon', 'walmart', 'jd', 'cults3d', 'tindie', 'lectronz']
          : cat === 'mechanical'
            ? ['amazon', 'taobao', 'jd', 'etsy', 'shopify', 'douyin_shop', 'xiaohongshu', 'cults3d', 'pinduoduo', 'walmart', 'tindie', 'lectronz', 'creem']
            : ['shopify', 'creem', 'amazon', 'jd', 'taobao', 'tindie', 'lectronz', 'douyin_shop', 'xiaohongshu', 'walmart', 'etsy', 'pinduoduo', 'cults3d'];
  const retailItems = rankOutlets('retail', retailOrder, {
    creem: {
      zh: '中国大陆个人零库存跨境收款首选：售卖商业授权、CAD/固件工程包或云端托管订阅（支持支付宝 CNY 提现）。',
      en: 'Merchant-of-Record global checkout for commercial licenses, CAD/firmware packs, and companion subscriptions.',
    },
    cults3d: {
      zh: '零库存售卖 STL / 3MF / STEP 付费模型图纸包，全球创客 24 小时自助下单。',
      en: 'Zero-inventory digital storefront for print-ready STL/3MF/STEP files worldwide.',
    },
  });

  const stages: Record<OutletStage, StageAnalysis> = {
    pcb: {
      stage: 'pcb',
      applicable: pcbApplicable,
      readiness: pcbGate.fabReady ? 'ready' : pcbApplicable ? 'partial' : 'not_applicable',
      summary_zh: pcbGate.message_zh,
      summary_en: pcbGate.message_en,
      topOutletIds: pcbApplicable ? pcbItems.slice(0, 4).map((i) => i.id) : [],
      outlets: pcbItems,
    },
    print3d: {
      stage: 'print3d',
      applicable: printApplicable,
      readiness: printFiles.length > 0 ? 'ready' : printApplicable ? 'partial' : 'not_applicable',
      summary_zh: has3mf
        ? `检测到 ${printFiles.length} 个 3D 打印文件（含 .3mf 拓竹配置），可直接用 Bambu Studio / 拓竹 MakerWorld 一键自印，或发嘉立创 3D / 未来工场云打印。`
        : printFiles.length > 0
          ? `检测到 ${printFiles.length} 个 STL/STEP 打印文件，可直接导入拓竹 Bambu Studio 切片，或上传嘉立创 3D / Craftcloud 在线云打印。`
          : cat === 'plush'
            ? '本项目为毛绒软体品类，无须 3D 打印件；建议直接切到「CNC · 柔性打样」联系 1688 样衣厂或进入众筹/电商上架。'
            : '当前暂未检测到本地 STL/3MF 文件，可从 GitHub 源码取模型后在拓竹或云打印平台下单。',
      summary_en: has3mf
        ? `Found ${printFiles.length} 3D print file(s) including .3mf Bambu profile — ready for Bambu Studio / MakerWorld or cloud print bureaus.`
        : printFiles.length > 0
          ? `Found ${printFiles.length} STL/STEP model file(s) ready for Bambu Studio slicing or JLC3DP / Craftcloud instant quotes.`
          : cat === 'plush'
            ? 'Soft-goods plush build does not require 3D printing; jump straight to 1688/Thomasnet sampling, crowdfunding, or retail.'
            : 'No local STL/3MF attached yet; grab native 3D models from GitHub for Bambu Studio or cloud printing.',
      topOutletIds: printItems.slice(0, 4).map((i) => i.id),
      outlets: printItems,
    },
    cnc_mfg: {
      stage: 'cnc_mfg',
      applicable: true,
      readiness: hasDirectCad || (cat === 'plush' && hasDxfPltPdf) ? 'ready' : 'partial',
      summary_zh:
        cat === 'plush'
          ? '毛绒/软体项目推荐优先用 1688 源头工厂柔性打样深链（国内）或 Thomasnet 美国定制毛绒厂（海外）询价打样。'
          : mfg.readinessSummary_zh,
      summary_en:
        cat === 'plush'
          ? 'Plush/soft-goods project: use 1688 China sample factories or Thomasnet US custom plush manufacturers.'
          : mfg.readinessSummary_en,
      topOutletIds: cncItems.slice(0, 3).map((i) => i.id),
      outlets: cncItems,
    },
    crowdfunding: {
      stage: 'crowdfunding',
      applicable: true,
      readiness: visualAssets.readyForCampaign ? 'ready' : 'partial',
      summary_zh: visualAssets.readyForCampaign
        ? `已备齐 ${visualAssets.totalImages} 张主图/场景/装配视觉素材与参考成本（BOM ~¥${pricing.bomCostCny}），可一键打包纯英文/纯中文众筹资料包。`
        : `可一键生成众筹故事大纲与建议早鸟价区间（约 ¥${pricing.crowdfundingEarlyBirdCny[0]}–¥${pricing.crowdfundingEarlyBirdCny[1]}），正式提交前建议补充实物原型实拍图。`,
      summary_en: visualAssets.readyForCampaign
        ? `${visualAssets.totalImages} visual assets ready with BOM reference (~$${pricing.bomCostUsd}); export a complete crowdfunding kit in one click.`
        : `Generate a structured crowdfunding kit and early-bird tier table (~$${pricing.crowdfundingEarlyBirdUsd[0]}-$${pricing.crowdfundingEarlyBirdUsd[1]}); add working prototype photos before launch.`,
      topOutletIds: cfItems.slice(0, 4).map((i) => i.id),
      outlets: cfItems,
    },
    retail: {
      stage: 'retail',
      applicable: true,
      readiness: visualAssets.readyForCampaign ? 'ready' : 'partial',
      summary_zh: `覆盖 5 大国内电商 + 6 大海外/开源硬件商城 + 2 大零库存数字变现渠道（Cults3D / Creem），参考零售价 ¥${pricing.retailSuggestedCny[0]}–¥${pricing.retailSuggestedCny[1]} / $${pricing.retailSuggestedUsd[0]}–$${pricing.retailSuggestedUsd[1]}。`,
      summary_en: `13 verified retail & digital outlets (China + Global + Open Hardware + Cults3D/Creem); suggested retail reference $${pricing.retailSuggestedUsd[0]}-$${pricing.retailSuggestedUsd[1]}.`,
      topOutletIds: retailItems.slice(0, 4).map((i) => i.id),
      outlets: retailItems,
    },
  };

  // Pick smart default stage
  let defaultStage: OutletStage = 'print3d';
  if (pcbGate.fabReady) {
    defaultStage = 'pcb';
  } else if (cat === 'electronics') {
    defaultStage = 'pcb';
  } else if (cat === '3d-print') {
    defaultStage = 'print3d';
  } else if (cat === 'plush' || cat === 'mechanical') {
    defaultStage = 'cnc_mfg';
  } else if (cat === 'hybrid') {
    defaultStage = pcbApplicable ? 'pcb' : printFiles.length > 0 ? 'print3d' : 'cnc_mfg';
  } else {
    // online-service
    defaultStage = pcbApplicable ? 'pcb' : 'crowdfunding';
  }

  // Build 4-step relay path summary
  const topPcb = pcbApplicable ? pcbItems[0].id : null;
  const topFab = cat === 'plush' ? cncItems[0].id : printApplicable ? printItems[0].id : cncItems[0].id;
  const fabStage: OutletStage = cat === 'plush' || !printApplicable ? 'cnc_mfg' : 'print3d';
  const topCf = cfItems[0].id;
  const topRetail = retailItems[0].id;

  const pathPartsZh = [
    '设计文件',
    [
      topPcb ? `${OUTLETS[topPcb].displayName_zh}${pcbGate.fabReady ? '(已验真)' : '(待核DRC)'}` : '',
      `${OUTLETS[topFab].displayName_zh}`,
    ]
      .filter(Boolean)
      .join(' + '),
    `${OUTLETS[topCf].displayName_zh} / ${OUTLETS[cfItems[1].id].displayName_zh}`,
    `${OUTLETS[topRetail].displayName_zh} / ${OUTLETS[retailItems[1].id].displayName_zh}`,
  ];
  const pathPartsEn = [
    'Design Files',
    [
      topPcb ? `${OUTLETS[topPcb].displayName_en}${pcbGate.fabReady ? ' (Fab Ready)' : ' (Check DRC)'}` : '',
      `${OUTLETS[topFab].displayName_en}`,
    ]
      .filter(Boolean)
      .join(' + '),
    `${OUTLETS[topCf].displayName_en} / ${OUTLETS[cfItems[1].id].displayName_en}`,
    `${OUTLETS[topRetail].displayName_en} / ${OUTLETS[retailItems[1].id].displayName_en}`,
  ];

  return {
    projectSlug: project.slug,
    category: cat,
    defaultStage,
    pcbGate,
    print3dAssets: {
      has3mf,
      hasStl,
      hasStep,
      hasGlbOnly,
      bambuReady,
      files: printFiles.map(({ name, url, ext }) => ({ name, url, ext })),
    },
    cncMfgAssets: {
      hasDirectCad,
      hasDxfPltPdf,
      cadFiles: cadFiles.map(({ name, url, ext }) => ({ name, url, ext })),
    },
    visualAssets,
    pricing,
    stages,
    recommendedPath: {
      summary_zh: pathPartsZh.join(' → '),
      summary_en: pathPartsEn.join(' -> '),
      relay: [
        {
          stage: 'pcb',
          outletId: topPcb,
          label_zh: topPcb ? OUTLETS[topPcb].displayName_zh : '无 PCB（跳过）',
          label_en: topPcb ? OUTLETS[topPcb].displayName_en : 'No PCB (Skip)',
          status: pcbGate.fabReady ? 'ready' : topPcb ? 'warning' : 'skip',
        },
        {
          stage: fabStage,
          outletId: topFab,
          label_zh: OUTLETS[topFab].displayName_zh,
          label_en: OUTLETS[topFab].displayName_en,
          status: has3mf || hasDirectCad || cat === 'plush' ? 'ready' : 'optional',
        },
        {
          stage: 'crowdfunding',
          outletId: topCf,
          label_zh: `${OUTLETS[topCf].displayName_zh} 等 7 平台`,
          label_en: `${OUTLETS[topCf].displayName_en} + 6 more`,
          status: visualAssets.readyForCampaign ? 'ready' : 'optional',
        },
        {
          stage: 'retail',
          outletId: topRetail,
          label_zh: `${OUTLETS[topRetail].displayName_zh} 等 13 出口`,
          label_en: `${OUTLETS[topRetail].displayName_en} + 12 more`,
          status: visualAssets.readyForCampaign ? 'ready' : 'optional',
        },
      ],
    },
  };
}

// =========================================================================
// DYNAMIC TARGET URL BUILDER
// =========================================================================

export type OutletPackConfig = {
  outlet: OutletId;
  qty?: number;
  process?: string;
  material?: string;
  finish?: string;
  tolerance?: string;
  leadTime?: string;
  notes?: string;
  thomasMode?: 'search' | 'instant_quote';
  // Stage-adaptive options
  pcbAssembly?: 'bare' | 'pcba';
  printTech?: string;
  channelMode?: 'finished' | 'diy_kit' | 'digital';
  targetPrice?: string;
};

function build1688Keywords(project: OutletProjectInput, customProcess?: string): string {
  const cat = project.category;
  if (cat === 'plush') return '毛绒玩具 娃衣 样衣打样 定制代工 源头工厂';
  if (cat === 'electronics') return 'PCBA 贴片 外壳组装 消费电子 OEM 源头工厂';
  if (cat === '3d-print') return '3D打印 手板打样 真空复模 硅胶复模 工厂';
  if (cat === 'mechanical') return 'CNC精密加工 铝合金 钣金打样 五金源头工厂';
  if (cat === 'hybrid') return '智能硬件 外壳注塑 组装代工 OEM 源头工厂';
  if (customProcess && /毛绒|娃衣|软包/.test(customProcess)) return '毛绒玩具 定制打样 源头工厂';
  return '硬件打样 小批量定制 OEM 源头工厂';
}

export function buildOutletTargetUrl(
  outletId: OutletId,
  project: OutletProjectInput,
  config?: Partial<OutletPackConfig>,
  accountPrefs?: Partial<AccountPreferences>,
): string {
  if (isManufacturePlatform(outletId)) {
    return buildVendorTargetUrl(outletId, project, config as Partial<ManufacturingConfig>, accountPrefs);
  }
  if (outletId === 'alibaba_1688') {
    const kw = build1688Keywords(project, config?.process);
    return `https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeURIComponent(kw)}`;
  }
  return OUTLETS[outletId].verifiedUrls.primary;
}

// =========================================================================
// [P24] STRICT SINGLE-LANGUAGE BRIEF GENERATORS (100% PURE EN / 100% PURE ZH)
// =========================================================================

function slugToTitleEn(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function cleanPureChinese(raw: string | null | undefined, fallback: string): string {
  const cleaned = (raw ?? '')
    // Strip any accidental bilingual dividers or internal memo headers
    .replace(/---\s*【[^】]*】[\s\S]*/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function categoryLabelZh(cat: Category): string {
  const map: Record<Category, string> = {
    '3d-print': '3D 打印与结构件',
    plush: '毛绒玩具与软体织物',
    electronics: '开源电子与硬件模块',
    mechanical: '精密机械与传动结构',
    hybrid: '机电一体化智能硬件',
    'online-service': '联网智能硬件与软件服务',
  };
  return map[cat];
}

function categoryLabelEn(cat: Category): string {
  const map: Record<Category, string> = {
    '3d-print': '3D-Printed Functional Design',
    plush: 'Custom Plush & Soft Goods',
    electronics: 'Open-Source Electronics Hardware',
    mechanical: 'Precision Mechanical Assembly',
    hybrid: 'Electro-Mechanical Smart Hardware',
    'online-service': 'Connected Hardware & Companion Software',
  };
  return map[cat];
}

/**
 * Generates a strictly single-language brief honoring [P24]:
 * - briefLang === 'en' -> 100% pure natural English (0 CJK characters guaranteed).
 * - briefLang === 'zh' -> 100% pure natural Chinese (no bilingual side-by-side translation).
 */
export function buildOutletBrief(
  outletId: OutletId,
  project: OutletProjectInput,
  config: Partial<OutletPackConfig> = {},
  options?: { siteOrigin?: string; accountPrefs?: Partial<AccountPreferences> },
): string {
  // 100% backward compatible delegation for R78 US manufacturing platforms
  if (isManufacturePlatform(outletId)) {
    return buildEnglishRfqBrief(project, { ...config, platform: outletId }, options);
  }

  const spec = OUTLETS[outletId];
  const analysis = analyzeProjectOutlets(project);
  const origin = (options?.siteOrigin || 'https://guild.vcorp.ai').replace(/\/+$/, '');
  const qty = Number.isFinite(config.qty) && (config.qty ?? 0) > 0 ? Math.round(config.qty!) : 5;
  const license = project.license || 'MIT';

  if (spec.briefLang === 'en') {
    const titleEn = toPureEnglishText(project.title_en, slugToTitleEn(project.slug));
    const descEn = toPureEnglishText(project.description_en, 'Open-source maker project engineered for repeatable fabrication and real-world use.');
    const notesEn = toPureEnglishText(config.notes, '');
    const projectUrl = `${origin}/en/projects/${project.slug}`;
    const catEn = categoryLabelEn(project.category);
    const bomLines =
      project.bom.length > 0
        ? project.bom.slice(0, 25).map((b, i) => {
            const name = toPureEnglishText(b.name_en, `Component ${i + 1}`);
            const unit = toPureEnglishText(b.unit, 'pcs');
            const lcsc = b.lcsc ? ` | LCSC: ${toPureEnglishText(b.lcsc, '')}` : '';
            return `- [${i + 1}] ${name} x ${b.qty} ${unit}${lcsc}`;
          })
        : ['- Refer to attached BOM.csv and repository files.'];

    const lines: string[] = [];

    if (spec.stage === 'pcb') {
      const pcb = project.engineering_spec?.pcb;
      const assemblyMode = config.pcbAssembly === 'pcba' ? 'PCB Fabrication + Turnkey SMT Assembly (PCBA)' : 'Bare PCB Fabrication';
      lines.push(
        `PCB / PCBA ORDER SPECIFICATION - ${titleEn}`,
        `Target Bureau: ${spec.displayName_en}`,
        `Project Slug: ${project.slug}`,
        '',
      );
      if (!analysis.pcbGate.fabReady) {
        lines.push(
          '*** IMPORTANT ENGINEERING HONESTY NOTICE (PROTOTYPE STATE) ***',
          'This PCB is currently in prototype/preview status (fab_ready is NOT verified true).',
          'Inspect schematic, footprints, DRC/ERC rules, and component part numbers in EasyEDA Pro or KiCad before releasing a production order.',
          '',
        );
      } else {
        lines.push('Engineering Verification Status: 0-ERC / 0-DRC Verified Fab Ready.', '');
      }
      lines.push(
        '1. BOARD & BUILD SPECIFICATION',
        `- Order Mode: ${assemblyMode}`,
        `- Quantity: ${qty} board(s)`,
        `- Board Dimensions: ${toPureEnglishText(pcb?.board_size_mm, 'Per Gerber outline')}`,
        `- Layers: ${pcb?.layers ?? 2}-Layer FR-4`,
        `- Thickness / Copper: ${toPureEnglishText(pcb?.thickness_mm, '1.6 mm')} / ${toPureEnglishText(pcb?.copper_oz, '1 oz')}`,
        `- Surface Finish: ${toPureEnglishText(config.finish || pcb?.surface_finish, DEFAULT_PCB_SURFACE_FINISH)}`,
        `- Lead Time: ${toPureEnglishText(config.leadTime, 'Standard')}`,
        '',
        '2. BILL OF MATERIALS SUMMARY',
        ...bomLines,
      );
      if (notesEn) lines.push('', '3. ADDITIONAL ENGINEERING NOTES', notesEn);
      lines.push(
        '',
        '4. REFERENCE LINKS',
        `- Engineering Page: ${projectUrl}`,
        ...(project.github_url ? [`- Open-Source Repository: ${project.github_url}`] : []),
        '',
        'Please confirm DFM checks, solder-mask clearance, and component stock availability prior to production.',
      );
    } else if (spec.stage === 'print3d') {
      const tech = toPureEnglishText(config.printTech || config.process, analysis.print3dAssets.has3mf ? 'FDM Multi-Color (.3mf Bambu Studio Profile)' : 'Industrial SLA / MJF / FDM 3D Printing');
      const mat = toPureEnglishText(config.material, analysis.print3dAssets.has3mf ? 'PLA+ / PETG (0.20 mm layer, 3 walls, 15% gyroid infill)' : 'PA12 Nylon / Tough Resin / PETG');
      lines.push(
        `3D PRINTING SPECIFICATION - ${titleEn}`,
        `Target Platform: ${spec.displayName_en}`,
        `Project Slug: ${project.slug}`,
        '',
        '1. PROJECT SUMMARY',
        descEn.slice(0, 600),
        '',
        '2. PRINT SETTINGS & MATERIAL',
        `- Technology / Workflow: ${tech}`,
        `- Material & Slicer Baseline: ${mat}`,
        `- Target Quantity: ${qty} set(s)`,
        `- Surface Finish: ${toPureEnglishText(config.finish, 'As-printed clean finish / media blasted')}`,
        `- 3MF Profile Included: ${analysis.print3dAssets.has3mf ? 'Yes (ready for Bambu Studio / AMS)' : 'No (use STL/STEP files and verify orientation)'}`,
        '',
        '3. INCLUDED 3D FILES',
        ...(analysis.print3dAssets.files.length > 0
          ? analysis.print3dAssets.files.slice(0, 20).map((f) => `- ${toPureEnglishText(f.name, `model.${f.ext}`)} (.${f.ext.toUpperCase()})`)
          : ['- Fetch native STL/3MF/STEP files from the GitHub repository link below.']),
      );
      if (notesEn) lines.push('', '4. PRINT NOTES', notesEn);
      lines.push(
        '',
        '5. LICENSE & LINKS',
        `- Open-Source License: ${toPureEnglishText(license, 'MIT')}`,
        `- Project Page: ${projectUrl}`,
        ...(project.github_url ? [`- GitHub Source: ${project.github_url}`] : []),
      );
    } else if (spec.stage === 'crowdfunding') {
      const [ebLow, ebHigh] = analysis.pricing.crowdfundingEarlyBirdUsd;
      const [rtLow, rtHigh] = analysis.pricing.retailSuggestedUsd;
      lines.push(
        `CROWDFUNDING CAMPAIGN LAUNCH KIT - ${titleEn}`,
        `Target Platform: ${spec.displayName_en}`,
        `Category: ${catEn}`,
        '',
        '1. CAMPAIGN HEADLINE & SUBTITLE',
        `- Title: ${titleEn} - Open-Source ${catEn}`,
        `- Subtitle: Engineered from CAD to production with transparent BOM, repairable architecture, and community-ready files.`,
        '',
        '2. CAMPAIGN STORY OUTLINE',
        `- The Problem & Inspiration: ${descEn.slice(0, 500)}`,
        '- What Makes It Different: Fully documented open-source engineering, modular hardware, and clear step-by-step assembly.',
        `- Hardware & Visual Proof: ${analysis.visualAssets.totalImages} visual asset(s) available; pair with a live working prototype demo video.`,
        `- Open-Source Commitment: Released under ${toPureEnglishText(license, 'MIT')} license.`,
        '',
        '3. REFERENCE REWARD TIERS (ESTIMATE ONLY)',
        `- Tier 1 (Digital / Maker Supporter): $9 - $19 (CAD files, build guide & community credit)`,
        `- Tier 2 (Super Early Bird): $${ebLow} - $${ebHigh} (First batch unit, limited quantity)`,
        `- Tier 3 (Early Bird / Standard): $${rtLow} - $${rtHigh} (Full kit or assembled unit)`,
        `- Tier 4 (Dual / Studio Pack): $${Math.round(ebLow * 1.85)} - $${Math.round(ebHigh * 1.85)} (2x units + spare parts)`,
        `- Pricing Note: ${analysis.pricing.disclaimer_en}`,
        '',
        '4. RISKS, COMPLIANCE & FULFILLMENT CHECKLIST',
        '- Confirm golden sample sign-off before campaign launch and buffer 3-4 weeks for tooling/shipping.',
        '- Check regional certifications (FCC/CE/RoHS/UL for electronics; CPSIA/EN71 for plush/toys; TELEC/PSE for Japan).',
        '- Factor in platform fees (5-8%), payment processing (~3%), packaging, and international VAT/duties.',
      );
      if (notesEn) lines.push('', '5. CUSTOM CAMPAIGN NOTES', notesEn);
      lines.push(
        '',
        '6. REFERENCE LINKS',
        `- Creative Guild Project: ${projectUrl}`,
        ...(project.github_url ? [`- GitHub Source: ${project.github_url}`] : []),
      );
    } else {
      // retail (global EN)
      const [rtLow, rtHigh] = analysis.pricing.retailSuggestedUsd;
      const mode =
        config.channelMode === 'digital' || outletId === 'cults3d' || outletId === 'creem'
          ? 'Digital Files / Commercial License (Zero-Inventory)'
          : config.channelMode === 'diy_kit'
            ? 'DIY Maker Hardware Kit'
            : 'Finished Assembled Product';
      lines.push(
        `ECOMMERCE & DIGITAL LISTING KIT - ${titleEn}`,
        `Target Storefront: ${spec.displayName_en}`,
        `Product Format: ${mode}`,
        '',
        '1. OPTIMIZED LISTING TITLE',
        `${titleEn} | ${catEn} | Open-Source Engineered (${toPureEnglishText(license, 'MIT')})`,
        '',
        '2. FIVE CORE SELLING POINTS (BULLETS)',
        `- Engineered for Real-World Use: ${descEn.slice(0, 220)}`,
        `- Transparent Bill of Materials: Built around ${project.bom.length || 'standard'} documented, serviceable components.`,
        `- Repairable & Customizable: Full open-source CAD and assembly documentation under ${toPureEnglishText(license, 'MIT')}.`,
        `- Quality-Checked Design: Multi-phase engineering workflow from design through manufacturing.`,
        `- Ideal for Makers & Enthusiasts: Ready for immediate desktop, studio, or workshop deployment.`,
        '',
        '3. PRODUCT DESCRIPTION & IN-THE-BOX OUTLINE',
        descEn.slice(0, 600),
        '',
        '4. SEO KEYWORDS & TAGS',
        `${titleEn}, ${catEn}, open source hardware, maker kit, custom engineered, DIY build, workshop gear`,
        '',
        '5. PRICING & COMPLIANCE CHECKLIST',
        `- Suggested Retail Reference: ${toPureEnglishText(config.targetPrice, `$${rtLow} - $${rtHigh}`)} (${analysis.pricing.disclaimer_en})`,
        '- Verify UPC/GTIN, shipping weights, marketplace referral/FBA fees, and safety certifications before publishing.',
        `- Reference Page: ${projectUrl}`,
        ...(project.github_url ? [`- Documentation & Source: ${project.github_url}`] : []),
      );
      if (notesEn) lines.push('', '6. CUSTOM SELLER NOTES', notesEn);
    }

    // Strict [P24] final sanitizer: guarantee 0 CJK chars in every English outlet brief
    return toPureEnglishText(lines.join('\n'), `Outlet specification for ${slugToTitleEn(project.slug)}`);
  }

  // =========================================================================
  // PURE NATURAL CHINESE BRIEF (briefLang === 'zh', [P24])
  // =========================================================================
  const titleZh = cleanPureChinese(project.title_zh, project.slug);
  const descZh = cleanPureChinese(project.description_zh, '开源创客工程项目，含完整物料清单、设计资料与装配说明。');
  const notesZh = cleanPureChinese(config.notes, '');
  const projectUrlZh = `${origin}/zh/projects/${project.slug}`;
  const catZh = categoryLabelZh(project.category);

  const bomLinesZh =
    project.bom.length > 0
      ? project.bom.slice(0, 25).map((b, i) => {
          const name = cleanPureChinese(b.name_zh, `物料 ${i + 1}`);
          const unit = cleanPureChinese(b.unit, '件');
          const lcsc = b.lcsc ? ` | 立创料号: ${b.lcsc}` : '';
          return `- [${i + 1}] ${name} × ${b.qty} ${unit}（参考单价 ¥${b.unit_price}）${lcsc}`;
        })
      : ['- 请参阅附件 BOM.csv 与项目源码资料。'];

  const zhLines: string[] = [];

  if (spec.stage === 'pcb') {
    const pcb = project.engineering_spec?.pcb;
    const modeZh = config.pcbAssembly === 'pcba' ? 'PCB 打板 + SMT 贴片组装' : 'PCB 裸板打样';
    zhLines.push(
      `【PCB 打板与贴片规格书】${titleZh}`,
      `目标平台：${spec.displayName_zh}`,
      `项目编号：${project.slug}`,
      '',
    );
    if (!analysis.pcbGate.fabReady) {
      zhLines.push(
        '【重要工程诚实告警 · 原型预览态】',
        '当前项目 PCB 尚未通过量产验真（非 Fab Ready 状态），严禁直接批量投产！',
        '下单前请务必先在嘉立创 EDA Pro 或 KiCad 中逐项核对原理图、封装尺寸、DRC/ERC 报错与立创商城料号库存。',
        '',
      );
    } else {
      zhLines.push('【工程验真状态】已通过 0-ERC / 0-DRC 投板验真，可直接提交嘉立创打板/贴片。', '');
    }
    zhLines.push(
      '一、制板工艺参数',
      `- 下单方式：${modeZh}`,
      `- 打样数量：${qty} 片`,
      `- 板框尺寸：${pcb?.board_size_mm || '以 Gerber 外框为准'}`,
      `- 层数与基材：${pcb?.layers ?? 2} 层 FR-4`,
      `- 板厚与铜厚：${pcb?.thickness_mm || '1.6 mm'} / ${pcb?.copper_oz || '1 oz'}`,
      `- 表面处理：${config.finish || pcb?.surface_finish || '沉金或无铅喷锡'}`,
      `- 期望交期：${config.leadTime || '标准交期'}`,
      '',
      '二、关键物料清单摘要',
      ...bomLinesZh,
    );
    if (notesZh) zhLines.push('', '三、补充工程备注', notesZh);
    zhLines.push(
      '',
      '四、工程资料链接',
      `- 创客公会项目页：${projectUrlZh}`,
      ...(pcb?.lceda_url ? [`- 嘉立创 EDA Pro 云端工程：${pcb.lceda_url}`] : []),
      ...(project.github_url ? [`- 开源仓库地址：${project.github_url}`] : []),
    );
  } else if (spec.stage === 'print3d') {
    const techZh = config.printTech || (analysis.print3dAssets.has3mf ? '拓竹 FDM 多色/单色（含 .3mf 配置）' : '工业级 SLA 光固化 / SLS 尼龙 / 桌面 FDM');
    const matZh = config.material || (analysis.print3dAssets.has3mf ? 'PLA+ 或 PETG（建议层高 0.20 mm，3 层壁厚，15% 螺旋填充）' : '高韧 9600 光固化树脂 / PA12 尼龙');
    zhLines.push(
      `【3D 打印生产与切片说明】${titleZh}`,
      `目标平台：${spec.displayName_zh}`,
      `项目编号：${project.slug}`,
      '',
      '一、项目简介',
      descZh.slice(0, 600),
      '',
      '二、推荐打印工艺与参数',
      `- 打印方式：${techZh}`,
      `- 推荐材料与切片建议：${matZh}`,
      `- 计划数量：${qty} 套`,
      `- 后处理要求：${config.finish || '常规去支撑与表面打磨清洁'}`,
      `- 拓竹 3MF 配置状态：${analysis.print3dAssets.has3mf ? '已含 .3mf 文件，支持 Bambu Studio 拿来即打' : '当前为 STL/STEP 模型，请在切片软件中核对摆放面与支撑'}`,
      '',
      '三、关联 3D 文件清单',
      ...(analysis.print3dAssets.files.length > 0
        ? analysis.print3dAssets.files.slice(0, 20).map((f) => `- ${f.name}（.${f.ext.toUpperCase()}）`)
        : ['- 请通过下方开源仓库获取最新 STL / 3MF / STEP 源文件。']),
    );
    if (notesZh) zhLines.push('', '四、补充打印要求', notesZh);
    zhLines.push(
      '',
      '五、开源协议与项目地址',
      `- 开源协议：${license}`,
      `- 项目详情页：${projectUrlZh}`,
      ...(project.github_url ? [`- 开源源码仓库：${project.github_url}`] : []),
    );
  } else if (spec.stage === 'cnc_mfg') {
    const isPlush = project.category === 'plush';
    zhLines.push(
      `【${isPlush ? '毛绒软体柔性打样询价单' : 'CNC / 工业加工打样询价单'}】${titleZh}`,
      `目标渠道：${spec.displayName_zh}`,
      `项目编号：${project.slug}`,
      '',
      '一、产品概述',
      descZh.slice(0, 600),
      '',
      '二、加工与打样要求',
      `- 核心工艺：${config.process || (isPlush ? '定制毛绒玩具/娃衣裁剪、刺绣与充棉缝制' : 'CNC 精密铣削加工 / 钣金折弯')}`,
      `- 材料规格：${config.material || (isPlush ? '超柔短毛绒/水晶超柔 + 优质 PP 棉填充' : '6061-T6 铝合金 / 304 不锈钢 / POM')}`,
      `- 表面/缝制工艺：${config.finish || (isPlush ? '精密机绣 + 暗缝封口 + 牢固水洗标' : '喷砂阳极氧化或拉丝处理')}`,
      `- 尺寸公差：${config.tolerance || (isPlush ? '软体裁片常规公差 ±3 mm，按 1:1 纸格放样' : '国标未注公差 ±0.10 mm')}`,
      `- 打样与首批数量：首样 ${qty} 套（请同步报 50 / 200 / 500 套阶梯大货单价）`,
      `- 期望交期：${config.leadTime || '5–10 个工作日'}`,
      ...(isPlush ? ['- 纸格说明：如有 DXF-AAMA / PLT / 1:1 A4 PDF 裁片图纸请按 1:1 比例打样，并反馈样衣费是否可抵扣大货款。'] : []),
      '',
      '三、物料清单摘要',
      ...bomLinesZh,
    );
    if (notesZh) zhLines.push('', '四、补充技术说明', notesZh);
    zhLines.push(
      '',
      '五、资料链接与报价请求',
      `- 创客公会项目页：${projectUrlZh}`,
      ...(project.github_url ? [`- 开源设计仓库：${project.github_url}`] : []),
      '请回复打样费、大货起订量（MOQ）、阶梯单价、打样周期及工艺优化建议，谢谢！',
    );
  } else if (spec.stage === 'crowdfunding') {
    const [ebLow, ebHigh] = analysis.pricing.crowdfundingEarlyBirdCny;
    const [rtLow, rtHigh] = analysis.pricing.retailSuggestedCny;
    zhLines.push(
      `【国内众筹立项与页面大纲】${titleZh}`,
      `目标平台：${spec.displayName_zh}`,
      `所属品类：${catZh}`,
      '',
      '一、项目主标题与一句话卖点',
      `- 推荐标题：${titleZh}｜开源共创${catZh}`,
      `- 副标题：从设计图纸到可量产成品的全流程开源作品，支持玩家二次改装与配件扩展。`,
      '',
      '二、众筹详情页故事结构',
      `- 痛点与设计初衷：${descZh.slice(0, 500)}`,
      '- 核心差异化亮点：公开完整物料清单与装配逻辑，结构扎实、维护便捷、细节经得起推敲。',
      `- 视觉与实样素材：当前已汇总 ${analysis.visualAssets.totalImages} 张工程与场景图，建议上线前补充 30 秒实物运转演示视频。`,
      `- 开源商业说明：遵循 ${license} 开源协议，众筹交付经过质检的严选套件或成品整机。`,
      '',
      '三、建议众筹档位规划（估算参考）',
      `- 档位一（创客支持档）：¥29 – ¥59（专属周边 / 电子装配手册 / 致谢名单）`,
      `- 档位二（超级早鸟档）：¥${ebLow} – ¥${ebHigh}（限量首发特惠价，拉动首日转化）`,
      `- 档位三（标准早鸟档）：¥${rtLow} – ¥${rtHigh}（完整成品或高配套件）`,
      `- 档位四（双人分享/工作室套装）：¥${Math.round(ebLow * 1.85)} – ¥${Math.round(ebHigh * 1.85)}（两套组合 + 易损件备品包）`,
      `- 成本参考提示：${analysis.pricing.disclaimer_zh}`,
      '',
      '四、上线前风险与合规自检清单',
      '- 确认工程样机已通过连续稳定性与跌落/包装测试，为量产排期预留 2–3 周缓冲期。',
      '- 核查国内强制认证需求（带电源/无线电产品关注 3C/SRRC，毛绒玩具关注 GB 6675）。',
      '- 核算平台服务费、快递包装成本、售后备品率及发票税负。',
    );
    if (notesZh) zhLines.push('', '五、补充众筹规划备注', notesZh);
    zhLines.push(
      '',
      '六、项目资料入口',
      `- 创客公会项目页：${projectUrlZh}`,
      ...(project.github_url ? [`- 开源工程仓库：${project.github_url}`] : []),
    );
  } else {
    // retail (China ZH)
    const [rtLow, rtHigh] = analysis.pricing.retailSuggestedCny;
    const modeZh =
      config.channelMode === 'diy_kit'
        ? 'DIY 创客组装套件'
        : config.channelMode === 'digital'
          ? '数字图纸与配套资料'
          : '成品现货 / 定制成品';
    zhLines.push(
      `【国内电商上架详情页文案包】${titleZh}`,
      `目标平台：${spec.displayName_zh}`,
      `售卖形态：${modeZh}`,
      '',
      '一、平台推荐商品标题（30 字精炼结构）',
      `${titleZh} ${catZh} 创客原创设计 桌面实用好物 ${modeZh}`,
      '',
      '二、五大核心卖点（主图与首屏提炼）',
      `1. 原创工程级设计：${descZh.slice(0, 180)}`,
      `2. 透明扎实选料：全机涵盖 ${project.bom.length || '精选'} 项规范物料，做工与耐用度远超普通公模。`,
      `3. 易维护可扩展：附清晰装配说明与开源资料（${license}），支持玩家按需升级配件。`,
      '4. 多场景颜值在线：兼顾日常实用性与桌面氛围感，自用或送给极客朋友皆宜。',
      '5. 严选发货质检：出货前逐套核对配件完整性，降低售后沟通成本。',
      '',
      '三、详情页模块排布建议',
      '- 首屏：高清场景图 + 一句话解决什么痛点 + 核心参数对比。',
      '- 中段：拆解图 / 内部做工细节 + 尺寸对比图 + 套件清单。',
      '- 尾屏：常见问题解答、发货周期说明、售后保修承诺。',
      '',
      '四、搜索推荐关键词',
      `${titleZh}、${catZh}、创客礼物、桌搭好物、原创定制、极客装备`,
      '',
      '五、定价与上架合规自检',
      `- 建议零售价参考：${config.targetPrice || `¥${rtLow} – ¥${rtHigh}`}（${analysis.pricing.disclaimer_zh}）`,
      '- 上架前请自查平台类目资质、运费模板、7 天无理由/定制发货时效以及 3C/质检合规要求。',
      `- 创客公会项目页：${projectUrlZh}`,
      ...(project.github_url ? [`- 开源文档地址：${project.github_url}`] : []),
    );
    if (notesZh) zhLines.push('', '六、店铺补充备注', notesZh);
  }

  return cleanPureChinese(zhLines.join('\n'), `${titleZh} 出口规格说明`);
}

/**
 * Generates the Prototype Warning file text packed into PCB ZIPs whenever fab_ready !== true ([P27]).
 */
export function buildPcbPrototypeWarningText(project: OutletProjectInput, briefLang: OutletBriefLang): string {
  if (briefLang === 'en') {
    const titleEn = toPureEnglishText(project.title_en, slugToTitleEn(project.slug));
    return toPureEnglishText(
      [
        `PROTOTYPE PCB ENGINEERING WARNING - ${titleEn}`,
        '========================================================================',
        'STATUS: PROTOTYPE / PREVIEW ONLY (fab_ready is NOT verified true)',
        '',
        'DO NOT release this archive directly to mass production without manual review.',
        'Before ordering boards or SMT assembly, you MUST:',
        '1. Open the schematic and PCB layout in EasyEDA Pro or KiCad.',
        '2. Run full Electrical Rules Check (ERC) and Design Rules Check (DRC) with zero unresolved errors.',
        '3. Verify all component footprints, pin-1 polarities, voltage ratings, and LCSC/distributor part numbers.',
        '4. Inspect board outline, mounting holes, and mechanical clearance against the enclosure CAD.',
        '5. Order a small prototype batch (e.g. 5 pcs) and complete bench power-up verification first.',
        '',
      ].join('\n'),
      'PROTOTYPE PCB WARNING - VERIFY DRC AND ERC BEFORE FABRICATION.',
    );
  }
  const titleZh = cleanPureChinese(project.title_zh, project.slug);
  return [
    `【原型板工程诚实告警】${titleZh}`,
    '========================================================================',
    '当前状态：预览原型态（未通过 0-ERC/0-DRC 投产验真，fab_ready ≠ true）',
    '',
    '请勿直接将本包送交批量投产！在嘉立创或其他板厂下单前，您必须先完成以下核验：',
    '1. 在嘉立创 EDA Pro 或 KiCad 中打开完整原理图与 PCB 文件。',
    '2. 运行完整的电气规则检查（ERC）与设计规则检查（DRC），确保所有报错归零。',
    '3. 逐项核对器件封装、极性丝印、耐压功率与立创商城料号库存。',
    '4. 核对板框尺寸、定位孔距及与 3D 外壳的装配干涉余量。',
    '5. 首次务必按小批量（如 5 片）打样并完成实物上电台架测试后再放大批量。',
    '',
  ].join('\n');
}

export function buildOutletPackDownloadUrl(
  slug: string,
  outletId: OutletId,
  params?: Partial<Omit<OutletPackConfig, 'outlet'>>,
  format?: 'manifest' | 'overview',
): string {
  const qs = new URLSearchParams();
  qs.set('platform', outletId);
  if (format) qs.set('format', format);
  if (params?.process) qs.set('process', params.process);
  if (params?.material) qs.set('material', params.material);
  if (params?.finish) qs.set('finish', params.finish);
  if (params?.tolerance) qs.set('tolerance', params.tolerance);
  if (params?.qty) qs.set('qty', String(params.qty));
  if (params?.leadTime) qs.set('leadTime', params.leadTime);
  if (params?.notes) qs.set('notes', params.notes);
  if (params?.thomasMode) qs.set('thomasMode', params.thomasMode);
  if (params?.pcbAssembly) qs.set('pcbAssembly', params.pcbAssembly);
  if (params?.printTech) qs.set('printTech', params.printTech);
  if (params?.channelMode) qs.set('channelMode', params.channelMode);
  if (params?.targetPrice) qs.set('targetPrice', params.targetPrice);
  return `/api/projects/${encodeURIComponent(slug)}/outlet-pack?${qs.toString()}`;
}

/**
 * Unified Bookmarklet v2.0 covering all 41 whitelisted domains across the 5 stages.
 * Strict zero-trust: never touches passwords, cookies, CAPTCHAs, or Submit/Checkout/Publish buttons.
 */
export function buildUnifiedBookmarkletCode(origin = 'https://guild.vcorp.ai'): string {
  const safeOrigin = sanitizeExternalHttpsUrl(origin) ?? 'https://guild.vcorp.ai';
  const hostPattern =
    '(^|\\.)(xometry\\.com|mfg\\.com|thomasnet\\.com|jlc\\.com|jlcpcb\\.com|jlc-3dp\\.cn|jlc3dp\\.com|jlc-cnc\\.com|jlccnc\\.com|pcbway\\.com|seeedstudio\\.com|oshpark\\.com|nextpcb\\.com|aisler\\.net|elecrow\\.com|makerworld\\.com|makerworld\\.com\\.cn|wenext\\.cn|craftcloud3d\\.com|printables\\.com|1688\\.com|kickstarter\\.com|indiegogo\\.com|crowdsupply\\.com|backerkit\\.com|modian\\.com|xiaomiyoupin\\.com|makuake\\.com|taobao\\.com|jd\\.com|pinduoduo\\.com|xiaohongshu\\.com|jinritemai\\.com|amazon\\.com|walmart\\.com|etsy\\.com|shopify\\.com|tindie\\.com|lectronz\\.com|cults3d\\.com|creem\\.io)$';
  const script = `(function(){var id='cg-outlet-bm';var old=document.getElementById(id);if(old){old.remove();return;}var host=location.hostname;var ok=new RegExp('${hostPattern}','i').test(host);if(!ok){alert('Creative Guild Outlet Helper only runs on verified manufacturing, crowdfunding & retail outlet domains.');return;}var box=document.createElement('div');box.id=id;box.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483646;width:312px;background:#112a23;color:#e5eeea;border:1px solid #54c7a5;border-radius:12px;padding:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.35)';box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>Creative Guild Outlet Helper v2</strong><button id="cg-bm-x" style="background:none;border:0;color:#9ab0a7;cursor:pointer;font-size:16px">&times;</button></div><p style="margin:0 0 8px;color:#9ab0a7;font-size:12px">Zero-trust assistant active on '+host+'. Never touches passwords, CAPTCHA, or Submit/Publish.</p><div style="display:flex;flex-direction:column;gap:6px"><button id="cg-bm-hl" style="padding:7px 10px;border-radius:6px;border:0;background:#54c7a5;color:#06211a;font-weight:600;cursor:pointer">Highlight Upload Zone</button><button id="cg-bm-log" style="padding:7px 10px;border-radius:6px;border:1px solid #54c7a5;background:transparent;color:#e5eeea;cursor:pointer">Log Progress Back to Guild</button></div>';document.body.appendChild(box);document.getElementById('cg-bm-x').onclick=function(){box.remove();};document.getElementById('cg-bm-hl').onclick=function(){var el=document.querySelector('input[type=file]')||document.querySelector('[class*=dropzone i],[class*=upload i]');if(!el){alert('No upload zone found yet.');return;}var target=el.offsetParent?el:el.parentElement||el;target.scrollIntoView({behavior:'smooth',block:'center'});target.style.outline='3px solid #54c7a5';target.style.outlineOffset='4px';};document.getElementById('cg-bm-log').onclick=function(){window.open('${safeOrigin}/zh/manufacture?quote_url='+encodeURIComponent(location.href),'_blank','noopener');};})();`;
  return `javascript:${script}`;
}

// Re-export helpers for convenience
export {
  DEFAULT_ACCOUNT_PREFS,
  sanitizeExternalHttpsUrl,
  sanitizeMfgPrivateRfqUrl,
  type AccountPreferences,
  type AccountReadyState,
  type EngineeringSpec,
  type ManufacturePlatformId,
  type PhaseKey,
};
