import type { EngineeringSpec } from './engineering.ts';
import type { Category, PhaseKey } from './taxonomy.ts';

export const MANUFACTURE_PLATFORMS = ['xometry', 'mfg', 'thomasnet'] as const;
export type ManufacturePlatformId = (typeof MANUFACTURE_PLATFORMS)[number];

export const ACCOUNT_READY_STATES = ['not_registered', 'registered', 'logged_in'] as const;
export type AccountReadyState = (typeof ACCOUNT_READY_STATES)[number];

export const ORDER_STATUSES = ['preparing', 'uploaded', 'rfq_sent', 'quoted', 'ordered', 'delivered'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type PlatformDomHint = {
  status: 'verified' | 'fallback';
  selector: string;
  notes: string;
};

export type PlatformRfqField = {
  field: string;
  stage?: string;
  required: boolean;
  type: string;
  notes?: string;
};

export type PlatformSpec = {
  id: ManufacturePlatformId;
  displayName: string;
  role_zh: string;
  role_en: string;
  summary_zh: string;
  summary_en: string;
  verifiedUrls: {
    home: string;
    quoteOrRfq: string;
    loginEntry: string;
    signup: string;
    accountDashboard?: string;
    buyerLanding?: string;
    partialRfq?: string;
    privateRfqDocs?: string;
    supplierDirectory?: string;
    searchTemplate?: string;
    help: string;
    kbUpload?: string;
  };
  authMethods_zh: string[];
  authMethods_en: string[];
  captchaNote_zh: string;
  captchaNote_en: string;
  supportedCadFormats: string[];
  directUploadExtensions: readonly string[];
  maxFileSizeMb: number;
  maxFileSizeHint_zh: string;
  maxFileSizeHint_en: string;
  processes: string[];
  rfqFormFields: PlatformRfqField[];
  domHints: Record<string, PlatformDomHint>;
  accountOnboardingSteps_zh: string[];
  accountOnboardingSteps_en: string[];
  orderWalkthroughSteps_zh: string[];
  orderWalkthroughSteps_en: string[];
};

export type ProcessPreset = {
  id: string;
  label_en: string;
  label_zh: string;
  thomasQuery: string;
  materials: string[];
  finishes: string[];
  tolerances: string[];
};

export type ManufacturingConfig = {
  platform: ManufacturePlatformId;
  process: string;
  material: string;
  finish: string;
  tolerance: string;
  qty: number;
  leadTime: string;
  notes: string;
  thomasMode?: 'search' | 'instant_quote';
};

export type AccountPreferences = {
  accounts: Record<ManufacturePlatformId, AccountReadyState>;
  outletAccounts?: Record<string, AccountReadyState>;
  mfgPrivateRfqUrl: string;
  defaultZip: string;
  defaultRegion: string;
  defaultCurrency: 'USD' | 'CNY' | 'EUR';
  defaultTolerance: string;
};

export type TrackedOrderStage = 'pcb' | 'print3d' | 'cnc_mfg' | 'crowdfunding' | 'retail';

export type TrackedOrderConfig = Omit<ManufacturingConfig, 'platform'> & {
  platform: string;
  pcbAssembly?: 'bare' | 'pcba';
  printTech?: string;
  channelMode?: 'finished' | 'diy_kit' | 'digital';
  targetPrice?: string;
};

export type TrackedOrder = {
  id: string;
  projectSlug: string;
  projectTitleZh: string;
  projectTitleEn: string;
  platform: string;
  stage?: TrackedOrderStage;
  status: OrderStatus;
  config: TrackedOrderConfig;
  targetUrl: string;
  quoteUrl: string;
  quoteAmount: string;
  quoteLeadTime: string;
  orderNotes: string;
  stepsDone: [boolean, boolean, boolean, boolean, boolean];
  createdAt: string;
  updatedAt: string;
};

export type ManufacturingProjectInput = {
  slug: string;
  title_zh: string;
  title_en: string;
  description_zh?: string;
  description_en?: string;
  category: Category;
  github_url?: string | null;
  phases: Array<{
    key: PhaseKey;
    model_url?: string | null;
    files: Array<{ name: string; url: string }>;
  }>;
  bom: Array<{
    name_zh: string;
    name_en: string;
    qty: number;
    unit: string;
    unit_price: number;
    url?: string;
    designator?: string;
    footprint?: string;
    smt_lib?: string;
    side?: string;
    lcsc?: string;
    lcsc_url?: string;
  }>;
  engineering_spec?: EngineeringSpec | null;
};

export type ManufacturingFileInfo = {
  name: string;
  sanitizedFilename: string;
  url: string;
  ext: string;
  source: 'phase_model' | 'phase_file' | 'pcb_fab';
  phaseKey?: PhaseKey;
  isLocalAsset: boolean;
  directCadReady: boolean;
  previewOnly: boolean;
  supportingDoc: boolean;
  compatiblePlatforms: ManufacturePlatformId[];
  note_zh: string;
  note_en: string;
};

export type ProjectManufacturingAnalysis = {
  shouldShow: boolean;
  recommendedPlatform: ManufacturePlatformId;
  recommendationReason_zh: string;
  recommendationReason_en: string;
  readiness: 'ready' | 'partial' | 'source_needed';
  readinessSummary_zh: string;
  readinessSummary_en: string;
  hasJlcpcbSection: boolean;
  files: ManufacturingFileInfo[];
  directCadFiles: ManufacturingFileInfo[];
  previewOnlyFiles: ManufacturingFileInfo[];
  supportingFiles: ManufacturingFileInfo[];
  platformCompatibility: Record<
    ManufacturePlatformId,
    {
      compatibleCount: number;
      ready: boolean;
      note_zh: string;
      note_en: string;
    }
  >;
  warnings_zh: string[];
  warnings_en: string[];
  defaultConfig: ManufacturingConfig;
  thomasSearchQuery: string;
};

export const PROCESS_PRESETS: ProcessPreset[] = [
  {
    id: 'cnc-machining',
    label_en: 'CNC Machining (3-Axis / 5-Axis Milling & Turning)',
    label_zh: 'CNC 机加工（三轴/五轴铣削与车削）',
    thomasQuery: 'CNC Machining',
    materials: [
      'Aluminum 6061-T6',
      'Aluminum 7075-T6',
      'Stainless Steel 304 / 316L',
      'Acetal / Delrin (POM)',
      'Brass C360',
    ],
    finishes: [
      'Bead Blast + Clear Anodize (Type II)',
      'Black Anodize (Type II)',
      'As-Machined (Ra 3.2 um / 125 uin)',
      'Hard Anodize (Type III)',
      'Passivation (Stainless)',
    ],
    tolerances: [
      'ISO 2768-m (+/- 0.125 mm / +/- 0.005 in)',
      'ISO 2768-f (+/- 0.05 mm / +/- 0.002 in)',
      'Tight Precision (+/- 0.025 mm / +/- 0.001 in)',
    ],
  },
  {
    id: '3d-printing-plastic',
    label_en: 'Industrial 3D Printing - Plastic (MJF / SLS / SLA / FDM)',
    label_zh: '工业级塑料 3D 打印（MJF / SLS / SLA / FDM）',
    thomasQuery: '3D Printing',
    materials: [
      'Nylon 12 (PA12 - MJF / SLS)',
      'PETG / ABS-M30 (FDM)',
      'Tough Resin / Accura Xtreme (SLA)',
      'Carbon-Fiber Nylon (PA12-CF)',
      'TPU 90A Flexible',
    ],
    finishes: [
      'As-Printed (Media Blasted)',
      'Dyed Black + Bead Blast',
      'Vapor Smoothed (Watertight Matte)',
      'Sanded & Clear Coat',
    ],
    tolerances: [
      'Standard 3D Print (+/- 0.20 mm or +/- 0.3%)',
      'High-Resolution SLA (+/- 0.10 mm)',
      'Functional Fit (+/- 0.15 mm)',
    ],
  },
  {
    id: 'sheet-metal',
    label_en: 'Sheet Metal Fabrication (Laser Cutting & CNC Bending)',
    label_zh: '钣金加工（激光切割与数控折弯）',
    thomasQuery: 'Sheet Metal Fabrication',
    materials: [
      'Aluminum 5052-H32 (1.5 mm / 2.0 mm)',
      'Cold Rolled Steel 1008 / 1018',
      'Stainless Steel 304 (1.5 mm)',
      'Galvanized Steel',
    ],
    finishes: [
      'Powder Coat (Matte Black)',
      'Clear Chromate Conversion',
      'Brushed / Grained Finish',
      'As-Fabricated',
    ],
    tolerances: [
      'ISO 2768-m (Cut +/- 0.15 mm, Bend +/- 0.5 deg)',
      'Tight Sheet Metal (+/- 0.10 mm)',
    ],
  },
  {
    id: 'pcb-assembly',
    label_en: 'PCB Fabrication & Turnkey Assembly (PCBA)',
    label_zh: 'PCB 制板与 SMT 贴片组装（PCBA）',
    thomasQuery: 'PCB Assembly',
    materials: [
      'FR-4 TG150 4-Layer (1.6 mm, 1 oz Cu)',
      'FR-4 TG135 2-Layer (1.6 mm, 1 oz Cu)',
      'Aluminum Core MCPCB',
      'Polyimide Flex PCB',
    ],
    finishes: [
      'ENIG (Electroless Nickel Immersion Gold)',
      'Lead-Free HASL',
      'OSP',
    ],
    tolerances: [
      'IPC-A-610 Class 2 Standard',
      'IPC-A-610 Class 3 High-Reliability',
    ],
  },
  {
    id: 'custom-plush',
    label_en: 'Custom Plush & Soft Goods Cut-and-Sew Manufacturing',
    label_zh: '定制毛绒与软体织物裁剪缝制',
    thomasQuery: 'Custom Plush Manufacturing',
    materials: [
      'Minky Plush / Crystal Velboa + PP Cotton Fill',
      'Organic Cotton Fleece + Recycled Polyfill',
      'Short Pile Faux Fur + Felt Accents',
    ],
    finishes: [
      'Machine Embroidery + Reinforced Safety Seams',
      'Sublimation Print + Hidden Ladder Stitch',
      'Custom Woven Label + CPSIA / EN71 Testing Ready',
    ],
    tolerances: [
      'Soft Goods Pattern Tolerance (+/- 3.0 mm)',
      'Tight Collectible Plush Tolerance (+/- 2.0 mm)',
    ],
  },
  {
    id: 'urethane-casting',
    label_en: 'Urethane Casting & Low-Volume Enclosure Production',
    label_zh: '真空复模与小批量外壳生产',
    thomasQuery: 'Urethane Casting',
    materials: [
      'ABS-Like Rigid Polyurethane (UL94 V-0)',
      'Polycarbonate-Like Clear Urethane',
      'Shore 70A Elastomer Urethane',
    ],
    finishes: [
      'SPI B-2 Semi-Gloss Texture',
      'SPI C-2 Matte Bead Blast',
      'Custom Pantone Color Match',
    ],
    tolerances: [
      'Standard Casting (+/- 0.25 mm)',
      'Tight Functional (+/- 0.15 mm)',
    ],
  },
];

export const LEAD_TIME_OPTIONS = [
  'Standard (5-10 Business Days)',
  'Expedited (3-5 Business Days)',
  'Economy (12-18 Business Days)',
  'Flexible / Best Value',
] as const;

/**
 * Verified specifications grounded strictly in upstream real-browser audit
 * `20270102-e38709be` (PLATFORM_INTEGRATION_SPEC.json).
 */
export const PLATFORMS: Record<ManufacturePlatformId, PlatformSpec> = {
  xometry: {
    id: 'xometry',
    displayName: 'Xometry.com',
    role_zh: '核心即时报价与直接下单',
    role_en: 'Core Instant Quote & Direct Order',
    summary_zh: '上传 3D CAD 即时获取价格、交期与自动 DFM 反馈，支持 Auth0 / Google 一键登录，无验证码摩擦。',
    summary_en: 'Upload 3D CAD for instant pricing, lead times, and automated DFM feedback with Auth0 / Google SSO.',
    verifiedUrls: {
      home: 'https://www.xometry.com/',
      quoteOrRfq: 'https://www.xometry.com/quoting/home/',
      loginEntry: 'https://www.xometry.com/login?domain=www&destination=%2Fquoting%2Fhome%2F',
      signup: 'https://login.xometry.com/u/signup/identifier',
      accountDashboard: 'https://www.xometry.com/account/',
      help: 'https://community.xometry.com/kb',
      kbUpload: 'https://community.xometry.com/kb/articles/688-why-wont-my-file-upload-to-the-instant-quoting-site',
    },
    authMethods_zh: ['邮箱 + 密码（Auth0 登录）', 'Continue with Google 一键登录'],
    authMethods_en: ['Email + Password (Auth0 Universal Login)', 'Continue with Google (SSO)'],
    captchaNote_zh: '实测无验证码拦截；报价页为较重 React SPA，加载后请等待 3–8 秒再拖入文件。',
    captchaNote_en: 'No CAPTCHA observed on quoting home; allow 3-8s for SPA hydration before uploading files.',
    supportedCadFormats: ['STEP', 'STP', 'SLDPRT', 'STL', 'DXF', 'IPT', 'X_T', 'X_B', '3DXML', 'CATPART', 'PRT', 'SAT', '3MF', 'JT'],
    directUploadExtensions: ['step', 'stp', 'sldprt', 'stl', 'dxf', 'ipt', 'x_t', 'x_b', '3dxml', 'catpart', 'prt', 'sat', '3mf', 'jt', 'edxml', 'catprt', 'part'],
    maxFileSizeMb: 150,
    maxFileSizeHint_zh: '单文件 ≤ 150 MB（官方 KB 688）；严禁直接丢 ZIP 或 PDF 到初始 3D 上传框（2D PDF 图纸须在上传 3D 后进入 Notes/Drawing 标签页上传），并去掉文件名中的括号/逗号/星号。',
    maxFileSizeHint_en: 'Max 150 MB per file (Xometry KB 688). Extract ZIP archives first; attach 2D PDF drawings only inside Notes/Drawing after 3D upload; strip parentheses/commas/asterisks from filenames.',
    processes: [
      'CNC Machining (Milling, Turning, Routing, Swiss-Type, Micro)',
      '3D Printing - Plastic (MJF, SLS, SLA, FDM, PolyJet, Carbon DLS)',
      '3D Printing - Metal (DMLS, Metal Binder Jetting)',
      'Sheet Metal Fabrication & Sheet Cutting (Laser / Waterjet)',
      'Injection Molding & Urethane / Silicone Casting',
      'Die Casting, Metal Stamping, Tube Bending, Mechanical Assembly, Wire Harness',
    ],
    rfqFormFields: [
      { field: '3D CAD Model File(s)', stage: 'initial_upload', required: true, type: 'file_multiple', notes: 'Hidden input[type=file] with multiple=true; drag-and-drop or click Upload 3D Files.' },
      { field: 'Process', stage: 'part_configuration', required: true, type: 'select', notes: 'Narrows available 200+ materials.' },
      { field: 'Material', stage: 'part_configuration', required: true, type: 'select', notes: 'e.g. Aluminum 6061-T6, Nylon 12, ABS.' },
      { field: 'Quantity', stage: 'part_configuration', required: true, type: 'number', notes: 'Updates instant price and lead time tiers.' },
      { field: 'Features (Threads, Inserts, Tolerances, Roughness)', stage: 'features_tab', required: false, type: 'structured_form' },
      { field: 'Surface Finish', stage: 'finish_tab', required: false, type: 'select' },
      { field: '2D Drawing (PDF) & Manufacturing Notes', stage: 'notes_drawing_tab', required: false, type: 'file_and_textarea', notes: 'Click Apply All when updating multiple parts.' },
      { field: 'Billing / Shipping / Delivery Tier', stage: 'pdf_quote_or_checkout', required: true, type: 'address_and_shipping' },
    ],
    domHints: {
      file_input: { status: 'verified', selector: 'input[type="file"]', notes: 'Hidden inside Emotion wrapper; never hardcode dynamic css-* class names.' },
      dropzone: { status: 'verified', selector: 'button:has-text("Upload 3D Files"), [role="button"]', notes: 'Wait 3-8s for SPA hydration.' },
      login_button: { status: 'verified', selector: 'a[href*="/login"]', notes: 'Always launch from loginEntry so Auth0 generates a fresh state token.' },
      title_input: { status: 'fallback', selector: 'input[name*="name" i], input[placeholder*="part" i], input[aria-label*="part" i]', notes: 'Renders after CAD upload.' },
      notes_input: { status: 'fallback', selector: 'textarea[name*="note" i], textarea[placeholder*="note" i], textarea', notes: 'Inside Notes/Drawing tab after CAD upload.' },
      qty_input: { status: 'fallback', selector: 'input[type="number"][name*="qty" i], input[name*="quantity" i], input[aria-label*="quantity" i]', notes: 'Inside part configurator after CAD upload.' },
    },
    accountOnboardingSteps_zh: [
      '打开 Xometry 登录入口（自动跳转至 Auth0 Universal Login，勿保存含 state 参数的临时链接）。',
      '已有账号直接邮箱登录或点「Continue with Google」；新买家点击底部「Sign up」免费建号。',
      '登录后自动跳回 quoting/home/ 即时报价页，所有上传与报价自动保存在 Quotes 列表。',
      '团队采购可启用 Teamspace 或 Enterprise Punchout；个人创客可用右上角 Share / PDF 保存报价单。',
    ],
    accountOnboardingSteps_en: [
      'Open the verified Xometry login entry (redirects to Auth0 Universal Login; never bookmark ephemeral ?state= links).',
      'Sign in with email/password or click "Continue with Google", or click "Sign up" for a free buyer account.',
      'After signing in, Xometry returns to quoting/home/ and auto-saves your quotes under Quotes.',
      'Use top-right Share / PDF buttons to archive quotes or share with teammates.',
    ],
    orderWalkthroughSteps_zh: [
      '下载并解压 Guild 发单包，取出单件 STEP/STP 或 STL/3MF 文件（单文件 ≤ 150 MB，勿直接上传 ZIP）。',
      '确认浏览器已登录自有 Xometry 买家账号，等待报价页加载完成（约 3–8 秒）。',
      '拖入 3D 模型到「Upload 3D Files」区域，等待几何解析与自动 DFM 可制造性检查完成。',
      '配置工艺、材料牌号、数量、交期，在 Features / Finish 页填写公差与表面处理；2D PDF 图纸与纯英文 RFQ 备注放入 Notes/Drawing 标签页并点 Apply All。',
      '点击右上角 Share / PDF 保存报价链接，人工核对账单与收货地址后亲自确认下单付款，并将报价链接回填到创客公会追踪台。',
    ],
    orderWalkthroughSteps_en: [
      'Download and extract the Guild RFQ pack; use individual STEP/STP or STL/3MF files (<=150 MB each; never drop the ZIP directly).',
      'Confirm you are signed into your own Xometry buyer account and wait 3-8 seconds for the quoting SPA to hydrate.',
      'Drag your CAD files onto "Upload 3D Files" and wait for geometry parsing and automated DFM feedback.',
      'Configure process, material grade, quantity, lead time, features/tolerances, and finish; place 2D PDF drawings and pure English RFQ notes inside the Notes/Drawing tab and click Apply All.',
      'Optionally export Share/PDF quote, verify billing and shipping yourself, complete checkout on Xometry, and log the quote URL back in Creative Guild.',
    ],
  },
  mfg: {
    id: 'mfg',
    displayName: 'MFG.com',
    role_zh: '多厂竞价 RFQ 与直配工厂',
    role_en: 'Multi-Shop Competitive RFQ Marketplace',
    summary_zh: '一份 RFQ 同时向多家 vetted 美国/北美工厂发标比价，支持无 3D 图纸时的 Partial RFQ 评估。',
    summary_en: 'Broadcast one RFQ to vetted US/North American shops for competitive bids, including Partial RFQ when CAD is incomplete.',
    verifiedUrls: {
      home: 'https://www.mfg.com/',
      buyerLanding: 'https://www.mfg.com/buyers/',
      loginEntry: 'https://app.mfg.com/#/auth/login/simple',
      signup: 'https://www.mfg.com/find-mfg/',
      quoteOrRfq: 'https://app.mfg.com/rfq/create',
      partialRfq: 'https://www.mfg.com/partial-rfq-submission/',
      privateRfqDocs: 'https://www.mfg.com/product-features-private-rfq-form/',
      help: 'https://www.mfg.com/marketplace-faqs/',
    },
    authMethods_zh: ['工作邮箱 + 密码（app.mfg.com 买家门户）', '新买家经 /find-mfg/ 注册（含人工 reCAPTCHA 验证）'],
    authMethods_en: ['Work Email + Password (app.mfg.com Buyer Portal)', 'New Buyer signup via /find-mfg/ (manual Google reCAPTCHA)'],
    captchaNote_zh: '注册页 /find-mfg/ 嵌有 Google reCAPTCHA，请本人手动完成验证；未登录访问 Create RFQ 会先跳转至登录页。',
    captchaNote_en: 'Buyer signup at /find-mfg/ uses Google reCAPTCHA (complete manually). Unauthenticated Create RFQ redirects to login first.',
    supportedCadFormats: ['STEP', 'STP', 'IGES', 'IGS', 'SLDPRT', 'STL', '3MF', 'DXF', 'DWG', 'PDF'],
    directUploadExtensions: ['step', 'stp', 'iges', 'igs', 'sldprt', 'stl', '3mf', 'dxf', 'dwg', 'pdf'],
    maxFileSizeMb: 500,
    maxFileSizeHint_zh: '公开文档上限 500 MB/文件；建议解压后上传单件 3D CAD + 2D PDF 公差图，避免上传大压缩包导致工厂预览失败。',
    maxFileSizeHint_en: 'Public docs cite up to 500 MB per file; upload extracted individual CAD files plus 2D PDF drawings for clearest shop previews.',
    processes: [
      'CNC Machining (Milling, Turning, EDM, Swiss Machining)',
      '3D Printing (MJF, SLS, SLA, FDM, DMLS)',
      'Sheet Metal Forming & Fabrication (Laser / Plasma / Waterjet)',
      'Injection, Blow, Compression, Rotational, RTV & Thermoforming',
      'Die / Investment / Sand Casting, Forging, Stamping, Extrusions',
      'Printed Circuit Boards (PCB), Electro-Mechanical Assembly, Wire Harness, Woodworking',
    ],
    rfqFormFields: [
      { field: 'RFQ Title / Part Name', required: true, type: 'text' },
      { field: 'Manufacturing Process / Category', required: true, type: 'select' },
      { field: 'Material & Exact Grade (e.g., 6061-T6)', required: true, type: 'text_or_select' },
      { field: 'Surface Finish / Standard', required: false, type: 'text_or_select' },
      { field: 'Quantity (single or tiered volumes)', required: true, type: 'number_or_tiers' },
      { field: 'Target Lead Time / Quote Due Date', required: true, type: 'date_or_select' },
      { field: 'Technical Notes & Tolerances (ISO 2768 / GD&T)', required: false, type: 'textarea' },
      { field: 'CAD & 2D Drawing Attachments', required: false, type: 'file_multiple', notes: 'Partial RFQ allows submission without CAD.' },
    ],
    domHints: {
      login_username: { status: 'verified', selector: 'input[name="username"]', notes: 'Live verified on app.mfg.com/#/auth/login/simple.' },
      role_toggle_home: { status: 'verified', selector: 'input[type="radio"][name="mfg-who"]', notes: 'Select "I\'m a Buyer", NOT Manufacturer.' },
      file_input: { status: 'fallback', selector: 'input[type="file"]', notes: 'Behind authenticated Create RFQ SPA.' },
      dropzone: { status: 'fallback', selector: '[class*="dropzone" i], [class*="upload" i], button:has-text("Upload")', notes: 'Fallback selector behind login.' },
      title_input: { status: 'fallback', selector: 'input[name*="title" i], input[name*="rfq" i], input[placeholder*="title" i], input[placeholder*="part" i]', notes: 'Fallback selector behind login.' },
      notes_input: { status: 'fallback', selector: 'textarea[name*="desc" i], textarea[name*="note" i], textarea[name*="spec" i], textarea', notes: 'Fallback selector behind login.' },
      qty_input: { status: 'fallback', selector: 'input[name*="qty" i], input[name*="quantity" i], input[type="number"]', notes: 'Fallback selector behind login.' },
    },
    accountOnboardingSteps_zh: [
      '访问 mfg.com 首页时务必选择「I\'m a Buyer」（切勿选 I\'m a Manufacturer，否则会进入接单工厂端）。',
      '新买家点击 /find-mfg/ 填写姓名、工作邮箱、公司与国家，并本人手动完成 Google reCAPTCHA 验证。',
      '已有买家账号直接登录 app.mfg.com/#/auth/login/simple（可勾选 Remember me 保持会话）。',
      '注意：Private RFQ Intake Form 是工厂侧发给熟客的私密收单链接；若合作工厂给了你专属 https://*.mfg.com 链接，可在制造中心绑定直达，否则走 Create an RFQ 公开多厂比价。',
    ],
    accountOnboardingSteps_en: [
      'On mfg.com, always select "I\'m a Buyer" (avoid "I\'m a Manufacturer", which routes to supplier onboarding).',
      'New buyers register at /find-mfg/ and manually complete the embedded Google reCAPTCHA.',
      'Existing buyers sign in at app.mfg.com/#/auth/login/simple.',
      'Note: "Private RFQ Intake Form" is a shop-provided private link for repeat buyers; configure one under Manufacture Hub if a partner shop gave you an https://*.mfg.com URL, otherwise use Create an RFQ.',
    ],
    orderWalkthroughSteps_zh: [
      '先在浏览器登录自有 MFG 买家账号，再打开 Create an RFQ（或您绑定的合作工厂 Private RFQ Intake URL）。',
      '将 Guild 生成的 100% 纯英文 RFQ Brief 填入标题与技术描述（或用伴侣插件一键预填可见字段）。',
      '解压发单包并上传单件 CAD 与 2D PDF 图纸；如暂无 3D 图纸可改走 Partial RFQ 先约工艺评估。',
      '核对截标日期、阶梯数量（如 1 / 5 / 25 件）与保密条款，亲自手动点击提交 RFQ。',
      '在 MFG Dashboard 的 Quote Tabs 横向比较多家工厂报价与交期，授标后将链接与报价金额记录回创客公会。',
    ],
    orderWalkthroughSteps_en: [
      'Sign in to your own MFG buyer account, then open Create an RFQ (or your configured shop Private RFQ Intake URL).',
      'Paste the Guild pure English RFQ Brief into the title/description fields (or use the Companion Extension to fill visible fields).',
      'Upload extracted individual CAD files and 2D PDF drawings; if CAD is not ready yet, use Partial RFQ for design assistance.',
      'Review quote due date, tiered quantities, and NDA settings, then manually submit the RFQ yourself.',
      'Compare bids side by side in MFG Quote Tabs, award your preferred shop, and log the quote URL and amount back into Creative Guild.',
    ],
  },
  thomasnet: {
    id: 'thomasnet',
    displayName: 'Thomasnet.com',
    role_zh: '美国原厂目录直采 + 即时报价',
    role_en: '500k+ US Supplier Directory + Instant Quote',
    summary_zh: '按工艺/认证（ISO 9001 / AS9100D / ITAR）筛选 50 万+北美直连工厂，特别适合 PCB 组装、毛绒软体、特殊工艺与原厂直采，并融合 Xometry 即时报价与官方 Thomas MCP Connector。',
    summary_en: 'Source directly from 500,000+ vetted North American factories by process & certification (ISO 9001/ITAR/AS9100D), plus Xometry-powered Instant Quotes and the official Thomas MCP Connector.',
    verifiedUrls: {
      home: 'https://www.thomasnet.com/',
      supplierDirectory: 'https://www.thomasnet.com/suppliers',
      searchTemplate: 'https://www.thomasnet.com/suppliers/search?searchterm={query}',
      quoteOrRfq: 'https://www.thomasnet.com/instantquote',
      loginEntry: 'https://www.thomasnet.com/thomas-auth/login',
      signup: 'https://www.thomasnet.com/thomas-auth/login',
      accountDashboard: 'https://www.thomasnet.com/account',
      help: 'https://help.thomasnet.com/for-buyers-source-on-thomas',
    },
    authMethods_zh: ['Thomas Auth 账号登录（/thomas-auth/login）', '官方 Thomas MCP Connector 授权（Claude / ChatGPT 筛厂）'],
    authMethods_en: ['Thomas Auth Login (/thomas-auth/login)', 'Official Thomas MCP Connector OAuth (Claude / ChatGPT)'],
    captchaNote_zh: 'Thomasnet 主站子页部署了 DataDome 设备验证：如弹出人机验证请本人手动完成（绝不尝试绕过）；标准 CNC/3D 打印零件可直接走 Xometry 即时报价避开摩擦。',
    captchaNote_en: 'Thomasnet subpages enforce DataDome Device Check: complete it manually if prompted (never bypassed). For standard CNC/3D printing instant quotes, Xometry avoids extra DataDome friction.',
    supportedCadFormats: ['STEP', 'STP', 'STL', '3MF', 'DXF', 'PDF', 'SLDPRT', 'X_T'],
    directUploadExtensions: ['step', 'stp', 'stl', '3mf', 'dxf', 'pdf', 'sldprt', 'x_t', 'zip'],
    maxFileSizeMb: 150,
    maxFileSizeHint_zh: 'Instant Quote 底层由 Xometry 驱动（≤ 150 MB/文件）；直接给目录工厂发 RFI/RFQ 时建议附件 ≤ 25–50 MB 或附公开 GitHub 链接。',
    maxFileSizeHint_en: 'Instant Quote uses Xometry backend (<=150 MB/file). For direct supplier RFIs, keep attachments <=25-50 MB or include the GitHub CAD URL.',
    processes: [
      'CNC Machining & Precision Turning',
      '3D Printing & Rapid Prototyping',
      'Sheet Metal Fabrication & Stamping',
      'PCB Assembly & Electronics Contract Manufacturing',
      'Custom Plush & Soft Goods Manufacturing',
      'Injection Molding, Packaging & Certified Aerospace/Medical Suppliers',
    ],
    rfqFormFields: [
      { field: 'Supplier Selection / Shortlist', required: true, type: 'multi_select' },
      { field: 'Project Description, Specs & Required Certifications', required: true, type: 'textarea' },
      { field: 'Quantity & Delivery Schedule', required: true, type: 'text_or_number' },
      { field: 'CAD / Drawing / Spec Attachments', required: false, type: 'file' },
      { field: 'Buyer Contact & Company Info', required: true, type: 'contact_form' },
    ],
    domHints: {
      search_input: { status: 'verified', selector: 'input[type="search"][name="searchterm"]', notes: 'Live verified on www.thomasnet.com homepage.' },
      file_input: { status: 'fallback', selector: 'input[type="file"]', notes: 'DataDome-gated subpages; fallback selector.' },
      dropzone: { status: 'fallback', selector: '[class*="dropzone" i], [class*="upload" i], button:has-text("Upload")', notes: 'Fallback selector; if redirected to Xometry IQE, Xometry selectors apply.' },
      title_input: { status: 'fallback', selector: 'input[name*="subject" i], input[name*="project" i], input[name*="title" i]', notes: 'DataDome-gated; fallback selector.' },
      notes_input: { status: 'fallback', selector: 'textarea[name*="message" i], textarea[name*="desc" i], textarea[name*="details" i], textarea', notes: 'DataDome-gated; fallback selector.' },
      qty_input: { status: 'fallback', selector: 'input[name*="qty" i], input[name*="quantity" i], input[type="number"]', notes: 'DataDome-gated; fallback selector.' },
    },
    accountOnboardingSteps_zh: [
      '在本人真实 Chrome 窗口打开 Thomasnet 登录页（/thomas-auth/login），如出现 DataDome 人机验证请手动通过。',
      '登录后即可使用 Shortlist 收藏多家美国工厂、保存搜索条件并直接向工厂发送 Request a Quote。',
      '标准定制件即时报价也可走 /instantquote（底层同 Xometry）或直接切换至 Xometry 通道减少验证弹窗。',
      '进阶用法：可授权官方 Thomas MCP Connector 在 Claude / ChatGPT 中按认证与产区批量筛厂。',
    ],
    accountOnboardingSteps_en: [
      'Open Thomasnet login (/thomas-auth/login) in your own Chrome browser and complete DataDome Device Check manually if shown.',
      'Once signed in, build supplier Shortlists, save searches, and send Request a Quote messages directly to vetted US factories.',
      'For instant pricing on standard CAD parts, use /instantquote or switch directly to Xometry to skip extra DataDome checks.',
      'Pro tip: Connect the official Thomas MCP Connector in Claude/ChatGPT to vet 500k+ suppliers interactively.',
    ],
    orderWalkthroughSteps_zh: [
      '点击打开按本项目工艺生成的 Thomasnet 供应商搜索深链（或切换至 Instant Quote 模式）。',
      '若出现 DataDome 设备验证，请本人手动滑块/点击通过；按美国州/地区、ISO 9001/ITAR 认证筛选 3–5 家候选工厂加入 Shortlist。',
      '打开候选工厂的 Request a Quote / Contact 弹窗，粘贴 Guild 纯英文 RFQ Brief（或用伴侣插件预填可见字段）。',
      '附加解压后的单件 CAD 与 BOM.csv（或保持纯英文规格 + GitHub 工程链接），本人核对联系方式后手动提交。',
      '汇总工厂回复的报价单与交期，回填至创客公会制造追踪台持续比价。',
    ],
    orderWalkthroughSteps_en: [
      'Open the project-tailored Thomasnet supplier search deep link (or switch to Instant Quote mode).',
      'Complete DataDome Device Check manually if prompted, then filter by US state and certifications (ISO 9001/ITAR/AS9100D) and shortlist 3-5 shops.',
      'Click Request a Quote / Contact on shortlisted suppliers and paste the Guild pure English RFQ Brief (or use the Companion Extension).',
      'Attach extracted CAD files and BOM.csv (or include the GitHub CAD reference link), review your contact details, and submit manually.',
      'Track supplier replies, unit prices, and lead times back in the Creative Guild Manufacture Hub.',
    ],
  },
};

export const DEFAULT_ACCOUNT_PREFS: AccountPreferences = {
  accounts: {
    xometry: 'not_registered',
    mfg: 'not_registered',
    thomasnet: 'not_registered',
  },
  outletAccounts: {
    xometry: 'not_registered',
    mfg: 'not_registered',
    thomasnet: 'not_registered',
  },
  mfgPrivateRfqUrl: '',
  defaultZip: '94107',
  defaultRegion: 'United States',
  defaultCurrency: 'USD',
  defaultTolerance: 'ISO 2768-m (+/- 0.125 mm / +/- 0.005 in)',
};

export function isManufacturePlatform(value: string | null | undefined): value is ManufacturePlatformId {
  return Boolean(value && (MANUFACTURE_PLATFORMS as readonly string[]).includes(value));
}

/**
 * Validates user-supplied MFG Private RFQ Intake URL strictly against `https://*.mfg.com/*`.
 * Rejects non-HTTPS schemes, embedded credentials, and any host outside `mfg.com`.
 */
export function sanitizeMfgPrivateRfqUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || trimmed.length > 500) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== 'mfg.com' && !host.endsWith('.mfg.com')) return null;
  return parsed.toString();
}

