# 创客公会 Creative Guild

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Live Site](https://img.shields.io/badge/Live-guild.vcorp.ai-brightgreen)](https://guild.vcorp.ai)

开源硬件与创客项目分享平台：展示一件作品从 **设计（Design）→ 原型（Prototype）→ 制造（Manufacturing）→ 成品（Product）** 的完整过程，支持在线 3D STL 预览、物料清单（BOM）与成本估算、从任意阶段 Fork 衍生，以及面向 AI Agent 的标准 MCP JSON-RPC 接口。

An open-source bilingual maker project sharing platform built with Next.js 15, SQLite, Three.js, and MCP. Explore full project lifecycles from design to product, preview 3D STL models in-browser, inspect BOM & costs, fork from any stage, and read/write projects programmatically via `/mcp`.

- 线上站点 / Live Site: https://guild.vcorp.ai
- 创客项目总库 / Maker Projects Monorepo: https://github.com/wizd/creative-guild-projects
- 架构与数据契约 / Architecture Spec: [SPEC.md](SPEC.md)
- Agent MCP 接口文档 / MCP API Docs: [docs/MCP.md](docs/MCP.md)

## 核心特性 / Features

- **中英双语 / Bilingual (`/zh` & `/en`)**: 自动按浏览器语言跳转，支持手动切换与深色模式。
- **7 大创客分类 / 7 Maker Categories**: 3D 打印 (`3d-print`)、毛绒玩具 (`plush`)、立体纸模 (`papercraft`)、电子硬件 (`electronics`)、机械结构 (`mechanical`)、跨界组合 (`hybrid`)、在线服务 (`online-service`)。
- **四阶段全链路 + 任意阶段 Fork / 4-Phase Lifecycle & Stage Forking**: 复制选定阶段及之前的全部设计、文件与 BOM，轻松基于他人方案做二次开发。
- **在线 3D STL 预览 / Interactive 3D STL Preview**: 基于 Three.js 的实时旋转缩放与外形包络尺寸显示。
- **原生 MCP 接口 / Native MCP Endpoint (`POST /mcp`)**: 支持 `list_projects`、`get_project`、`create_project`、`fork_project`，可直接接入 Claude Code 等 AI Agent。

## 技术栈 / Tech Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · `better-sqlite3` · Zod · Three.js · PM2 · Docker

## 本地运行 / Local Development

需要 Node 22.18 或更高版本（Requires Node.js >= 22.18）。

```bash
npm ci
npm run db:import -- data/seed/projects.json
npm run dev          # http://localhost:3000
```

环境变量参考 `.env.example`（本地开发时可全部留空；生产环境写入 `/mcp` 必须配置 `GUILD_API_TOKEN`）。

## 部署 / Deployment

### Docker + Traefik (推荐 / Recommended)

先提交改动，再使用 `deploy/deploy.ps1`（传入目标 SSH 主机 `-Server user@your-host`）或在服务器运行 `deploy/remote.sh`：

```powershell
powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1 -Server user@your-host
```

脚本会打包当前 `HEAD`、构建容器镜像、备份 SQLite 数据库、替换容器并等待 `/healthz` 健康检查；新版本不健康时自动回滚至上一版。首次部署会在服务器 `~/apps/creative-guild/.env` 自动生成随机的 `GUILD_API_TOKEN`。

### 直接使用 PM2 运行 / Standalone PM2

```bash
npm ci && npm run build
npm run db:import -- data/seed/projects.json --if-empty
pm2 start ecosystem.config.cjs && pm2 save
```

## 日常管理与批量导入 / Operations & Batch Import

```bash
# 查看状态与项目列表
docker exec creative-guild pm2 ls
docker exec creative-guild node scripts/manage.ts list
docker exec creative-guild node scripts/manage.ts delete <slug>

# 事务性批量导入（格式见 data/seed/projects.json）
docker exec creative-guild node scripts/import.ts var/projects.json
```

整批导入在单个 SQLite 事务中执行：任意一条校验失败将整批回滚并指出错误字段；相同 `slug` 会更新原项目；Fork 项目需排在其原项目之后。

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
