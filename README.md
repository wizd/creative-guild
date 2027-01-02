# 创客公会 Creative Guild

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Site](https://img.shields.io/badge/Live-guild.vcorp.ai-brightgreen)](https://guild.vcorp.ai)

全动态内容加载的开源硬件与创客项目分享平台：展示作品从 **设计（Design）→ 原型（Prototype）→ 制造（Manufacturing）→ 成品（Product）** 的完整过程，支持在线 3D 模型预览（`.stl` / `.glb` / `.gltf`）、物料清单（BOM）与成本估算、从任意阶段 Fork 衍生、多用户发布凭据与持久卷素材上传，以及面向 AI Agent 的标准 MCP JSON-RPC 接口。

A fully dynamic, open-source bilingual maker project sharing platform built with Next.js 15, SQLite, Three.js (`STLLoader` + `GLTFLoader`), and MCP. Publish projects and upload 3D/image assets live via personal credentials without rebuilding or restarting the container.

- 线上平台 / Live Site: https://guild.vcorp.ai
- 创客项目总库 / Maker Projects Monorepo: https://github.com/wizd/creative-guild-projects
- 架构与数据契约 / Architecture Spec: [SPEC.md](SPEC.md)
- Agent MCP 接口文档 / MCP API Docs: [docs/MCP.md](docs/MCP.md)

## 线上实测截图 / Live Site Showcase

| 首页与 6 大品类 + 工程特性筛选 / Home & Engineering Filters | 3D 模型交互预览与多视图画廊 / 3D Viewer & Multi-View Gallery |
|:---:|:---:|
| ![创客公会首页与工程筛选](docs/images/01-home-filters.png) | ![3D 模型交互预览与多视图画廊](docs/images/02-3d-model-preview.png) |
| **3D PCB 立体展台与嘉立创真板 / 3D PCB Showcase** | **分步工程装配图集与逐针表 / Step-by-Step Assembly Gallery** |
| ![执行力小达人 V1 3D PCB 展台](docs/images/03-pcb-3d-showcase.png) | ![#91 HaloThermostat 分步工程装配图集](docs/images/04-assembly-gallery.png) |
| **项目页 5 阶段全链路多出口工作台 / 5-Stage Full-Lifecycle Multi-Outlet Workbench** | **全链路制造与上架出口中心 / Full-Lifecycle Outlets Hub & Persistent Guide Bar** |
| ![执行力小达人项目页 5 阶段全链路多出口工作台与 PCB 验真门禁](docs/images/06-manufacture-workbench.png) | ![全链路制造与上架出口中心、104 项目规划器与悬浮指引条](docs/images/07-manufacture-hub.png) |

**软件界面与控制台画廊 / Software UI & Console Previews（Desktop · Mobile · OLED · Hardware）**

![ESP32 环境监测仪软件界面与 OLED 屏显画廊](docs/images/05-software-ui.png)

## 核心特性 / Features

- **创客全链路多出口系统（5 大阶段 × 41 个核验出口）/ Full-Lifecycle Multi-Outlet Ecosystem (`/[lang]/manufacture` & `/[lang]/outlets`)**: 让全站 104 个开源项目从设计文件一键通达 **① PCB 打板/SMT（8：嘉立创国内站 / JLCPCB / PCBWay / Seeed Fusion / OSH Park / NextPCB / AISLER / Elecrow，内置 `fab_ready` 工程诚实门禁与原型板 `PROTOTYPE_WARNING.txt`）**、**② 3D 打印与拓竹生态（8：拓竹 MakerWorld 国内外 + Bambu Studio `.3mf` 直打 / 嘉立创 3D / JLC3DP / 未来工场 WeNext / Craftcloud / PCBWay 3D / Printables）**、**③ CNC / 钣金 / 毛绒柔性打样（5：Xometry / MFG.com / Thomasnet / 嘉立创 CNC / 1688 源头工厂动态深链）**、**④ 国内外众筹（7：Kickstarter / Indiegogo / Crowd Supply / BackerKit / 摩点 / 小米有品众筹 / Makuake）** 与 **⑤ 国内外电商及数字变现（13：淘宝·天猫 / 京东 / 拼多多 / 小红书店铺 / 抖音小店 / Amazon / Walmart / Etsy / Shopify / Tindie / Lectronz / Cults3D / Creem）**。支持 `GET /api/projects/[slug]/outlet-pack`（兼 `rfq-pack` 完全向后兼容）一键打包单语规格/众筹/电商上架 `.zip`（海外 100% 纯自然英文、国内 100% 纯自然中文），配套零信任开源 Chrome MV3 伴侣插件 v2.0（`companion-extension/`，`/api/companion/extension.zip`）、免安装 Bookmarklet v2.0 与全站底部带阶段标签的跨页持续指引悬浮条（`OrderGuideBar`）。

- **全动态内容加载 / Fully Dynamic Loading**: 所有页面显式 `force-dynamic`，首页采用 SSR 首屏 + `/api/projects`（`no-store`）客户端动态筛选、实时防抖搜索、排序（最新/难度/成本）、刷新与加载更多；MCP 发布的项目即时可见。
- **持久卷与零数据丢失 / Persistent Volume (`/app/data`)**: Docker named volume `creative_guild_data` 挂载于 `/app/data`（SQLite 数据库 `/app/data/db/guild.db` + 动态上传素材 `/app/data/uploads/{thumbs,models,files}`），部署前自动在线 SQLite 热备到 `./backups/`（保留最近 10 份）。
- **多格式 3D 交互预览 / STL + GLB/GLTF 3D Preview**: 基于 Three.js，同时支持 `.stl` 与 `.glb`/`.gltf` 模型旋转、缩放、线框切换与包络尺寸显示。
- **多用户凭据与完整 MCP 发布接口 / Multi-User Credentials & MCP**: 支持根管理员凭据与个人发布凭据（`cg_live_...`，SHA-256 哈希存储），提供 12 个 MCP 方法（含 `whoami`、`upsert_project`、`update_project`、`delete_project`、`upload_asset` 及管理员凭据管理）以及 `POST /api/assets`（≤50 MB multipart 上传）。
- **中英双语 & 深色模式 / Bilingual (`/zh` & `/en`) & Dark Mode**: 自动按浏览器语言跳转，支持作者名与开源协议徽章展示。

## 技术栈 / Tech Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · `better-sqlite3` · Zod · Three.js · PM2 · Docker

## 本地运行 / Local Development

需要 Node 22.18 或更高版本（Requires Node.js >= 22.18）。

```bash
npm ci
npm run db:import -- data/seed/projects.json
npm run dev          # http://localhost:3000
```

环境变量参考 `.env.example`：

```env
SITE_URL=http://localhost:3000
DATA_DIR=./var
DATABASE_PATH=./var/db/guild.db
UPLOAD_DIR=./var/uploads
GUILD_API_TOKEN=dev-admin-token
```

## 部署与持久卷说明 / Deployment & Persistent Volume

### Docker Compose + Traefik (推荐 / Recommended)

先提交改动，再使用 `deploy/deploy.ps1`（传入目标 SSH 主机 `-Server user@your-host`）或在服务器运行 `deploy/remote.sh`：

```powershell
powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1 -Server user@your-host
```

持久卷约定（兼容 Docker Compose 与 Coolify）：
- **必须挂载持久卷到容器 `/app/data`**（在 `deploy/compose.yml` 中已声明 named volume `creative_guild_data:/app/data`）：
  - `DATA_DIR=/app/data`
  - `DATABASE_PATH=/app/data/db/guild.db`
  - `UPLOAD_DIR=/app/data/uploads`（应用首次启动自动创建 `thumbs/`、`models/`、`files/`）
- 在 Coolify 面板中部署时，请将 Persistent Storage 目的地路径设为 `/app/data`，并确保容器运行用户对该目录有读写权限。
- 容器启动命令仅运行 `pm2-runtime start ecosystem.config.cjs`，**不会**自动灌入示例种子数据（`scripts/import.ts` 仅作手动导入工具）。
- `deploy/remote.sh` 在每次部署前自动对运行中的 SQLite 执行在线热备至 `~/apps/creative-guild/backups/`（保留最近 10 份）；首次从旧版 `./var/guild.db` 升级时会自动将数据库无损迁移进持久卷 `/app/data/db/guild.db`。

### 直接使用 PM2 运行 / Standalone PM2

```bash
npm ci && npm run build
pm2 start ecosystem.config.cjs && pm2 save
```

## 运维与凭据管理 / Operations & Credentials CLI

```bash
# 查看项目 / 删除项目 / 热备数据库
docker exec creative-guild node scripts/manage.ts list
docker exec creative-guild node scripts/manage.ts delete <id_or_slug>
docker exec creative-guild node scripts/manage.ts backup /app/backups/manual.db

# 签发 / 列举 / 吊销发布凭据
docker exec creative-guild node scripts/manage.ts token create --name "Maker Name" --label "maker-cli" --role publisher
docker exec creative-guild node scripts/manage.ts token list
docker exec creative-guild node scripts/manage.ts token revoke <id_or_prefix>

# 手动批量导入（可选工具）
docker exec creative-guild node scripts/import.ts /app/data/projects.json
```

## 测试 / Testing

```bash
npm run typecheck
npm test
```

端到端浏览器测试（需先以 `GUILD_API_TOKEN=e2e-token` 启动本地站点并导入示例数据）：

```bash
npm run test:e2e
```

## 开源协议 / License

本项目采用 [MIT License](LICENSE) 开源。