/**
 * Validates any user-supplied quote URL (e.g. returned via ?quote_url=...).
 * Strictly allows only https:// URLs without embedded credentials.
 */
export function sanitizeExternalHttpsUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || trimmed.length > 1000) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  return parsed.toString();
}

/**
 * Strips special characters disallowed by Xometry KB 688 (parentheses, commas, asterisks,
 * extra dots) while preserving a clean lowercase extension.
 */
export function sanitizeCadFilename(rawName: string): string {
  const trimmed = rawName.trim().replaceAll('\\', '/');
  const base = trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : trimmed;
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) {
    return base.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'part-file';
  }
  const stem = base
    .slice(0, dot)
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  const ext = base
    .slice(dot + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  return `${stem || 'part'}.${ext || 'bin'}`;
}

function extractExtFromUrlOrName(name: string, url: string): string {
  const cleanUrl = url.split('?')[0].split('#')[0];
  for (const candidate of [name, cleanUrl]) {
    const base = candidate.includes('/') ? candidate.slice(candidate.lastIndexOf('/') + 1) : candidate;
    const dot = base.lastIndexOf('.');
    if (dot > 0 && dot < base.length - 1) {
      const ext = base.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
      if (ext && ext.length <= 8) return ext;
    }
  }
  return '';
}

