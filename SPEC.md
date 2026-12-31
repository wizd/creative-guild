# 创客公会 Creative Guild 规格

线上地址：https://guild.vcorp.ai 。本文记录当前架构与契约，改动代码时同步覆盖。

## 范围

全动态内容加载的双语创客项目分享平台：
- 浏览、分类筛选、实时防抖搜索、排序（最新 / 难度 / 成本）、加载更多与手动刷新全部由 `/api/projects` 动态驱动；首屏 SSR 直出保障 SEO。
- 查看制作四阶段、BOM 成本估算、在线 3D 预览（`.stl` + `.glb`/`.gltf`）、组装指南、作者与开源协议、衍生版本，支持从任意阶段 Fork。
- 多用户凭据系统（根管理员 + 签发的 `cg_live_...` 发布凭据），支持通过 `/mcp` 与 `POST /api/assets` 实时发布、更新、删除项目及上传素材到持久卷 `/app/data`。

## 技术栈

Next.js 15 (App Router, `force-dynamic`) · React 19 · TypeScript · Tailwind CSS 4 · `better-sqlite3` · Zod · Three.js (`STLLoader` + `GLTFLoader`) · PM2 · Docker Named Volume。Node ≥ 22.18。

## 目录

| 路径 | 内容 |
|---|---|
| `src/lib/storage.ts` | `DATA_DIR` / `DATABASE_PATH` / `UPLOAD_DIR` 统一路径与目录自动初始化 |
| `src/lib/db.ts` | SQLite 连接与 `user_version` 增量迁移（v1 → v2） |
| `src/lib/credentials.ts` | 多用户凭据签发（SHA-256 哈希存储）、`timingSafeEqual` 校验、列举与吊销 |
| `src/lib/assets.ts` | 持久卷素材上传校验（白名单扩展名 + 文件魔数）、原子落盘与路径穿越防护 |
| `src/lib/schema.ts`、`taxonomy.ts` | 全部 Zod 输入校验与分类/阶段/排序枚举 |
| `src/lib/projects.ts` | 项目查询/排序/统计、创建、局部更新、幂等 upsert、归属鉴权删除、Fork、导入 |
| `src/lib/mcp.ts` + `src/app/mcp/route.ts` | 12 个 JSON-RPC / MCP 工具与 10 MB 请求体路由 |
| `src/app/api/projects/` | `GET /api/projects` 与 `GET /api/projects/[slug]`（`no-store`） |
| `src/app/api/assets/route.ts` | `POST /api/assets`（multipart 大文件上传，≤50 MB，Bearer 鉴权） |
| `src/app/assets/[kind]/[filename]/route.ts` | `GET /assets/{thumbs,models,files}/{filename}` 流式静态服务（`createReadStream` + ETag + CORS） |
| `src/components/project-browser.tsx` | 首页动态筛选、实时防抖搜索、排序、刷新、骨架屏与加载更多 |
| `src/components/stl-viewer.tsx` | Three.js 3D 查看器（`.stl` + `.glb`/`.gltf`），含 WebGL2 分层容错、Canvas 2D 软件 3D 无缝兜底、请求重试与失败重试按钮 |
| `src/lib/model-viewer.ts`、`software-3d-renderer.ts` | 3D 模型拉取重试、GLB 损坏贴图剥离兜底、优先 GLB 初始选中与 Canvas 2D 画家算法交互渲染器 |
| `src/components/whoami-tester.tsx` | `/[lang]/agents` 纯前端凭据自检卡片 |
| `scripts/manage.ts` | CLI：项目 list/delete/backup，凭据 `token create/list/revoke` |
| `scripts/import.ts` | 手动批量导入工具（不再在容器启动时自动执行） |
| `deploy/` | `deploy.ps1`（Windows 本机）→ `remote.sh`（服务器）→ `compose.yml` |

## 数据模型（Schema v2）

