# 创客公会 Creative Guild

创客项目分享站：看一件作品从设计、原型、制造到成品的全过程，再从任意阶段 Fork 出自己的版本。

- 线上：https://guild.vcorp.ai
- 架构与数据契约：[SPEC.md](SPEC.md)
- Agent 接口：[docs/MCP.md](docs/MCP.md)

## 本地运行

需要 Node 22.18 或更高。

```bash
npm ci
npm run db:import -- data/seed/projects.json
npm run dev          # http://localhost:3000
```

配置项见 `.env.example`，开发时可以全部不设。

## 部署到 192.168.7.32

先提交改动，再在 Windows PowerShell 里运行：

```powershell
powershell -ExecutionPolicy Bypass -File deploy\deploy.ps1
```

脚本把当前 HEAD 打包传到服务器，构建镜像、备份数据库、替换容器，并等待健康检查。新版本不健康时会自动换回上一版。
首次部署会在服务器生成 `~/apps/creative-guild/.env`，里面是 `/mcp` 的写入令牌。

在一台直接装了 Node 的机器上，也可以不用容器：

```bash
npm ci && npm run build
npm run db:import -- data/seed/projects.json --if-empty
pm2 start ecosystem.config.cjs && pm2 save
```

## 日常管理

在服务器上执行：

```bash
docker exec creative-guild pm2 ls
docker logs --tail 100 creative-guild
docker exec creative-guild node scripts/manage.ts list
docker exec creative-guild node scripts/manage.ts delete <slug>
grep GUILD_API_TOKEN ~/apps/creative-guild/.env
```

## 批量导入项目

1. 按 `data/seed/projects.json` 的格式写一个 JSON 数组。每项必须有 `slug`、`category` 和至少一种语言的标题。
2. 缩略图放 `public/thumbs/`，STL 放 `public/models/`，用 `/thumbs/x.jpg` 这样的路径引用；也可以直接填 https 链接。`public/` 里的文件要重新部署才会生效。
3. 导入：

```bash
scp projects.json wizard@192.168.7.32:apps/creative-guild/var/
ssh wizard@192.168.7.32 docker exec creative-guild node scripts/import.ts var/projects.json
```

整批在一个事务里：有一条不合格就一条都不写入，并指出是哪一条的哪个字段。相同 `slug` 会更新原项目。Fork 要排在它的原项目后面。

## 测试

```bash
npm run typecheck && npm test
```

浏览器测试需要一个刚导入示例数据、带 `GUILD_API_TOKEN=e2e-token` 启动的站点，用法见 `tests/e2e.mjs` 开头。