const DIRECT_CAD_EXTS = new Set(['step', 'stp', 'stl', '3mf', 'dxf', 'dwg', 'sldprt', 'iges', 'igs', 'x_t', 'x_b', 'ipt', 'sat', 'jt']);
const PREVIEW_ONLY_EXTS = new Set(['glb', 'gltf']);
const SUPPORTING_EXTS = new Set(['pdf', 'zip', 'csv', 'md']);
const MANUFACTURING_RELEVANT_EXTS = new Set([...DIRECT_CAD_EXTS, ...PREVIEW_ONLY_EXTS, 'pdf', 'zip']);

function inferThomasQuery(project: ManufacturingProjectInput, processText: string): string {
  const combined = `${processText} ${project.title_en} ${project.description_en ?? ''}`.toLowerCase();
  if (combined.includes('plush') || project.category === 'plush') return 'Custom Plush Manufacturing';
  if (combined.includes('pcb') || combined.includes('pcba') || combined.includes('gerber')) return 'PCB Assembly';
  if (combined.includes('sheet metal') || combined.includes('laser cut') || combined.includes('bending')) return 'Sheet Metal Fabrication';
  if (combined.includes('urethane') || combined.includes('casting')) return 'Urethane Casting';
  if (combined.includes('injection mold')) return 'Injection Molding';
  if (combined.includes('3d print') || combined.includes('mjf') || combined.includes('sls') || combined.includes('fdm') || project.category === '3d-print') {
    return '3D Printing';
  }
  if (combined.includes('cnc') || combined.includes('machin') || project.category === 'mechanical') return 'CNC Machining';
  if (project.category === 'electronics') return 'PCB Assembly';
  return 'CNC Machining';
}

