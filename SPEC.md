# 创客公会 Creative Guild 规格

线上地址：https://guild.vcorp.ai 。本文记录当前架构与契约，改动代码时同步覆盖。

## 范围

全动态内容加载的双语创客项目工程技术手册与**创客全链路多出口系统（Full-Lifecycle Multi-Outlet Ecosystem）**：
- 浏览、分类筛选、工程特性筛选（3D PCB / 嘉立创真板 / 软件界面 / 装配图集 / 场景预览 / 3D 多视图）、实时防抖搜索、排序（最新 / 难度 / 成本）、加载更多与手动刷新全部由 `/api/projects` 动态驱动；首屏 SSR 直出保障 SEO。
- 项目详情页全面支持工程可视化工作台（3D 预览、模型多视图、场景预览、嘉立创 EDA Pro PCB 设计与打板、分步装配图集、机内线束与逐针复核表、H0–H6 质检门禁、软件界面画廊、增强 BOM）以及**「创客全链路多出口工作台」（`#order-manufacture`）**。
- **全链路 5 大阶段 × 41 个已核验出口（`src/lib/outlets.ts` + `src/lib/manufacture.ts`）**：
  1. **PCB 打板 / SMT（8）**：嘉立创国内站 (`jlc_cn`)、JLCPCB (`jlcpcb`)、PCBWay (`pcbway`)、Seeed Fusion (`seeed_fusion`)、OSH Park (`oshpark`)、NextPCB (`nextpcb`)、AISLER (`aisler`)、Elecrow (`elecrow`)；内置 **`[P27]` 工程诚实门禁**（`fab_ready === true` 绿标可投产；原型板醒目琥珀告警并在 `.zip` 附带 `PROTOTYPE_WARNING.txt`）。
  2. **3D 打印 · 拓竹生态（8）**：拓竹 MakerWorld 国内站 (`bambu_cn`)、Bambu MakerWorld Global (`bambu_global`)、嘉立创 3D 国内 (`jlc3dp_cn`)、JLC3DP 国际 (`jlc3dp_global`)、未来工场 WeNext (`wenext`)、Craftcloud (`craftcloud`)、PCBWay 3D (`pcbway_3d`)、Printables (`printables`)；自动识别 `.3mf` 拓竹拿来即打配置。
  3. **CNC / 钣金 / 毛绒软包工业打样（5）**：100% 保留 R78 实测美国三平台（`xometry` / `mfg` / `thomasnet`），新增嘉立创 CNC (`jlc_cnc`) 与 1688 源头工厂柔性打样动态深链 (`alibaba_1688`)。
  4. **项目整体众筹（7）**：Kickstarter (`kickstarter`)、Indiegogo (`indiegogo`)、Crowd Supply (`crowdsupply`)、BackerKit (`backerkit`)、摩点 (`modian`)、小米有品众筹 (`xiaomiyoupin`)、Makuake (`makuake`)。
  5. **国内外电商与数字上架（13）**：国内（淘宝·天猫 / 京东 / 拼多多 / 小红书店铺 / 抖音小店）+ 海外/开源硬件（Amazon / Walmart / Etsy / Shopify / Tindie / Lectronz）+ 零库存数字变现（Cults3D / Creem）。
- **硬性安全与合规门禁**：
  - **`[P24]` 外发语言纯净铁律**：28 个海外出口生成的规格/众筹/Listing 文案与 `.zip` 内文本 100% 纯自然英文（0 CJK 字符）；13 个国内出口 100% 纯自然中文（无双语对照块）。
  - **`[P7]` 严格零信任**：服务端绝不收集、存储或透传任何第三方账号密码或 Cookie；所有偏好与追踪记录 100% 存储在用户浏览器 `localStorage`；绝不绕过验证码；绝不自动点击最终提交/付款/发布按钮；MFG Private RFQ URL 严格白名单 `https://*.mfg.com/*`；打包路径防目录穿越与符号链接。
  - **一键打包 API**：`GET /api/projects/[slug]/rfq-pack` 与别名 `GET /api/projects/[slug]/outlet-pack`（100% 向后兼容 R78 `xometry|mfg|thomasnet`），支持 `?format=overview`（全链路推荐矩阵）、`?format=manifest&platform=<id>` 与阶段自适应 `.zip` 打包。
  - **Chrome MV3 伴侣插件 v2.0（`companion-extension/` + `GET /api/companion/extension.zip`）与 Bookmarklet v2.0**：仅申请 `storage` + 明确白名单域名（严禁 `<all_urls>`），在目标平台以 Shadow DOM 展示阶段徽章、5 步实时指引、安全预填可见字段、高亮上传区与进度回传。
  - **全站独立出口中心**：`/[lang]/manufacture` 与 `/[lang]/outlets` 双路由复用同一中心（任意项目规划器、41 出口目录与账号状态、全链路 5 阶段追踪台、伴侣插件 v2.0 与五大环节选型避坑百科），配合全站底部跨页悬浮持续指引条（`OrderGuideBar`）。
