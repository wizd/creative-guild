# `/mcp` 与动态内容 API 文档

主站点提供标准 MCP Streamable HTTP / JSON-RPC 2.0 端点以及配套的 REST 素材上传与动态查询接口。发布或上传的内容直接写入持久卷 `/app/data`，全站即时生效，无需重新构建或重启容器。

- **MCP 端点**：`POST https://guild.vcorp.ai/mcp`（`Content-Type: application/json`，请求体上限 **10 MB**）
- **大文件上传**：`POST https://guild.vcorp.ai/api/assets`（`multipart/form-data`，上限 **50 MB**）
- **动态列表 API**：`GET https://guild.vcorp.ai/api/projects`（`Cache-Control: no-store`）
- **动态详情 API**：`GET https://guild.vcorp.ai/api/projects/<slug>`（`Cache-Control: no-store`）
- **持久卷素材访问**：`GET https://guild.vcorp.ai/assets/<thumbs|models|files>/<filename>`（含 `ETag` 与 `Access-Control-Allow-Origin: *`）

---

## 凭据与权限模型

所有写操作与素材上传通过请求头鉴权：

```http
Authorization: Bearer <token>
```

| 角色 | 凭据来源 | 权限范围 |
|---|---|---|
| `anonymous` | 不带或无效凭据 | 仅公开只读（`list_projects`、`get_project`、`whoami`） |
| `publisher` | 管理员签发的个人凭据（`cg_live_<64位hex>`） | `whoami`、上传素材、发布/Fork 项目、**仅修改或删除自己名下的项目** |
| `admin` | 服务器 `.env` 的 `GUILD_API_TOKEN` 或管理员角色凭据 | 全部发布权限 + 管理任意项目 + 签发/列举/吊销凭据 |

> 数据库仅保存凭据 SHA-256 哈希与前 14 位前缀，绝不存储明文。签发后请妥善保管（如设置权限 `chmod 600`）。

---

## 两种 MCP 调用方式

1. **直接 JSON-RPC 2.0**：`method` 填写下方方法名。
2. **标准 MCP Streamable HTTP**：同一路径支持 `initialize`、`tools/list`、`tools/call`、`ping`（无状态 JSON 响应）。

### Claude Code 接入

```bash
claude mcp add --transport http creative-guild https://guild.vcorp.ai/mcp \
  --header "Authorization: Bearer $GUILD_TOKEN"
```

### Cursor / MCP JSON 配置

```json
{
  "mcpServers": {
    "creative-guild": {
      "url": "https://guild.vcorp.ai/mcp",
      "headers": {
        "Authorization": "Bearer cg_live_YOUR_TOKEN"
      }
    }
  }
}
```

### MCP SDK（Node.js）示例

```ts
const res = await fetch('https://guild.vcorp.ai/mcp', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${process.env.GUILD_TOKEN}`,
  },
  body: JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'whoami', arguments: {} },
  }),
});
```

---

## 方法清单（共 12 个）

| 方法 | 权限 | 说明 |
|---|---|---|
| `list_projects` | 公开 | 列出、筛选、搜索与排序项目（`newest` / `difficulty` / `cost`） |
| `get_project` | 公开 | 读取单个项目完整详情与衍生版本 |
| `whoami` | 公开 | 校验当前凭据，返回 `{ authenticated, role, author_name, credential_id, label, permissions }` |
| `create_project` | `publisher` / `admin` | 发布新项目（自动绑定 `credential_id` 与默认 `author_name`，支持 `license`） |
| `update_project` | `publisher` / `admin` | 按 `project`（id 或 slug）局部更新（校验归属或 admin） |
| `upsert_project` | `publisher` / `admin` | 按 `slug` 幂等创建或更新，重复同步不产生 `-2` 重复项（校验归属或 admin） |
| `delete_project` | `publisher` / `admin` | 按 `project`（id 或 slug）删除项目（校验归属或 admin） |
| `fork_project` | `publisher` / `admin` | 从指定阶段 Fork 为新项目 |
| `upload_asset` | `publisher` / `admin` | Base64 上传素材（解码后 ≤6 MB，写入持久卷返回 `/assets/...`） |
| `issue_credential` | 仅 `admin` | 签发新凭据，仅此次返回明文 `token` 与 `credential` 元信息 |
| `list_credentials` | 仅 `admin` | 列举已签发凭据前缀、作者、最后使用时间与吊销状态（绝不返回哈希或明文） |
| `revoke_credential` | 仅 `admin` | 按 `id` 或 `token_prefix` 吊销凭据 |

---

## 推荐创客发布闭环（curl 示例）

### 1. 自检凭据（`whoami`）

```bash
curl -s https://guild.vcorp.ai/mcp \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $GUILD_TOKEN" \
  -d '{"jsonrpc":"2.0","id":1,"method":"whoami","params":{}}'