export function shouldShowManufacturingWorkbench(project: ManufacturingProjectInput): boolean {
  if (project.category !== 'online-service') return true;
  if (project.bom.length > 0 || project.engineering_spec) return true;
  for (const phase of project.phases) {
    if (phase.model_url) return true;
    if (phase.files.some((f) => MANUFACTURING_RELEVANT_EXTS.has(extractExtFromUrlOrName(f.name, f.url)))) {
      return true;
    }
  }
  return false;
}

export function analyzeProjectManufacturing(project: ManufacturingProjectInput): ProjectManufacturingAnalysis {
  const shouldShow = shouldShowManufacturingWorkbench(project);
  const hasJlcpcbSection = Boolean(project.engineering_spec?.pcb);
  const seenUrls = new Set<string>();
  const files: ManufacturingFileInfo[] = [];

  const pushFile = (rawName: string, url: string, source: ManufacturingFileInfo['source'], phaseKey?: PhaseKey) => {
    if (!url || seenUrls.has(url)) return;
    const ext = extractExtFromUrlOrName(rawName, url);
    if (!MANUFACTURING_RELEVANT_EXTS.has(ext) && source !== 'pcb_fab') return;
    seenUrls.add(url);

    const isLocalAsset = url.startsWith('/assets/') || (url.startsWith('/') && !url.startsWith('//'));
    const directCadReady = DIRECT_CAD_EXTS.has(ext);
    const previewOnly = PREVIEW_ONLY_EXTS.has(ext);
    const supportingDoc = SUPPORTING_EXTS.has(ext);

    const compatiblePlatforms: ManufacturePlatformId[] = [];
    for (const pid of MANUFACTURE_PLATFORMS) {
      if (PLATFORMS[pid].directUploadExtensions.includes(ext)) {
        compatiblePlatforms.push(pid);
      }
    }

    let note_zh = '可打包至发单包供工厂参考。';
    let note_en = 'Included in RFQ pack as manufacturing reference.';
    if (ext === 'step' || ext === 'stp') {
      note_zh = '最佳工业实体 CAD 格式，三大平台直接支持精确公差与 DFM。';
      note_en = 'Best solid CAD format for exact tolerances and instant DFM across all platforms.';
    } else if (ext === 'stl' || ext === '3mf') {
      note_zh = '网格 3D 格式，Xometry / MFG 3D 打印可直接上传报价；CNC 建议补充 STEP。';
      note_en = 'Mesh 3D format accepted directly for 3D printing on Xometry/MFG; supply STEP for tight CNC.';
    } else if (ext === 'dxf') {
      note_zh = '2D 激光切割/钣金轮廓文件，Xometry 与 MFG 均直接支持。';
      note_en = '2D laser-cutting / sheet-metal profile accepted directly by Xometry and MFG.';
    } else if (previewOnly) {
      note_zh = '仅用于网页 3D 展示，不可直接上传 Xometry 报价；请使用同项目的 STL/3MF/STEP 或 GitHub CAD 源码。';
      note_en = 'Web 3D preview only (not accepted by Xometry instant quote); use STL/3MF/STEP or GitHub CAD source.';
    } else if (ext === 'pdf') {
      note_zh = '2D 工程图/规格书：MFG 可直接附带；Xometry 须在上传 3D 模型后放进 Notes/Drawing 标签页。';
      note_en = '2D drawing/spec: attach directly on MFG; on Xometry upload inside Notes/Drawing after the 3D model.';
    } else if (ext === 'zip') {
      note_zh = '生产压缩包（如 Gerber/Fab.zip）：Xometry 初始 3D 框不支持 ZIP，请先解压或用于 PCB/Thomasnet 询价。';
      note_en = 'Fabrication archive (e.g. Gerber/Fab.zip): unzip before Xometry 3D upload, or send directly for PCB/Thomasnet RFQs.';
    }

    files.push({
      name: rawName,
      sanitizedFilename: sanitizeCadFilename(rawName),
      url,
      ext,
      source,
      phaseKey,
      isLocalAsset,
      directCadReady,
      previewOnly,
      supportingDoc,
      compatiblePlatforms,
      note_zh,
      note_en,
    });
  };

  for (const phase of project.phases) {
    if (phase.model_url) {
      const base = phase.model_url.split('/').pop() || `${project.slug}-${phase.key}.stl`;
      pushFile(base, phase.model_url, 'phase_model', phase.key);
    }
    for (const file of phase.files) {
      pushFile(file.name, file.url, 'phase_file', phase.key);
    }
  }
  for (const fab of project.engineering_spec?.pcb?.fab_files ?? []) {
    pushFile(fab.name, fab.url, 'pcb_fab');
  }

  const directCadFiles = files.filter((f) => f.directCadReady);
  const previewOnlyFiles = files.filter((f) => f.previewOnly);
  const supportingFiles = files.filter((f) => f.supportingDoc);

  const hasDxf = directCadFiles.some((f) => f.ext === 'dxf');
  const hasStep = directCadFiles.some((f) => f.ext === 'step' || f.ext === 'stp');
  const hasMesh = directCadFiles.some((f) => f.ext === 'stl' || f.ext === '3mf');

  let readiness: ProjectManufacturingAnalysis['readiness'];
  let readinessSummary_zh: string;
  let readinessSummary_en: string;

  if (directCadFiles.length > 0) {
    readiness = 'ready';
    const exts = [...new Set(directCadFiles.map((f) => f.ext.toUpperCase()))].join(' / ');
    readinessSummary_zh = `已就绪：检测到 ${directCadFiles.length} 个可直接上传制造的 CAD 文件（${exts}），可一键打包发单。`;
    readinessSummary_en = `Ready to quote: found ${directCadFiles.length} direct-upload CAD file(s) (${exts}) ready for RFQ packaging.`;
  } else if (previewOnlyFiles.length > 0 || supportingFiles.length > 0 || project.bom.length > 0) {
    readiness = 'partial';
    readinessSummary_zh = previewOnlyFiles.length > 0
      ? '部分就绪：当前仅含 GLB/GLTF 网页预览或图纸/BOM，发单前建议从 GitHub 获取 STEP/STL 源文件，或先用 MFG Partial RFQ / Thomasnet 询价。'
      : '部分就绪：含 BOM 或工程包（如 Gerber/PDF），尚未检测到 3D CAD 文件，适合走 Thomasnet 原厂询价或 MFG Partial RFQ。';
    readinessSummary_en = previewOnlyFiles.length > 0
      ? 'Partially ready: only GLB/GLTF web preview or docs/BOM detected. Pull STEP/STL from GitHub CAD source or start with MFG Partial RFQ / Thomasnet.'
      : 'Partially ready: BOM or fab docs detected without 3D CAD. Ideal for Thomasnet factory RFQ or MFG Partial RFQ.';
  } else {
    readiness = 'source_needed';
    readinessSummary_zh = '需补充源文件：该项目暂未上传本地 CAD 文件，请先参考 GitHub 源码仓库或通过 MFG Partial RFQ 咨询打样。';
    readinessSummary_en = 'Source files needed: no local CAD files attached yet. Check the GitHub CAD repository or request design help via MFG Partial RFQ.';
  }

  // Smart platform + default process preset recommendation
  let recommendedPlatform: ManufacturePlatformId = 'xometry';
  let recommendationReason_zh = '检测到可直接报价的 3D CAD 文件，推荐首选 Xometry 即时报价与自动 DFM 核验。';
  let recommendationReason_en = 'Direct-upload 3D CAD detected; Xometry is recommended first for instant pricing and automated DFM.';
  let preset = PROCESS_PRESETS[0]; // default CNC

  if (project.category === 'plush') {
    recommendedPlatform = 'thomasnet';
    preset = PROCESS_PRESETS.find((p) => p.id === 'custom-plush')!;
    recommendationReason_zh = '毛绒/软体织物类项目最适合在 Thomasnet 检索美国定制毛绒与软体代工厂直采（或 MFG 公开询价）。';
    recommendationReason_en = 'Plush & soft-goods builds are best sourced via Thomasnet custom US plush manufacturers or MFG RFQs.';
  } else if (project.category === '3d-print') {
    recommendedPlatform = directCadFiles.length > 0 ? 'xometry' : 'mfg';
    preset = PROCESS_PRESETS.find((p) => p.id === '3d-printing-plastic')!;
    recommendationReason_zh =
      directCadFiles.length > 0
        ? '3D 打印项目已含 STL/3MF/STEP，首选 Xometry 可 1 分钟内获得 MJF/SLS/SLA/FDM 即时报价。'
        : '3D 打印项目暂缺可直传 CAD，建议优先到 MFG 发 Partial RFQ 或先从 GitHub 拉取 STL/STEP。';
    recommendationReason_en =
      directCadFiles.length > 0
        ? '3D-printable STL/3MF/STEP detected; Xometry gives instant MJF/SLS/SLA/FDM pricing in under a minute.'
        : 'No direct CAD file detected yet; pull STL/STEP from GitHub or start a Partial RFQ on MFG.';
  } else if (project.category === 'electronics') {
    if (directCadFiles.length > 0 && !hasJlcpcbSection) {
      recommendedPlatform = 'xometry';
      preset = PROCESS_PRESETS.find((p) => p.id === '3d-printing-plastic')!;
      recommendationReason_zh = '电子项目含外壳 3D CAD，推荐先在 Xometry 报价外壳，并在 Thomasnet 筛选美国 PCB 组装厂。';
      recommendationReason_en = 'Enclosure CAD detected; quote the enclosure instantly on Xometry and source US PCBA via Thomasnet.';
    } else {
      recommendedPlatform = 'thomasnet';
      preset = PROCESS_PRESETS.find((p) => p.id === 'pcb-assembly')!;
      recommendationReason_zh = hasJlcpcbSection
        ? 'PCB 打板可直接在上方嘉立创 EDA Pro 区下单；若需美国本土 PCBA 组装或认证代工，推荐首选 Thomasnet。'
        : '电子硬件项目推荐首选 Thomasnet 检索美国 PCB Assembly 与电子代工厂（外壳件可切到 Xometry 即时报价）。';
      recommendationReason_en = hasJlcpcbSection
        ? 'Use the EasyEDA Pro / JLCPCB section above for quick PCB fab, or Thomasnet here for US turnkey PCB assembly.'
        : 'Electronics project: Thomasnet is recommended to source vetted US PCB Assembly & EMS factories (switch to Xometry for enclosures).';
    }
  } else if (project.category === 'mechanical') {
    if (hasDxf && !hasStep && !hasMesh) {
      preset = PROCESS_PRESETS.find((p) => p.id === 'sheet-metal')!;
    } else {
      preset = PROCESS_PRESETS.find((p) => p.id === 'cnc-machining')!;
    }
    recommendedPlatform = directCadFiles.length > 0 ? 'xometry' : 'mfg';
    recommendationReason_zh =
      directCadFiles.length > 0
        ? '机械结构项目首选 Xometry 快速获取 CNC/钣金即时报价，大批量或多厂压价时同步切至 MFG.com 发标比价。'
        : '机械结构项目暂缺直传 STEP/DXF，建议先查 GitHub 源码或用 MFG.com 向机械厂发多厂 RFQ。';
    recommendationReason_en =
      directCadFiles.length > 0
        ? 'Mechanical build: start on Xometry for instant CNC/sheet-metal pricing, then cross-check multi-shop bids on MFG.com.'
        : 'No direct STEP/DXF attached yet; fetch CAD from GitHub or post a multi-shop RFQ on MFG.com.';
  } else {
    // hybrid or online-service with hardware
    preset = hasDxf
      ? PROCESS_PRESETS.find((p) => p.id === 'sheet-metal')!
      : hasMesh && !hasStep
        ? PROCESS_PRESETS.find((p) => p.id === '3d-printing-plastic')!
        : PROCESS_PRESETS.find((p) => p.id === 'cnc-machining')!;
    recommendedPlatform = directCadFiles.length > 0 ? 'xometry' : 'mfg';
    recommendationReason_zh =
      directCadFiles.length > 0
        ? '综合机电项目含可直传 CAD 文件，推荐首选 Xometry 快速验证外壳/结构件报价，并配合 MFG 多厂比价。'
        : '综合项目含多类零件与 BOM，推荐先在 MFG.com 发一份综合 RFQ 获取多家工厂整体评估。';
    recommendationReason_en =
      directCadFiles.length > 0
        ? 'Hybrid build with direct CAD: quote structural/enclosure parts instantly on Xometry and benchmark volume bids on MFG.com.'
        : 'Multi-discipline build: MFG.com is recommended to gather competitive multi-shop quotes from one consolidated RFQ.';
  }

  const warnings_zh: string[] = [];
  const warnings_en: string[] = [];
  if (previewOnlyFiles.length > 0 && directCadFiles.length === 0) {
    warnings_zh.push('当前仅检测到 GLB/GLTF 网页预览模型，Xometry/MFG 不接受直接上传 GLB；请先点击 GitHub 源码链接获取 STEP/STL 或转换格式。');
    warnings_en.push('Only GLB/GLTF web preview meshes detected; Xometry/MFG do not accept GLB directly. Download STEP/STL from the GitHub source first.');
  }
  if (hasMesh && !hasStep && preset.id === 'cnc-machining') {
    warnings_zh.push('当前仅有 STL/3MF 网格文件而无 STEP 实体模型：3D 打印可直接下单，但高精度 CNC 加工强烈建议从 GitHub 补充 STEP/STP 实体。');
    warnings_en.push('Only STL/3MF mesh files found (no STEP solid): fine for 3D printing, but supply STEP/STP from GitHub for precision CNC tolerances.');
  }
  if (supportingFiles.some((f) => f.ext === 'pdf')) {
    warnings_zh.push('检测到 PDF 工程图：在 Xometry 下单时请勿拖入初始 3D 上传框，须在 3D 模型上传后切到 Notes/Drawing 标签页上传。');
    warnings_en.push('PDF drawing detected: on Xometry, upload it inside the Notes/Drawing tab after uploading your 3D CAD file (never in the initial dropzone).');
  }

  const platformCompatibility = {
    xometry: {
      compatibleCount: files.filter((f) => f.compatiblePlatforms.includes('xometry')).length,
      ready: files.some((f) => f.directCadReady && f.compatiblePlatforms.includes('xometry')),
      note_zh: files.some((f) => f.directCadReady && f.compatiblePlatforms.includes('xometry'))
        ? '可直接拖入 Xometry 即时报价（请先解压 ZIP）'
        : '缺少 STEP/STL/3MF/DXF，请先从 GitHub 获取 3D CAD',
      note_en: files.some((f) => f.directCadReady && f.compatiblePlatforms.includes('xometry'))
        ? 'Ready for Xometry Instant Quote (extract ZIP first)'
        : 'Needs STEP/STL/3MF/DXF from GitHub CAD source',
    },
    mfg: {
      compatibleCount: files.filter((f) => f.compatiblePlatforms.includes('mfg')).length,
      ready: files.some((f) => f.compatiblePlatforms.includes('mfg')),
      note_zh: files.some((f) => f.compatiblePlatforms.includes('mfg'))
        ? '支持上传单件 CAD/PDF 发多厂比价 RFQ'
        : '无 CAD 也可走 MFG Partial RFQ 获取设计/打样报价',
      note_en: files.some((f) => f.compatiblePlatforms.includes('mfg'))
        ? 'Ready for multi-shop RFQ upload (CAD + PDF)'
        : 'Can still submit via MFG Partial RFQ without CAD',
    },
    thomasnet: {
      compatibleCount: files.filter((f) => f.compatiblePlatforms.includes('thomasnet')).length,
      ready: true,
      note_zh: `支持按「${preset.thomasQuery}」直连美国原厂目录询价`,
      note_en: `Ready for direct US factory sourcing under "${preset.thomasQuery}"`,
    },
  };

  const defaultConfig: ManufacturingConfig = {
    platform: recommendedPlatform,
    process: preset.label_en,
    material: preset.materials[0],
    finish: preset.finishes[0],
    tolerance: preset.tolerances[0],
    qty: 5,
    leadTime: LEAD_TIME_OPTIONS[0],
    notes: '',
    thomasMode: 'search',
  };

  return {
    shouldShow,
    recommendedPlatform,
    recommendationReason_zh,
    recommendationReason_en,
    readiness,
    readinessSummary_zh,
    readinessSummary_en,
    hasJlcpcbSection,
    files,
    directCadFiles,
    previewOnlyFiles,
    supportingFiles,
    platformCompatibility,
    warnings_zh,
    warnings_en,
    defaultConfig,
    thomasSearchQuery: inferThomasQuery(project, preset.label_en),
  };
}