- 平台严格收口为 **6 大品类**（`3d-print` / `plush` / `electronics` / `mechanical` / `hybrid` / `online-service`），100% 向后兼容线上 104 个项目与 `featureCounts`。

## 技术栈

Next.js 15 (App Router, `force-dynamic`) · React 19 · TypeScript · Tailwind CSS 4 · `better-sqlite3` · Zod · Three.js (`STLLoader` + `GLTFLoader`) · Zero-Dependency PKZIP (`node:zlib`) · Chrome MV3 · PM2 · Docker Named Volume。Node ≥ 22.18。

## 目录

| 路径 | 内容 |
|---|---|
| `src/lib/outlets.ts` | 5 大阶段 × 41 个已核验出口注册表、`analyzeProjectOutlets` 推荐与定价引擎、`[P27]` PCB 诚实门禁、`[P24]` 单语规格/众筹/Listing 生成器、1688 动态深链与 Bookmarklet v2.0 |
| `src/lib/manufacture.ts` | R78 美国三平台实测模型（向后兼容）、域名白名单校验、支持 41 出口与历史迁移的 `localStorage` 追踪存储与插件通信协议 |
| `src/lib/rfq-pack.ts` | 服务端安全文件解析（含视觉素材防穿越/防符号链接 + 内存上限）、`buildProjectOutletsOverview`、`buildOutletManifest` 与阶段自适应 `buildOutletPackZip`（含 `PROTOTYPE_WARNING.txt`） |
| `src/lib/hub-projects.ts` | 出口中心服务端全站项目轻量加载器 |
| `src/app/api/projects/[slug]/rfq-pack/route.ts` | 升级支持 `overview` / `manifest` / `.zip` 及全部 41 出口（100% 兼容 R78） |
| `src/app/api/projects/[slug]/outlet-pack/route.ts` | 全链路出口打包 API 别名路由 |
| `src/app/[lang]/manufacture/page.tsx` & `outlets/page.tsx` | 全链路制造与上架出口中心双路由 |
| `src/components/manufacturing-workbench.tsx` | 项目详情页 `#order-manufacture` 4 步接力地图 + 5 阶段 Tab + 地区筛选 + PCB 诚实门禁 + 5 步持续指引 |
| `src/components/manufacture-hub.tsx` | 全站独立出口中心 4 大板块（任意项目规划器、41 出口目录、全链路追踪台、插件 v2.0 与五大百科） |
| `src/components/order-guide-bar.tsx` | 导航栏活跃计数徽标与带阶段标签的全站底部跨页持续指引悬浮条 |
| `companion-extension/` | Chrome MV3 辅助下单与上架伴侣插件 v2.0（`storage` + 明确白名单域名，无 `<all_urls>`） |
| `deploy/` | `deploy.ps1`（Windows 本机）→ `remote.sh`（服务器）→ `compose.yml` |

## 验证矩阵

| 检查 | 覆盖 |
|---|---|
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | 48 项单元测试：含既有 39 项零回归 + `tests/outlets.test.ts`（41 出口完整性、`[P12]` 零禁用渠道断言、`[P24]` 28 海外纯英文 / 13 国内纯中文强断言、`[P27]` PCB `fab_ready` 门禁与 `PROTOTYPE_WARNING.txt`、6 大品类推荐、5 阶段打包 ZIP 与防穿越、PCB 打包真实 `basename` 扩展名保留、PCB 阶段切换 `ENIG / HASL` 工艺自动联动、MV3 v2.0 权限白名单） |
| `npm run test:e2e` | 无头 Chromium：项目页 5 阶段 Tab 切换、9 代表出口 manifest & `.zip` HTTP 200、`/zh/manufacture` & `/en/manufacture` & `/zh/outlets`、任意项目规划器交互、跨页 `OrderGuideBar` 阶段标签与持久性、伴侣插件 v2.0 `.zip` HTTP 200、375px 零横向溢出、0 控制台/水合错误 |
| `gitleaks` / `hadolint` / `shellcheck` | 零密钥泄露、Dockerfile 与部署脚本静态检查 |
