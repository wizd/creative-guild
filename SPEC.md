# 创客公会 Creative Guild 规格

线上地址：https://guild.vcorp.ai 。本文记录当前架构与契约，改动代码时同步覆盖。

## 范围

全动态内容加载的双语创客项目工程技术手册与美国制造业直接下单平台：
- 浏览、分类筛选、工程特性筛选（3D PCB / 嘉立创真板 / 软件界面 / 装配图集 / 场景预览 / 3D 多视图）、实时防抖搜索、排序（最新 / 难度 / 成本）、加载更多与手动刷新全部由 `/api/projects` 动态驱动；首屏 SSR 直出保障 SEO。
- 项目详情页全面支持工程可视化工作台（3D 预览、模型多视图、场景预览、嘉立创 EDA Pro PCB 设计与打板、分步装配图集、机内线束与逐针复核表、H0–H6 质检门禁、软件界面画廊、增强 BOM）以及**「直接向美国制造平台下单」工作台（`#order-manufacture`）**。
- **美国制造业平台用户账号直接/辅助下单 + 持续用户指引系统（Xometry.com / MFG.com / Thomasnet.com）**：
  - 所有平台 URL、支持 CAD 格式、单文件体积限制、DOM 选择器提示与认证/验证码说明均严格基于上游实测真源 `20270102-e38709be`（`PLATFORM_INTEGRATION_SPEC.json`）。
  - 严格零信任（`[P7]`）：服务端绝不收集、存储或透传任何第三方账号密码或 Cookie；所有偏好与追踪订单 100% 存储在用户浏览器 `localStorage`；绝不绕过 reCAPTCHA / DataDome；绝不自动点击最终提交或付款按钮。
  - 纯英文询价单（`[P24]`）：所有发往美国平台的 RFQ Brief 与发单包内 `RFQ_SPEC_<platform>.txt` 严格剔除中文字符，确保 100% 纯自然工业英文。
  - 一键打包 API（`GET /api/projects/[slug]/rfq-pack`）：支持 JSON manifest（`format=manifest`）与流式标准 PKZIP 发单包（自动收录项目本地 CAD/制造文件、`BOM.csv`、`RFQ_SPEC_<platform>.txt`、`RFQ_SPEC_<platform>.json`、`HOW_TO_UPLOAD.txt`），防路径穿越与符号链接并限制最大打包体积。
  - 开源 Chrome Manifest V3 伴侣插件（`companion-extension/` + `GET /api/companion/extension.zip`）与零安装 Bookmarklet：最小权限 `storage` + 4 个白名单域名，在目标平台以 Shadow DOM 悬浮分步指引、安全预填可见字段、高亮上传区并回传报价链接至 `/[lang]/manufacture?log_order=...&quote_url=...`。
  - 全站跨页持续指引悬浮条（`OrderGuideBar`）+ 独立双语「制造下单与指引中心」（`/[lang]/manufacture`）。
- 平台严格收口为 **6 大品类**（`3d-print` / `plush` / `electronics` / `mechanical` / `hybrid` / `online-service`），应用层 Zod 校验与 SQLite 触发器双重拒绝任何非白名单分类写入。
- 100% 向后兼容所有既有 104 个项目。
- 多用户凭据系统（根管理员 + 签发的 `cg_live_...` 发布凭据），支持通过 `/mcp` 与 `POST /api/assets` 实时发布、更新项目及上传素材（含 `kind=image` 高清工程图）到持久卷 `/app/data`。

## 技术栈

Next.js 15 (App Router, `force-dynamic`) · React 19 · TypeScript · Tailwind CSS 4 · `better-sqlite3` · Zod · Three.js (`STLLoader` + `GLTFLoader`) · Zero-Dependency PKZIP (`node:zlib`) · Chrome MV3 · PM2 · Docker Named Volume。Node ≥ 22.18。

## 目录