/**
 * Strips any CJK / fullwidth characters to guarantee [P24] compliance:
 * 100% pure natural English output for US manufacturing platforms.
 */
export function toPureEnglishText(raw: string | null | undefined, fallback: string): string {
  const cleaned = (raw ?? '')
    .replace(/[⺀-⿿　-〿぀-ヿ㄀-ㇿ㐀-䶿一-鿿가-힯豈-﫿︰-﹏＀-￯]+/g, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Builds a 100% pure natural industrial English RFQ brief strictly honoring [P24]
 * (zero Chinese/CJK characters, zero bilingual annotations).
 */
export function buildEnglishRfqBrief(
  project: ManufacturingProjectInput,
  config: Partial<ManufacturingConfig> = {},
  options?: { siteOrigin?: string; accountPrefs?: Partial<AccountPreferences> },
): string {
  const analysis = analyzeProjectManufacturing(project);
  const eff: ManufacturingConfig = {
    ...analysis.defaultConfig,
    ...config,
    qty: Number.isFinite(config.qty) && (config.qty ?? 0) > 0 ? Math.round(config.qty!) : analysis.defaultConfig.qty,
  };

  const platformName = PLATFORMS[eff.platform]?.displayName ?? 'Xometry.com';
  const titleEn = toPureEnglishText(project.title_en, slugToTitle(project.slug));
  const descEn = toPureEnglishText(project.description_en, 'Open-source hardware maker assembly requiring precision fabrication.');
  const processEn = toPureEnglishText(eff.process, analysis.defaultConfig.process);
  const materialEn = toPureEnglishText(eff.material, analysis.defaultConfig.material);
  const finishEn = toPureEnglishText(eff.finish, analysis.defaultConfig.finish);
  const toleranceEn = toPureEnglishText(eff.tolerance, analysis.defaultConfig.tolerance);
  const leadTimeEn = toPureEnglishText(eff.leadTime, LEAD_TIME_OPTIONS[0]);
  const customNotesEn = toPureEnglishText(eff.notes, '');
  const zipEn = toPureEnglishText(options?.accountPrefs?.defaultZip, '');
  const regionEn = toPureEnglishText(options?.accountPrefs?.defaultRegion, 'United States');
  const origin = (options?.siteOrigin || 'https://guild.vcorp.ai').replace(/\/+$/, '');
  const projectUrl = `${origin}/en/projects/${project.slug}`;

  const lines: string[] = [
    `REQUEST FOR QUOTATION (RFQ) - ${titleEn}`,
    `Target Manufacturing Platform: ${platformName}`,
    `Project Reference ID: ${project.slug}`,
    '',
    '1. PROJECT OVERVIEW',
    descEn.slice(0, 600),
    '',
    '2. MANUFACTURING SPECIFICATION',
    `- Primary Process: ${processEn}`,
    `- Material Specification: ${materialEn}`,
    `- Surface Finish: ${finishEn}`,
    `- Dimensional Tolerance: ${toleranceEn}`,
    `- Target Quantity: ${eff.qty} unit(s) (please also quote next volume tier if applicable)`,
    `- Requested Lead Time: ${leadTimeEn}`,
    `- Destination Region: ${regionEn}${zipEn ? ` (ZIP/Postal: ${zipEn})` : ''}`,
  ];

  if (project.engineering_spec?.pcb) {
    const pcb = project.engineering_spec.pcb;
    const pcbBits = [
      pcb.board_size_mm ? `Board ${toPureEnglishText(pcb.board_size_mm, '')}` : '',
      pcb.layers ? `${pcb.layers}-Layer` : '',
      pcb.thickness_mm ? `Thickness ${toPureEnglishText(pcb.thickness_mm, '')}` : '',
      pcb.copper_oz ? `Copper ${toPureEnglishText(pcb.copper_oz, '')}` : '',
      pcb.surface_finish ? `Finish ${toPureEnglishText(pcb.surface_finish, '')}` : '',
    ].filter(Boolean);
    if (pcbBits.length > 0) {
      lines.push(`- PCB Reference Specs: ${pcbBits.join(' | ')}`);
    }
  }

  lines.push('', '3. CAD & MANUFACTURING FILES INCLUDED / REFERENCED');
  if (analysis.files.length > 0) {
    for (const file of analysis.files.slice(0, 20)) {
      const cleanFile = toPureEnglishText(file.sanitizedFilename, `part.${file.ext || 'cad'}`);
      const statusTag = file.directCadReady
        ? 'Direct 3D/2D CAD'
        : file.previewOnly
          ? '3D Preview Mesh (see GitHub for native CAD)'
          : 'Supporting Fabrication Document';
      lines.push(`- ${cleanFile} (.${file.ext.toUpperCase()}) - ${statusTag}`);
    }
  } else {
    lines.push('- Native CAD source files available via the open-source repository link below.');
  }

  lines.push('', '4. BILL OF MATERIALS / PARTS SCHEDULE');
  if (project.bom.length > 0) {
    project.bom.slice(0, 30).forEach((item, idx) => {
      const name = toPureEnglishText(item.name_en, `Component ${idx + 1}`);
      const unit = toPureEnglishText(item.unit, 'pcs');
      const extras = [
        item.designator ? `Ref: ${toPureEnglishText(item.designator, '')}` : '',
        item.footprint ? `Pkg: ${toPureEnglishText(item.footprint, '')}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      lines.push(`- [${idx + 1}] ${name} | Qty: ${item.qty} ${unit}${extras ? ` (${extras})` : ''}`);
    });
    if (project.bom.length > 30) {
      lines.push(`- ... plus ${project.bom.length - 30} additional line items in attached BOM.csv.`);
    }
  } else {
    lines.push('- Single assembly / custom parts per attached CAD files.');
  }

  if (customNotesEn) {
    lines.push('', '5. ADDITIONAL TECHNICAL REQUIREMENTS', customNotesEn);
  }

  lines.push(
    '',
    `${customNotesEn ? '6' : '5'}. OPEN-SOURCE DOCUMENTATION & CAD LINKS`,
    `- Creative Guild Engineering Page: ${projectUrl}`,
  );
  if (project.github_url) {
    lines.push(`- GitHub Source & Native CAD Repository: ${project.github_url}`);
  }

  lines.push(
    '',
    'Please provide DFM feedback (wall thickness, thread reliefs, or tooling notes), itemized unit pricing, tooling/setup costs if any, and estimated shipping lead time. Thank you.',
  );

  // Final strict safety assertion to guarantee 0 CJK characters per [P24]
  return toPureEnglishText(lines.join('\n'), `RFQ for ${slugToTitle(project.slug)}`);
}

/**
 * Builds the verified target URL for Xometry, MFG.com (respecting validated Private RFQ URL),
 * or Thomasnet (dynamic supplier search deep-link or Instant Quote entry).
 */
export function buildVendorTargetUrl(
  platform: ManufacturePlatformId,
  project: ManufacturingProjectInput,
  config?: Partial<ManufacturingConfig>,
  accountPrefs?: Partial<AccountPreferences>,
): string {
  if (platform === 'xometry') {
    return PLATFORMS.xometry.verifiedUrls.quoteOrRfq;
  }
  if (platform === 'mfg') {
    const customPrivate = sanitizeMfgPrivateRfqUrl(accountPrefs?.mfgPrivateRfqUrl);
    if (customPrivate) return customPrivate;
    return PLATFORMS.mfg.verifiedUrls.quoteOrRfq;
  }
  // Thomasnet
  if (config?.thomasMode === 'instant_quote') {
    return PLATFORMS.thomasnet.verifiedUrls.quoteOrRfq;
  }
  const query = inferThomasQuery(project, config?.process ?? '');
  return `https://www.thomasnet.com/suppliers/search?searchterm=${encodeURIComponent(query)}`;
}

export function buildBookmarkletCode(origin = 'https://guild.vcorp.ai'): string {
  const safeOrigin = sanitizeExternalHttpsUrl(origin) ?? 'https://guild.vcorp.ai';
  const script = `(function(){var id='cg-mfg-bm';var old=document.getElementById(id);if(old){old.remove();return;}var host=location.hostname;var ok=/(^|\\.)(xometry|mfg|thomasnet)\\.com$/i.test(host);if(!ok){alert('Creative Guild Helper works on Xometry.com, MFG.com, and Thomasnet.com.');return;}var box=document.createElement('div');box.id=id;box.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483646;width:300px;background:#112a23;color:#e5eeea;border:1px solid #54c7a5;border-radius:12px;padding:12px;font:13px/1.45 system-ui,sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.35)';box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>Creative Guild Helper</strong><button id="cg-bm-x" style="background:none;border:0;color:#9ab0a7;cursor:pointer;font-size:16px">&times;</button></div><p style="margin:0 0 8px;color:#9ab0a7;font-size:12px">Zero-trust guide active on '+host+'. Never touches passwords, CAPTCHA, or Submit.</p><div style="display:flex;flex-direction:column;gap:6px"><button id="cg-bm-hl" style="padding:7px 10px;border-radius:6px;border:0;background:#54c7a5;color:#06211a;font-weight:600;cursor:pointer">Highlight Upload Zone</button><button id="cg-bm-log" style="padding:7px 10px;border-radius:6px;border:1px solid #54c7a5;background:transparent;color:#e5eeea;cursor:pointer">Log Quote Back to Guild</button></div>';document.body.appendChild(box);document.getElementById('cg-bm-x').onclick=function(){box.remove();};document.getElementById('cg-bm-hl').onclick=function(){var el=document.querySelector('input[type=file]')||document.querySelector('[class*=dropzone i],[class*=upload i]');if(!el){alert('No upload zone found yet. Wait a few seconds if SPA is still loading.');return;}var target=el.offsetParent?el:el.parentElement||el;target.scrollIntoView({behavior:'smooth',block:'center'});target.style.outline='3px solid #54c7a5';target.style.outlineOffset='4px';};document.getElementById('cg-bm-log').onclick=function(){window.open('${safeOrigin}/zh/manufacture?quote_url='+encodeURIComponent(location.href),'_blank','noopener');};})();`;
  return `javascript:${script}`;
}

// ---------- Client-side localStorage persistence & cross-component sync ----------

export const STORAGE_KEYS = {
  prefs: 'cg_mfg_account_prefs_v1',
  orders: 'cg_mfg_orders_v1',
  activeOrderId: 'cg_mfg_active_order_id_v1',
  guideDismissed: 'cg_mfg_guide_dismissed_v1',
} as const;

export const STORE_EVENT = 'cg-manufacture-store-change';

function emitStoreChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STORE_EVENT));
  }
}

export function loadAccountPreferences(): AccountPreferences {
  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_ACCOUNT_PREFS,
      accounts: { ...DEFAULT_ACCOUNT_PREFS.accounts },
      outletAccounts: { ...DEFAULT_ACCOUNT_PREFS.outletAccounts },
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.prefs);
    if (!raw) {
      return {
        ...DEFAULT_ACCOUNT_PREFS,
        accounts: { ...DEFAULT_ACCOUNT_PREFS.accounts },
        outletAccounts: { ...DEFAULT_ACCOUNT_PREFS.outletAccounts },
      };
    }
    const parsed = JSON.parse(raw) as Partial<AccountPreferences>;
    const xometryState: AccountReadyState = ACCOUNT_READY_STATES.includes(parsed.accounts?.xometry as AccountReadyState)
      ? (parsed.accounts!.xometry as AccountReadyState)
      : ACCOUNT_READY_STATES.includes(parsed.outletAccounts?.xometry as AccountReadyState)
        ? (parsed.outletAccounts!.xometry as AccountReadyState)
        : 'not_registered';
    const mfgState: AccountReadyState = ACCOUNT_READY_STATES.includes(parsed.accounts?.mfg as AccountReadyState)
      ? (parsed.accounts!.mfg as AccountReadyState)
      : ACCOUNT_READY_STATES.includes(parsed.outletAccounts?.mfg as AccountReadyState)
        ? (parsed.outletAccounts!.mfg as AccountReadyState)
        : 'not_registered';
    const thomasnetState: AccountReadyState = ACCOUNT_READY_STATES.includes(parsed.accounts?.thomasnet as AccountReadyState)
      ? (parsed.accounts!.thomasnet as AccountReadyState)
      : ACCOUNT_READY_STATES.includes(parsed.outletAccounts?.thomasnet as AccountReadyState)
        ? (parsed.outletAccounts!.thomasnet as AccountReadyState)
        : 'not_registered';

    const outletAccounts: Record<string, AccountReadyState> = {};
    if (parsed.outletAccounts && typeof parsed.outletAccounts === 'object') {
      for (const [k, v] of Object.entries(parsed.outletAccounts)) {
        if (/^[a-z0-9_]{2,40}$/.test(k) && ACCOUNT_READY_STATES.includes(v as AccountReadyState)) {
          outletAccounts[k] = v as AccountReadyState;
        }
      }
    }
    outletAccounts.xometry = xometryState;
    outletAccounts.mfg = mfgState;
    outletAccounts.thomasnet = thomasnetState;

    return {
      accounts: {
        xometry: xometryState,
        mfg: mfgState,
        thomasnet: thomasnetState,
      },
      outletAccounts,
      mfgPrivateRfqUrl: sanitizeMfgPrivateRfqUrl(parsed.mfgPrivateRfqUrl) ?? '',
      defaultZip: typeof parsed.defaultZip === 'string' ? parsed.defaultZip.slice(0, 24) : DEFAULT_ACCOUNT_PREFS.defaultZip,
      defaultRegion: typeof parsed.defaultRegion === 'string' ? parsed.defaultRegion.slice(0, 60) : DEFAULT_ACCOUNT_PREFS.defaultRegion,
      defaultCurrency: parsed.defaultCurrency === 'CNY' || parsed.defaultCurrency === 'EUR' ? parsed.defaultCurrency : 'USD',
      defaultTolerance:
        typeof parsed.defaultTolerance === 'string' && parsed.defaultTolerance.trim()
          ? parsed.defaultTolerance.slice(0, 120)
          : DEFAULT_ACCOUNT_PREFS.defaultTolerance,
    };
  } catch {
    return {
      ...DEFAULT_ACCOUNT_PREFS,
      accounts: { ...DEFAULT_ACCOUNT_PREFS.accounts },
      outletAccounts: { ...DEFAULT_ACCOUNT_PREFS.outletAccounts },
    };
  }
}

