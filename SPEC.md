# 创客公会 Creative Guild 规格

线上地址：https://guild.vcorp.ai 。本文只记录当前状态，改动代码时同步覆盖。

## 范围

双语创客项目分享站：浏览、搜索、查看制作阶段与物料、预览 STL、从任意阶段 Fork，并通过 `/mcp` 供 Agent 读写。
没有账号系统，因此也没有网页端的编辑与删除；管理走命令行。

## 技术栈

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · better-sqlite3 · zod · three.js。Node ≥ 22.18（脚本直接运行 `.ts`）。

## 目录

| 路径 | 内容 |
|---|---|
| `src/lib/schema.ts`、`taxonomy.ts` | 全部输入校验与枚举，是数据契约的唯一来源 |
| `src/lib/db.ts`、`projects.ts` | 连接、迁移（`user_version`）、查询、创建、Fork、导入 |
| `src/lib/mcp.ts` + `src/app/mcp/route.ts` | JSON-RPC 协议层 + HTTP 层 |
| `src/lib/i18n.ts` | 中英文案、金额与日期格式 |
| `src/app/[lang]/` | 页面：首页、`projects/[slug]`、`projects/[slug]/fork`、`agents` |
| `scripts/` | `import.ts` 批量导入，`manage.ts` 列表 / 删除 / 备份 |
| `data/seed/projects.json` | 8 个示例项目，也是导入格式的样例 |
| `tools/` | 重新生成示例 STL 与缩略图（只在开发机用） |
| `deploy/` | `deploy.ps1`（本机）→ `remote.sh`（服务器）→ `compose.yml` |

## 数据模型

表 `projects`：`id, slug, title_zh, title_en, description_zh, description_en, category, phases(JSON), bom(JSON), cost_estimate, difficulty, github_url, thumbnail, created_at, forked_from, forked_phase`。

- 比需求多一列 `forked_phase`：只有 `forked_from` 无法记录是从哪个阶段 Fork 的。
- `category`：`3d-print | plush | papercraft | electronics | mechanical | hybrid | online-service`
- `phases`：固定四项，顺序为 `design → prototype → manufacturing → product`。每项含 `key, status(done|in_progress|planned), summary_zh/en, model_url?, files[], assembly[]`。组装指南就是各阶段的 `assembly`。
- `bom[]`：`name_zh/en, qty, unit, unit_price, url?`
- 金额单位一律是人民币。`cost_estimate` 不填时取物料合计。
- 双语字段至少填一种，缺的那种自动用另一种补上。
- 链接只接受 `https://`；资源也可以是站内路径，如 `/models/a.stl`。

## Fork 规则

复制选定阶段及之前的全部内容和物料清单，之后的阶段清空为 `planned`。GitHub 链接不继承。删除原项目后，衍生版本保留，`forked_from` 置空。

## 路由

| 路由 | 说明 |
|---|---|
| `/` | 按 `lang` cookie，其次 `Accept-Language`，跳到 `/zh` 或 `/en` |
| `/{lang}?q=&category=&page=` | 每页 24 个，最新在前 |
| `/{lang}/projects/{slug}` | 详情 |
| `/{lang}/projects/{slug}/fork?phase=` | Fork 表单（server action） |
| `/{lang}/agents` | 接口说明页，参数结构由 zod 实时生成 |
| `POST /mcp` | 见 `docs/MCP.md` |
| `GET /healthz` | `{ ok, projects }` |

## 安全

- `/mcp` 写方法需要 `GUILD_API_TOKEN`。生产环境没配令牌时拒绝写入。
- 网页 Fork 匿名开放：每个 IP 每小时 10 次，全站每小时 100 次。计数在内存里，重启清零。
- 请求体上限 512 KB，批量请求上限 20 条。
- CSP 禁止外部脚本与内嵌框架；用户内容全部按文本渲染，外链带 `nofollow ugc noopener`。

## 部署

服务器 192.168.7.32 由 Coolify 管理，80/443 归 Traefik，宿主没有 Node。
所以应用跑在独立容器 `creative-guild` 里，容器内由 `pm2-runtime` 守护，经 `coolify` 网络上的标签接入 Traefik。
数据在 `~/apps/creative-guild/var/guild.db`，容器重建不受影响。

只能单进程运行：限流计数在内存里，SQLite 也只有一个写者。

## 验证

| 命令 | 覆盖 |
|---|---|
| `npm run typecheck` | 类型 |
| `npm test` | 校验、搜索、分页、Fork、导入回滚、限流、JSON-RPC 协议与鉴权 |
| `npm run test:e2e` | 真实浏览器：语言、筛选、STL 旋转、深色主题、404、手机宽度、Fork、XSS |