```

### 2. 上传缩略图、3D 模型（STL / GLB / GLTF）或附件

- **小文件（≤6 MB）走 MCP `upload_asset`**：

```bash
B64=$(base64 -w0 cover.jpg)
curl -s https://guild.vcorp.ai/mcp \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $GUILD_TOKEN" \
  -d "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"upload_asset\",\"params\":{\"kind\":\"thumb\",\"filename\":\"cover.jpg\",\"content_base64\":\"$B64\"}}"
```

- **大文件（最大 50 MB）走 `POST /api/assets`（multipart/form-data）**：

```bash
curl -s https://guild.vcorp.ai/api/assets \
  -H "Authorization: Bearer $GUILD_TOKEN" \
  -F kind=model \
  -F file=@enclosure.glb
```

两者均返回：

```json
{
  "url": "/assets/models/<sha256前12位>-enclosure.glb",
  "filename": "<sha256前12位>-enclosure.glb",
  "size_bytes": 123456,
  "sha256": "...",
  "mime": "model/gltf-binary"
}
```

允许的扩展名（均校验文件魔数）：
- `kind=thumb`: `jpg`, `jpeg`, `png`, `webp`
- `kind=model`: `stl`, `glb`, `gltf`, `3mf`, `step`
- `kind=file`: 以上全部 + `pdf`, `zip`, `dxf`, `csv`, `md`

### 3. 幂等发布或更新项目（`upsert_project`）

```bash
curl -s https://guild.vcorp.ai/mcp \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $GUILD_TOKEN" \
  -d '{
  "jsonrpc": "2.0",
  "id": 3,
  "method": "upsert_project",
  "params": {
    "slug": "desk-cable-clip",
    "title_zh": "桌面理线夹",
    "title_en": "Desk Cable Clip",
    "description_zh": "5mm 夹口 3D 打印桌面理线夹。",
    "description_en": "3D-printed 5mm desk cable clip.",
    "category": "3d-print",
    "difficulty": 1,
    "license": "MIT",
    "thumbnail": "/assets/thumbs/<hash>-cover.jpg",
    "bom": [{"name_zh": "PLA 耗材", "name_en": "PLA filament", "qty": 0.01, "unit": "kg", "unit_price": 70}],
    "phases": [{
      "key": "design",
      "status": "done",
      "summary_zh": "夹口 5 mm。",
      "summary_en": "5 mm opening.",
      "model_url": "/assets/models/<hash>-enclosure.glb",
      "files": [{"name": "enclosure.glb", "url": "/assets/models/<hash>-enclosure.glb"}],
      "assembly": [{"title_zh": "贴胶", "title_en": "Add tape", "body_zh": "底部贴双面胶。", "body_en": "Attach double-sided tape."}]
    }]
  }
}'
```

返回 `{ project, created }`；重复用同一个 `slug` 调用会原地更新而非生成 `-2`。

---

## 动态 REST 查询 API

- `GET /api/projects?category=electronics&q=esp32&sort=cost&limit=24&offset=0`
  - 返回 `{ projects, total, counts, limit, offset }`，响应头 `Cache-Control: no-store`。
  - `sort` 可选：`newest`（默认）、`difficulty`、`cost`。
- `GET /api/projects/<slug>`
  - 返回 `{ project, forks }`，响应头 `Cache-Control: no-store`。

---

## JSON-RPC 错误码

| code | 含义 | HTTP |
|---|---|---|
| `-32700` | 不是合法 JSON | 400 |
| `-32600` | 请求格式错误，或批量超过 20 条 | 200 |
| `-32600` | 请求体超过 10 MB | 413 |
| `-32601` | 方法不存在 | 200 |
| `-32602` | 参数校验失败（`error.data` 含字段错误明细） | 200 |
| `-32603` | 服务器内部错误 | 200 |
| `-32001` | 缺少或无效的 Bearer 凭据 | 200 |
| `-32003` | 已认证但无权操作（非项目归属者或非管理员） | 200 |
| `-32004` | 项目或凭据不存在 | 200 |
| `-32013` | `upload_asset` 解码体积超过 6 MB（请改用 `POST /api/assets`） | 200 |