export function saveAccountPreferences(prefs: AccountPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    const synced: AccountPreferences = {
      ...prefs,
      outletAccounts: {
        ...(prefs.outletAccounts ?? {}),
        xometry: prefs.accounts.xometry,
        mfg: prefs.accounts.mfg,
        thomasnet: prefs.accounts.thomasnet,
      },
    };
    window.localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify(synced));
    emitStoreChange();
  } catch {
    // Ignore storage quota / private mode failures gracefully.
  }
}

export function loadTrackedOrders(): TrackedOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.orders);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (o): o is TrackedOrder =>
          Boolean(
            o &&
              typeof o === 'object' &&
              typeof o.id === 'string' &&
              typeof o.projectSlug === 'string' &&
              typeof o.platform === 'string' &&
              /^[a-z0-9_]{2,40}$/.test(o.platform),
          ),
      )
      .map((o) => ({
        ...o,
        // Automatic migration for legacy R78 records without explicit stage
        stage: o.stage ?? (isManufacturePlatform(o.platform) ? 'cnc_mfg' : undefined),
      }));
  } catch {
    return [];
  }
}

export function saveTrackedOrders(orders: TrackedOrder[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders.slice(0, 200)));
    emitStoreChange();
  } catch {
    // Ignore storage errors gracefully.
  }
}