- **`projects` 表**：`id, slug, title_zh, title_en, description_zh, description_en, category, phases(JSON), bom(JSON), cost_estimate, difficulty, github_url, thumbnail, created_at, updated_at, forked_from, forked_phase, author_name, credential_id, license`。
- **`credentials` 表**：`id, label, author_name, author_url, role ('admin'|'publisher'), token_prefix, token_hash (SHA-256 UNIQUE), created_at, last_used_at, revoked_at`。
- `category`：`3d-print | plush | papercraft | electronics | mechanical | hybrid | online-service`。
- `phases`：固定四项 `design → prototype → manufacturing → product`，支持 `.stl` / `.glb` / `.gltf` 3D 模型链接。
- 金额统一人民币，`license` 默认 `'MIT'`。

## 路由

| 路由 | 缓存策略 | 说明 |
|---|---|---|
| `/` | 动态重定向 | 按 `lang` cookie / `Accept-Language` 跳到 `/zh` 或 `/en` |
| `/{lang}` | `force-dynamic` | SSR 首屏 + 客户端 `/api/projects` 动态加载 |
| `/{lang}/projects/{slug}` | `force-dynamic` | 详情页（3D STL/GLB/GLTF 预览、作者、协议、阶段、BOM、Fork） |
| `/{lang}/projects/{slug}/fork` | `force-dynamic` | 匿名网页 Fork 表单 |
| `/{lang}/agents` | `force-dynamic` | MCP 接入指南、凭据验证卡片（whoami）、12 方法 Schema |
| `GET /api/projects` | `no-store` | `{ projects, total, counts, limit, offset }`，支持 `category`/`q`/`limit`/`offset`/`sort` |
| `GET /api/projects/{slug}` | `no-store` | `{ project, forks }` |
| `POST /api/assets` | `no-store` | Bearer 鉴权 multipart 上传（`kind=thumb|model|file`，≤50 MB） |
| `GET /assets/{kind}/{filename}` | `immutable` + ETag | 从 `UPLOAD_DIR` 动态读取，CORS `*`，严格防路径穿越 |
| `POST /mcp` | `no-store` | JSON-RPC 2.0 + MCP Streamable HTTP（上限 10 MB），见 `docs/MCP.md` |
| `GET /healthz` | `force-dynamic` | `{ ok, projects }` |

## 安全与持久卷

- 持久卷：`creative_guild_data` 挂载于容器 `/app/data`（`DATA_DIR=/app/data`、`DATABASE_PATH=/app/data/db/guild.db`、`UPLOAD_DIR=/app/data/uploads`）；`./backups:/app/backups` 存放最近 10 份部署前在线 SQLite 热备。
- `Dockerfile` 仅执行 `pm2-runtime start ecosystem.config.cjs`，绝不在启动时自动导入示例种子。
- 数据库绝不存明文凭据，仅存 `token_prefix`（前 14 位）与 SHA-256 `token_hash`，校验使用 `timingSafeEqual`。
- 权限隔离：`publisher` 仅可修改/删除自己 `credential_id` 名下的项目；`admin`（含 `.env` 根凭据 `GUILD_API_TOKEN`）可管理任意项目并签发/列举/吊销凭据。
- 文件上传校验白名单扩展名 + 魔数 + 原子落盘，读取严格防路径穿越与符号链接。

## 验证矩阵

| 检查 | 覆盖 |
|---|---|
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | v1→v2 迁移、多用户凭据与权限隔离、upsert/update/delete/upload_asset/whoami/凭据管理、`/api/projects` 排序与筛选、`/assets` 魔数与路径穿越防护 |
| `npm run test:e2e` | 无头 Chromium：SSR + 动态分类/搜索/排序/刷新、STL + GLB 3D 预览、Agents whoami 验证、多用户 MCP 发布即时生效、深色模式、手机端无横向滚动 |
| `gitleaks` / `hadolint` / `shellcheck` | 零密钥泄露、Dockerfile 与部署脚本静态检查 |
