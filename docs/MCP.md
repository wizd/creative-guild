# `/mcp` 与动态内容 API 文档

主站点提供标准 MCP Streamable HTTP / JSON-RPC 2.0 端点以及配套的 REST 素材上传与动态查询接口。发布或上传的内容直接写入持久卷 `/app/data`，全站即时生效，无需重新构建或重启容器。

- **MCP 端点**：`POST https://guild.vcorp.ai/mcp`（`Content-Type: application/json`，请求体上限 **10 MB**）
- **大文件上传**：`POST https://guild.vcorp.ai/api/assets`（`multipart/form-data`，普通上限 **50 MB**，`kind=image` 上限 **15 MB**）
- **动态列表 API**：`GET https://guild.vcorp.ai/api/projects`（`Cache-Control: no-store`，含 `has_lceda_pcb` / `has_assembly_gallery` / `has_scene_previews` 摘要标记与特性筛选）
- **动态详情 API**：`GET https://guild.vcorp.ai/api/projects/<slug>`（`Cache-Control: no-store`，返回完整 `engineering_spec` 与增强 `bom`）
- **持久卷素材访问**：`GET https://guild.vcorp.ai/assets/<thumbs|models|files|images>/<filename>`（含 `ETag` 与 `Access-Control-Allow-Origin: *`）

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

---

## 方法清单（共 12 个）

| 方法 | 权限 | 说明 |
|---|---|---|
| `list_projects` | 公开 | 列出、筛选、搜索与排序项目（支持 `category`、`feature`、`query`、`sort`：`newest`/`difficulty`/`cost`），返回含 `has_lceda_pcb`/`has_assembly_gallery`/`has_scene_previews` 的轻量摘要 |
| `get_project` | 公开 | 读取单个项目完整详情（含 `engineering_spec`、增强 `bom` 与衍生版本） |
| `whoami` | 公开 | 校验当前凭据，返回 `{ authenticated, role, author_name, credential_id, label, permissions }` |
| `create_project` | `publisher` / `admin` | 发布新项目（支持 `engineering_spec`、增强 `bom`、`license`、`author_name`） |
| `update_project` | `publisher` / `admin` | 按 `project`（id 或 slug）局部更新（支持仅更新 `engineering_spec` / `bom` 而不覆盖已有 `thumbnail`/`phases`） |
| `upsert_project` | `publisher` / `admin` | 按 `slug` 幂等创建或更新；若未传 `engineering_spec` 则无损保留已有值 |
| `delete_project` | `publisher` / `admin` | 按 `project`（id 或 slug）删除项目（校验归属或 admin） |
| `fork_project` | `publisher` / `admin` | 从指定阶段 Fork 为新项目 |
| `upload_asset` | `publisher` / `admin` | Base64 上传素材（`kind=thumb|model|file|image`，解码后 ≤6 MB，写入持久卷返回 `/assets/...`） |
| `issue_credential` | 仅 `admin` | 签发新凭据，仅此次返回明文 `token` 与 `credential` 元信息 |
| `list_credentials` | 仅 `admin` | 列举已签发凭据前缀、作者、最后使用时间与吊销状态（绝不返回哈希或明文） |
| `revoke_credential` | 仅 `admin` | 按 `id` 或 `token_prefix` 吊销凭据 |

---

## 素材上传规范（含 `kind: "image"`）

- **小文件（≤6 MB）走 MCP `upload_asset`**；
- **大文件走 `POST /api/assets`（`multipart/form-data`）**：
  - `kind=thumb`：缩略图（`jpg`, `jpeg`, `png`, `webp`，最大 50 MB）→ `/assets/thumbs/<hash>-<name>`
  - `kind=image`：高清工程图（PCB 实图、分步装配图、场景预览图；`webp`, `png`, `jpg`, `jpeg`, `svg`，**单文件上限 15 MB**）→ `/assets/images/<hash>-<name>`
  - `kind=model`：3D 模型（`stl`, `glb`, `gltf`, `3mf`, `step`，最大 50 MB）→ `/assets/models/<hash>-<name>`
  - `kind=file`：生产包与交付文件（以上全部 + `pdf`, `zip`, `dxf`, `csv`, `md`，最大 50 MB）→ `/assets/files/<hash>-<name>`

所有上传均执行扩展名白名单 + 文件魔数校验 + 路径穿越防护；`svg` 额外拦截 `<script>` / `on*=` / `javascript:` / `<foreignObject>`，响应头附加 `Content-Security-Policy: sandbox` 与 `X-Content-Type-Options: nosniff`。

```bash
# 上传高清 PCB 实图或场景预览图（kind=image，上限 15 MB）
curl -s https://guild.vcorp.ai/api/assets \
  -H "Authorization: Bearer $GUILD_TOKEN" \
  -F kind=image \
  -F file=@PCB1_top.webp
```

---

## `engineering_spec` 工程技术手册契约（Schema v3）

项目详情页按 `engineering_spec` 实际存在的子字段按需渲染「执行力小达人工程工作台」；旧项目该字段为 `null`，按需隐藏且零占位。