export function getActiveOrderId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_KEYS.activeOrderId);
  } catch {
    return null;
  }
}

export function setActiveOrderId(orderId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (orderId) {
      window.localStorage.setItem(STORAGE_KEYS.activeOrderId, orderId);
      window.localStorage.removeItem(STORAGE_KEYS.guideDismissed);
    } else {
      window.localStorage.removeItem(STORAGE_KEYS.activeOrderId);
    }
    emitStoreChange();
  } catch {
    // Ignore storage errors gracefully.
  }
}

export function upsertTrackedOrder(order: TrackedOrder): TrackedOrder[] {
  const existing = loadTrackedOrders();
  const idx = existing.findIndex((o) => o.id === order.id);
  const next = idx >= 0 ? existing.map((o, i) => (i === idx ? order : o)) : [order, ...existing];
  saveTrackedOrders(next);
  setActiveOrderId(order.id);
  return next;
}

export function updateTrackedOrder(orderId: string, patch: Partial<TrackedOrder>): TrackedOrder[] {
  const existing = loadTrackedOrders();
  const next = existing.map((o) =>
    o.id === orderId ? { ...o, ...patch, updatedAt: new Date().toISOString() } : o,
  );
  saveTrackedOrders(next);
  return next;
}

export function deleteTrackedOrder(orderId: string): TrackedOrder[] {
  const next = loadTrackedOrders().filter((o) => o.id !== orderId);
  saveTrackedOrders(next);
  if (getActiveOrderId() === orderId) {
    const fallback = next.find((o) => o.status !== 'delivered')?.id ?? null;
    setActiveOrderId(fallback);
  }
  return next;
}

