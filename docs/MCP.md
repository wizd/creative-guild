# `/mcp` 接口

`POST https://guild.vcorp.ai/mcp`，`Content-Type: application/json`，协议是 JSON-RPC 2.0。

| 方法 | 作用 | 需要令牌 |
|---|---|---|
| `list_projects` | 列出、筛选、搜索项目 | 否 |
| `get_project` | 读取一个项目的全部内容 | 否 |
| `create_project` | 发布新项目 | 是 |
| `fork_project` | 从某个阶段 Fork | 是 |

令牌放在请求头 `Authorization: Bearer <令牌>`，值在服务器的 `~/apps/creative-guild/.env`。

## 两种调用方式

**直接调用**：`method` 就写上表的方法名。

**作为 MCP 服务器**：同一地址实现了 `initialize`、`tools/list`、`tools/call` 和 `ping`（Streamable HTTP，无状态，只返回 JSON，不提供 SSE）。以 Claude Code 为例：

```bash
claude mcp add --transport http creative-guild https://guild.vcorp.ai/mcp \
  --header "Authorization: Bearer $GUILD_API_TOKEN"
```

只读使用时去掉 `--header`。

## list_projects

| 参数 | 类型 | 说明 |
|---|---|---|
| `category` | 字符串 | `3d-print` `plush` `papercraft` `electronics` `mechanical` `hybrid` `online-service` |
| `query` | 字符串 | 在中英文标题和描述里查找 |
| `limit` | 1–100 | 默认 24 |
| `offset` | ≥ 0 | 默认 0 |

```bash
curl -s https://guild.vcorp.ai/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"list_projects","params":{"category":"electronics","limit":5}}'
```

返回 `{ projects, total, limit, offset }`。列表里的项目是摘要：`phases` 只有 `key` 和 `status`，物料只给数量 `bom_items`。

## get_project

`project`：项目的 `id` 或 `slug`。返回 `{ project, forks }`。

```json
{"jsonrpc":"2.0","id":2,"method":"get_project","params":{"project":"round-bear-plush"}}
```

## create_project

必填：`category`，以及 `title_zh` 和 `title_en` 中的至少一个。

| 参数 | 默认 | 说明 |
|---|---|---|
| `slug` | 由 `title_en` 生成 | 被占用时自动加 `-2`、`-3` |
| `description_zh` `description_en` | 空 | 最多 5000 字 |
| `phases` | 四个空阶段 | 只需给有内容的阶段 |
| `bom` | `[]` | 单价单位是人民币 |
| `cost_estimate` | 物料合计 | 人民币 |
| `difficulty` | 3 | 1–5 |
| `github_url` | 无 | 以 `https://github.com/` 开头 |
| `thumbnail` | 无 | https 链接或站内路径 |

```bash
curl -s https://guild.vcorp.ai/mcp \
  -H 'Content-Type: application/json' -H "Authorization: Bearer $GUILD_API_TOKEN" \
  -d '{
  "jsonrpc": "2.0", "id": 3, "method": "create_project",
  "params": {
    "title_zh": "桌面理线夹", "title_en": "Desk cable clip",
    "category": "3d-print", "difficulty": 1,
    "bom": [{"name_zh": "PLA 耗材", "name_en": "PLA filament", "qty": 0.01, "unit": "kg", "unit_price": 70}],
    "phases": [{
      "key": "design", "status": "done", "summary_zh": "夹口 5 mm。", "summary_en": "5 mm opening.",
      "model_url": "https://example.com/clip.stl",
      "files": [{"name": "clip.stl", "url": "https://example.com/clip.stl"}],
      "assembly": [{"title_zh": "贴胶", "title_en": "Add tape", "body_zh": "底部贴双面胶。", "body_en": "Put double-sided tape on the base."}]
    }]
  }
}'
```

返回 `{ project }`，其中 `project.url` 是页面地址。外站 STL 要允许跨域（CORS）才能在网页里预览。

## fork_project

| 参数 | 说明 |
|---|---|
| `project` | 原项目的 `id` 或 `slug` |
| `phase` | `design` `prototype` `manufacturing` `product`。这一阶段及之前的内容会复制，之后留空 |
| `title_zh` `title_en` `description_zh` `description_en` `github_url` | 可选，覆盖原项目的值 |

```json
{"jsonrpc":"2.0","id":4,"method":"fork_project","params":{"project":"low-poly-paper-lamp","phase":"prototype","title_zh":"月球纸灯"}}
```

返回 `{ project }`，其中 `forked_from` 是原项目 `id`，`forked_phase` 是起点阶段。

## 错误

| code | 含义 | HTTP |
|---|---|---|
| -32700 | 不是合法 JSON | 400 |
| -32600 | 不是合法的 JSON-RPC 请求，或批量超过 20 条 | 200 |
| -32600 | 请求体超过 512 KB | 413 |
| -32601 | 没有这个方法 | 200 |
| -32602 | 参数不合格，`error.data` 列出每个字段的问题 | 200 |
| -32603 | 服务器内部错误 | 200 |
| -32001 | 缺少令牌或令牌不对 | 200 |
| -32004 | 没有这个项目 | 200 |

未知参数会被拒绝，不会被忽略。支持批量请求；没有 `id` 的通知返回 HTTP 202，且不会执行任何操作。
通过 `tools/call` 调用时，业务错误放在结果里（`isError: true`），内容相同。