```json
{
  "scene_previews": [
    {
      "url": "/assets/images/<hash>-scene-desk.webp",
      "title_zh": "书桌实景预览",
      "title_en": "Desktop Scene Preview",
      "caption_zh": "Cycles 写实灯光下的日常使用视角。",
      "caption_en": "Photorealistic Cycles render in desktop lighting.",
      "resolution": "2400×1350"
    }
  ],
  "pcb": {
    "eda_tool": "EasyEDA Pro",
    "lceda_url": "https://pro.lceda.cn/editor#id=...",
    "fab_ready": true,
    "revision": "Rev D",
    "board_size_mm": "96 × 64 mm",
    "layers": 4,
    "thickness_mm": "1.6 mm",
    "copper_oz": "1 oz",
    "surface_finish": "ENIG",
    "erc_errors": 0,
    "drc_errors": 0,
    "summary_zh": "四层紧凑主板，已通过 ERC/DRC 核查。",
    "summary_en": "Compact 4-layer mainboard passing ERC/DRC.",
    "metrics": [
      {
        "label_zh": "RGB 最长单网",
        "label_en": "Max RGB trace",
        "value": "41.775 mm",
        "target": "≤ 38 mm",
        "status": "warn"
      }
    ],
    "images": [
      {
        "url": "/assets/images/<hash>-pcb-top.jpg",
        "side": "top",
        "title_zh": "主板正面",
        "title_en": "Mainboard Top",
        "caption_zh": "四层紧凑布局正面实图",
        "caption_en": "4-layer top artwork"
      }
    ],
    "fab_files": [
      { "name": "Gerber_RevD.zip", "url": "/assets/files/<hash>-Gerber_RevD.zip", "kind": "gerber" },
      { "name": "BOM_RevD.csv", "url": "/assets/files/<hash>-BOM_RevD.csv", "kind": "bom" },
      { "name": "CPL_RevD.csv", "url": "/assets/files/<hash>-CPL_RevD.csv", "kind": "cpl" }
    ]
  },
  "assembly_gallery": [
    {
      "step": 0,
      "url": "/assets/images/<hash>-exploded.webp",
      "title_zh": "总装爆炸图",
      "title_en": "Exploded Assembly View",
      "caption_zh": "全机结构件与三板关系总览",
      "caption_en": "Full structural & PCB exploded view",
      "resolution": "3200×1800"
    },
    {
      "step": 1,
      "url": "/assets/images/<hash>-step01.webp",
      "title_zh": "热熔嵌件与前壳预装",
      "title_en": "Heat-set Inserts & Front Shell",
      "resolution": "3200×1800"
    }
  ],
  "wiring_routes": [
    {
      "group": "J1-LCD",
      "from": "PCB1 J1",
      "to": "7\" LCD FPC",
      "length_mm": 63.216,
      "connector": "FPC-40P 0.5mm",
      "note_zh": "路径净长，裁线余量另计",
      "note_en": "Centerline path length; add termination slack"
    }
  ],
  "pin_check": [
    {
      "group": "J1-LCD",
      "endpoint": "J1",
      "pin": "1",
      "signal": "VDD_3V3",
      "note_zh": "3.3V 主供电",
      "note_en": "3.3V logic rail"
    }
  ],
  "qc_gates": [
    {
      "gate": "H0",
      "title_zh": "投板签核",
      "title_en": "Fab Sign-off",
      "criteria_zh": "ERC/DRC 为 0 且关闭全部投板决策",
      "criteria_en": "0 ERC/DRC and all pre-fab decisions closed",
      "status": "design_verified"
    }
  ]
}
```

### 增强 BOM 工程字段（均可选，向后兼容）

每条 `bom` 记录除原有 `name_zh`、`name_en`、`qty`、`unit`、`unit_price`、`url` 外，支持：
- `designator`：位号（如 `U1` 或 `C1,C2,C3`）
- `footprint`：封装（如 `QFN-48` / `0603`）
- `smt_lib`：嘉立创贴片库分类（如 `基础库` / `扩展库`）
- `side`：安装面（如 `Top` / `Bottom`）
- `lcsc`：立创商城料号（如 `C25804`，前端提供不折行一键复制按钮）
- `lcsc_url`：立创商城直达采购链接

---

## 动态 REST 查询 API

- `GET /api/projects?category=hybrid&feature=lceda_pcb&q=esp32&sort=cost&limit=24&offset=0`
  - 返回 `{ projects, total, counts, featureCounts, limit, offset }`，响应头 `Cache-Control: no-store`。
  - 合法 `category` 白名单（共 6 大品类）：`3d-print`、`plush`、`electronics`、`mechanical`、`hybrid`、`online-service`；传入非白名单分类时 REST 返回 HTTP `400`，MCP 返回 `-32602` 校验错误。
  - 每条 `project` 包含轻量工程摘要标记：`has_lceda_pcb`、`has_assembly_gallery`、`has_scene_previews`（不含大体积 `engineering_spec` 明细）。
  - `feature` 可选：`lceda_pcb`、`assembly_gallery`、`scene_previews`（亦兼容 `has_lceda_pcb=1` 等布尔参数）。
  - `sort` 可选：`newest`（默认）、`difficulty`、`cost`。
- `GET /api/projects/<slug>`
  - 返回 `{ project, forks }`（含完整 `engineering_spec` 与增强 `bom`），响应头 `Cache-Control: no-store`。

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