export function broadcastExtensionHandoff(payload: {
  orderId: string;
  projectSlug: string;
  projectTitle: string;
  platform: string;
  stage?: TrackedOrderStage;
  displayName?: string;
  briefLang?: 'zh' | 'en';
  process: string;
  material: string;
  finish: string;
  tolerance: string;
  qty: number;
  leadTime: string;
  englishRfqBrief: string;
  outletBrief?: string;
  steps?: readonly string[];
  lang: 'zh' | 'en';
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.postMessage(
      {
        type: 'CREATIVE_GUILD_RFQ_HANDOFF',
        version: 2,
        payload,
      },
      window.location.origin,
    );
  } catch {
    // Ignore postMessage failure in restricted contexts.
  }
}

export function buildRfqPackDownloadUrl(slug: string, config: TrackedOrderConfig, format?: 'manifest'): string {
  const params = new URLSearchParams();
  params.set('platform', config.platform);
  if (format) params.set('format', format);
  if (config.process) params.set('process', config.process);
  if (config.material) params.set('material', config.material);
  if (config.finish) params.set('finish', config.finish);
  if (config.tolerance) params.set('tolerance', config.tolerance);
  if (config.qty) params.set('qty', String(config.qty));
  if (config.leadTime) params.set('leadTime', config.leadTime);
  if (config.notes) params.set('notes', config.notes);
  if (config.thomasMode) params.set('thomasMode', config.thomasMode);
  if (config.pcbAssembly) params.set('pcbAssembly', config.pcbAssembly);
  if (config.printTech) params.set('printTech', config.printTech);
  if (config.channelMode) params.set('channelMode', config.channelMode);
  if (config.targetPrice) params.set('targetPrice', config.targetPrice);
  return `/api/projects/${encodeURIComponent(slug)}/rfq-pack?${params.toString()}`;
}

export function countCompletedSteps(stepsDone: [boolean, boolean, boolean, boolean, boolean]): number {
  return stepsDone.filter(Boolean).length;
}