| 路径 | 内容 |
|---|---|
| `src/lib/storage.ts` | `DATA_DIR` / `DATABASE_PATH` / `UPLOAD_DIR` 统一路径与 `thumbs/models/files/images` 自动初始化 |
| `src/lib/db.ts` | SQLite 连接与 `user_version` 增量迁移（v1 → v2 → v3 `engineering_spec` → v4 清理历史下架品类并加 6 类白名单触发器） |
| `src/lib/credentials.ts` | 多用户凭据签发（SHA-256 哈希存储）、`timingSafeEqual` 校验、列举与吊销 |
| `src/lib/assets.ts` | 持久卷素材上传校验（`thumb/model/file/image`、白名单扩展名 + 魔数 + SVG 安全过滤）、原子落盘与路径穿越防护 |
| `src/lib/engineering.ts` | 客户端/服务端共用 `EngineeringSpec` 类型与摘要标记计算（不含 zod） |
| `src/lib/manufacture.ts` | 三大美国制造平台实测模型、智能工艺推荐引擎、纯英文 RFQ 生成器（`[P24]`）、域名白名单 URL 构造、`localStorage` 订单追踪与插件通信协议 |
| `src/lib/zip.ts` | 零依赖标准 PKZIP 2.0 构造器（CRC-32 + raw-DEFLATE + UTF-8 文件名） |
| `src/lib/rfq-pack.ts` | 服务端安全文件解析（防路径穿越/符号链接 + 40 MB 体积上限）、RFC-4180 `BOM.csv`、manifest 与 `.zip` 发单包构建 |
| `src/lib/companion-pack.ts` | Chrome MV3 伴侣插件白名单文件打包器 |
| `src/lib/schema.ts`、`taxonomy.ts` | 全部 Zod 输入校验（含 `engineering_spec` 与增强 BOM）与分类/工程特性/阶段/排序枚举 |
| `src/lib/projects.ts` | 项目查询/排序/特性筛选/统计、创建、局部更新、幂等无损 upsert、归属鉴权删除、Fork、导入 |
| `src/lib/mcp.ts` + `src/app/mcp/route.ts` | 12 个 JSON-RPC / MCP 工具与 10 MB 请求体路由 |
| `src/app/api/projects/` | `GET /api/projects`、`GET /api/projects/[slug]` 与 `GET /api/projects/[slug]/rfq-pack`（manifest & `.zip`，`no-store`） |
| `src/app/api/companion/extension.zip/route.ts` | `GET /api/companion/extension.zip` 下载 MV3 伴侣插件包 |
| `src/app/api/assets/route.ts` | `POST /api/assets`（multipart 上传：`image` ≤15 MB，其余 ≤50 MB，Bearer 鉴权） |
| `src/app/assets/[kind]/[filename]/route.ts` | `GET /assets/{thumbs,models,files,images}/{filename}` 流式静态服务（ETag + CORS + SVG sandbox CSP） |
| `src/app/[lang]/manufacture/page.tsx` | 独立双语「制造下单与持续指引中心」（账号偏好、追踪台、伴侣插件与 Bookmarklet、三平台选型与 DFM 指南） |
| `src/components/manufacturing-workbench.tsx` | 项目详情页 `#order-manufacture` 三平台直接下单工作台与内联 5 步持续指引 |
| `src/components/order-guide-bar.tsx` | 导航栏活跃订单徽标与全站底部跨页持续指引悬浮条 |
| `src/components/manufacture-hub.tsx` | 制造下单中心客户端交互总控（支持 `?log_order=...&quote_url=...` 回调、CSV/JSON 导出） |
| `companion-extension/` | 开源 Chrome MV3 辅助下单伴侣插件（`manifest.json`、`content-guild.js`、`content-vendor.js`、`popup.html/js`、`README.md`、`icons/`） |
| `deploy/` | `deploy.ps1`（Windows 本机）→ `remote.sh`（服务器）→ `compose.yml` |

## 数据模型（Schema v4）

- **`projects` 表**：v4 6 大品类白名单触发器（`3d-print`, `plush`, `electronics`, `mechanical`, `hybrid`, `online-service`），本轮零数据库结构变更，100% 保留线上 104 个项目。
- **`credentials` 表**：`id, label, author_name, author_url, role ('admin'|'publisher'), token_prefix, token_hash (SHA-256 UNIQUE), created_at, last_used_at, revoked_at`。
- **浏览器本地状态（`localStorage`，零服务端存储）**：`cg_mfg_account_prefs_v1`、`cg_mfg_orders_v1`、`cg_mfg_active_order_id_v1`。

## 验证矩阵

| 检查 | 覆盖 |
|---|---|
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | 既有 34 项测试 + `tests/manufacture.test.ts`（工艺推荐、纯英文 `[P24]` 断言、`https://*.mfg.com/*` 白名单、manifest & ZIP 完整性、路径穿越/符号链接拒绝、体积上限、MV3 伴侣插件权限校验） |
| `npm run test:e2e` | 无头 Chromium：既有全套 E2E + 项目页 `#order-manufacture` 工作台、RFQ pack manifest & `.zip` HTTP 200、`/zh/manufacture` & `/en/manufacture`、账号偏好校验与持久化、跨页/刷新 `OrderGuideBar` 持久性、`?log_order` 回调、伴侣插件 `.zip` HTTP 200、375px 零横向溢出与 0 控制台错误 |
| `gitleaks` / `hadolint` / `shellcheck` | 零密钥泄露、Dockerfile 与部署脚本静态检查 |
