# 创客公会 Creative Guild 规格

线上地址：https://guild.vcorp.ai 。本文记录当前架构与契约，改动代码时同步覆盖。

## 范围

全动态内容加载的双语创客项目工程技术手册平台：
- 浏览、分类筛选、工程特性筛选（3D PCB / 嘉立创真板 / 软件界面 / 装配图集 / 场景预览 / 3D 多视图）、实时防抖搜索、排序（最新 / 难度 / 成本）、加载更多与手动刷新全部由 `/api/projects` 动态驱动；首屏 SSR 直出保障 SEO。
- 项目详情页全面支持「执行力小达人（ZXDR-V1 Rev D）全维度可视化工程工作台」标准：顶部动态快捷工程锚点条、在线 3D 预览（`.stl` + `.glb`/`.gltf` + Canvas 2D 软件 3D 兜底）、3D 模型与成品多视图画廊（`#model-gallery`）、使用场景预览画廊（`#scene-previews`）、嘉立创 EDA Pro PCB 设计与可打板生产区（云端工程直链、规格卡、实测指标/超限表、3D PCB 渲染图自动置顶大尺寸 2 列展示 + 2D 图层切换、打板/SMT 包下载）、分步装配图集（`#assembly-gallery`）、可筛选机内线束与逐针复核表（375px 零横向溢出）、H0–H6 质检门禁、软件界面与控制台画廊（`#software-ui`，带 Desktop/Mobile/OLED/Hardware 角标）、制作阶段（Phases）缩略图联动跳转、支持立创料号一键不折行复制与筛选的增强 BOM、统一无障碍工程图 Lightbox 放大器。
- 平台严格收口为 **6 大品类**（`3d-print` / `plush` / `electronics` / `mechanical` / `hybrid` / `online-service`），应用层 Zod 校验与 SQLite 触发器双重拒绝任何非白名单分类写入。
- 100% 向后兼容所有既有 104 个未含 `engineering_spec` 的项目（按需隐藏新区块，零空白占位）。
- 多用户凭据系统（根管理员 + 签发的 `cg_live_...` 发布凭据），支持通过 `/mcp` 与 `POST /api/assets` 实时发布、更新项目及上传素材（含 `kind=image` 高清工程图）到持久卷 `/app/data`。

## 技术栈

Next.js 15 (App Router, `force-dynamic`) · React 19 · TypeScript · Tailwind CSS 4 · `better-sqlite3` · Zod · Three.js (`STLLoader` + `GLTFLoader`) · PM2 · Docker Named Volume。Node ≥ 22.18。

## 目录

| 路径 | 内容 |
|---|---|
| `src/lib/storage.ts` | `DATA_DIR` / `DATABASE_PATH` / `UPLOAD_DIR` 统一路径与 `thumbs/models/files/images` 自动初始化 |
| `src/lib/db.ts` | SQLite 连接与 `user_version` 增量迁移（v1 → v2 → v3 `engineering_spec` → v4 清理历史下架品类并加 6 类白名单触发器） |
| `src/lib/credentials.ts` | 多用户凭据签发（SHA-256 哈希存储）、`timingSafeEqual` 校验、列举与吊销 |
| `src/lib/assets.ts` | 持久卷素材上传校验（`thumb/model/file/image`、白名单扩展名 + 魔数 + SVG 安全过滤）、原子落盘与路径穿越防护 |
| `src/lib/engineering.ts` | 客户端/服务端共用 `EngineeringSpec` 类型与摘要标记计算（不含 zod） |
| `src/lib/schema.ts`、`taxonomy.ts` | 全部 Zod 输入校验（含 `engineering_spec` 与增强 BOM）与分类/工程特性/阶段/排序枚举 |
| `src/lib/projects.ts` | 项目查询/排序/特性筛选/统计、创建、局部更新、幂等无损 upsert、归属鉴权删除、Fork、导入 |
| `src/lib/mcp.ts` + `src/app/mcp/route.ts` | 12 个 JSON-RPC / MCP 工具与 10 MB 请求体路由 |
| `src/app/api/projects/` | `GET /api/projects`（含 `has_lceda_pcb`/`has_pcb_3d`/`has_assembly_gallery`/`has_scene_previews` 与 `featureCounts`）与 `GET /api/projects/[slug]`（`no-store`） |
| `src/app/api/assets/route.ts` | `POST /api/assets`（multipart 上传：`image` ≤15 MB，其余 ≤50 MB，Bearer 鉴权） |
| `src/app/assets/[kind]/[filename]/route.ts` | `GET /assets/{thumbs,models,files,images}/{filename}` 流式静态服务（ETag + CORS + SVG sandbox CSP） |
| `src/components/image-lightbox.tsx` | 统一无障碍工程图 Lightbox（1×/1.5×/2×/3× 缩放、滚轮、键盘 Escape/左右切图、触控滑动、焦点回收） |
| `src/components/engineering-workbench.tsx` | 场景预览画廊、嘉立创 EDA Pro PCB 区、分步装配图集、可筛选线束/逐针表与 H0–H6 质检门禁 |
| `src/components/bom-workbench.tsx` | 兼容简版 BOM 与板级工程 BOM（筛选、立创料号不折行复制、立创商城直链） |
| `src/components/section-anchor-nav.tsx` | 顶部动态工程锚点条 |
| `src/components/project-browser.tsx`、`project-card.tsx` | 首页动态浏览、分类 + 工程特性筛选与工程徽章卡片 |
| `src/components/stl-viewer.tsx` | Three.js 3D 查看器（`.stl` + `.glb`/`.gltf` + Canvas 2D 软件 3D 兜底） |
| `deploy/` | `deploy.ps1`（Windows 本机）→ `remote.sh`（服务器）→ `compose.yml` |

## 数据模型（Schema v4）

- **`projects` 表**：原有 v3 全部字段 + DB 级 `projects_category_insert_check` / `projects_category_update_check` 触发器，仅允许 6 大合法品类（`3d-print`, `plush`, `electronics`, `mechanical`, `hybrid`, `online-service`）。
- **`credentials` 表**：`id, label, author_name, author_url, role ('admin'|'publisher'), token_prefix, token_hash (SHA-256 UNIQUE), created_at, last_used_at, revoked_at`。
- `bom` 行支持可选工程字段：`designator`、`footprint`、`smt_lib`、`side`、`lcsc`、`lcsc_url`。
- 列表摘要计算标记：`has_lceda_pcb`（严格要求 `fab_ready === true`）、`has_pcb_3d`（存在 `3d_top` 或 `3d_bottom` PCB 图）、`has_assembly_gallery`、`has_scene_previews`。

## 验证矩阵

| 检查 | 覆盖 |
|---|---|
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | v1/v2/v3→v4 迁移与下架品类自动清除、DB 触发器与 Zod/MCP 分类白名单硬拒绝（6 大品类）、`kind=image`（含 SVG 安全拦截与 15 MB 上限）、`engineering_spec` CRUD、增强 BOM、特性筛选、凭据与路径穿越 |
| `npm run test:e2e` | 无头 Chromium：SSR + 动态分类/工程特性筛选/搜索/排序/刷新、完整工程工作台测试项目（嘉立创 PCB、Lightbox 缩放/键盘切换/焦点回收、LCSC 不折行复制、场景预览、分步装配图集、逐针表筛选、H0–H6 门禁、375px 手机零横向溢出）并清理测试项 |
| `gitleaks` / `hadolint` / `shellcheck` | 零密钥泄露、Dockerfile 与部署脚本静态检查 |
