# 叁思Ai 接口地图（Game UI Forge）

快照时间：2026-12-06（模型、参数和价格以实时接口为准）。原始 Skill 位于只读附件目录，因此项目副本保存在本文档。

## Base URL 与密钥

- 平台：`https://sss.token6688.com`
- 插件不直接持有平台密钥；本地代理路径为 `http://localhost:8084/sansi/*`，由 `server/cors-proxy.js` 转发并注入密钥。
- Key 位置：`server/.env` 的 `API_KEY`；`server/.gitignore` 已排除 `.env`。
- 鉴权：平台直连时使用 `Authorization: Bearer <API_KEY>`。

## 启动时核对的实时接口

1. `GET /v1/skills`：平台路由表。
2. `GET /v1/skills/guide`，请求头 `Accept-Language: zh-CN`：调用指南。
3. `GET /v1/skills/models?type=image`、`GET /v1/skills/models?type=chat`：模型目录与能力。
4. `GET /v1/skills/models/{model}`：单模型参数；合法枚举取 `params[].options[].value`，默认值看 `is_default`。
5. `GET /v1/skills/pricing`：一次取全部模型跨渠道价格。
6. `GET /v1/skills/balance`：付费前余额。

## 本项目使用的模型

| 用途 | 模型 ID | 能力/参数要点 |
|---|---|---|
| 视觉拆分 | `gemini-4-hydrogen` | `text,vision,video`；通过 Chat Completions 发送图片 |
| BANANA 默认生图 | `gemini-nano-banana-2.1-image` | 1–14 张参考图；`aspect_ratio`；`size=1K/2K/4K`；文生图/编辑/多参考 |
| 即梦生图 | `doubao-seedream-5-5` | 固定 2K；比例参数名是 `size`；`output_format=png/jpeg`；额外支持 `mode=layer-decompose`（图层拆分） |
| 即梦生图 | `doubao-seedream-5-0-pro` | 最多 10 张参考图；比例参数名是 `size`；`resolution=1k/2k` |
| GPT 生图 | `gpt-image-2` | 参考图；`aspect_ratio`；`resolution=1K/2K/4K`；`output_format=png/jpeg` |

## 透明图相关（2026-12-06 核对）

- 生图参数里**没有**通用的 `background=transparent` 或 `transparent=true` 开关；BANANA、GPT Image、即梦 5.0 都没有。
- 唯一"直出透明"能力是 `doubao-seedream-5-5` 的 `mode=layer-decompose`：输入 1 张图，输出补全后的底图 + 多个透明图层（PNG）。它是"拆层"操作，不是给普通生图加透明底。
- 因此当前流程继续使用绿底/洋红底双背景差分抠图；即梦 5.5 已作为可选生图模型（固定 2K、强制 PNG）。
- 若后续要接图层拆分：请求参数为 `model=doubao-seedream-5-5`、`mode=layer-decompose`、`images=[单张公网URL]`，prompt 可选；返回多张图层，与现有单图图集结构不同，需要单独适配。

这些模型共有 `mode=text-to-image/image-edit/multi-reference`、`images` 和 `count`。同步 Images 入口用 `n:1`，由网关映射数量参数。即梦 5.5 只允许 `resolution=2k`，且默认输出 JPEG，因此代码里强制 `output_format=png`，避免二次压缩污染抠图边缘。

目录中还确认存在 `gemini-3.1-flash-image`、`gemini-3.1-flash-lite-image`、`gemini-3-pro-image`、`doubao-seedream-4-5`、`doubao-seedream-5-0`、`gpt-image-1.5-all` 等；完整清单不要写死，应查询目录。

## 价格优先规则

- 对话：`POST /v1/chat/completions`，请求体顶层加 `"strategy":"cost_first"`。
- 生图：`POST /v1/images/generations`，请求头加 `X-Schedule-Strategy: cost_first`。
- 不钉死渠道号，以便最低渠道故障时仍能切换；实际价格和渠道以响应、账单为准。
- 注意：`cost_first` 只会在**所选模型**内挑最便宜渠道，不会跨模型替换。选即梦 5.5（¥0.1803984/张）不会自动降级到 BANANA（¥0.086591232/张）。
- 本次最低活跃渠道快照（仅用于核对，不参与路由）：

| 模型 | 最低渠道参考价 |
|---|---:|
| `gemini-nano-banana-2.1-image` | ¥0.086591232 / 张 |
| `gemini-3.1-flash-image` | ¥0.07215936 / 张 |
| `doubao-seedream-5-0-pro` | ¥0.10823904 / 张 |
| `doubao-seedream-5-5` | ¥0.1803984 / 张 |
| `gpt-image-2` | ¥0.0253192762368 / 张 |
| `gemini-4-hydrogen` | 输入 ¥1.456182 / M tokens；输出 ¥7.28091 / M tokens |

## 对话（一次性 JSON）

```http
POST /sansi/v1/chat/completions
Content-Type: application/json

{
  "model": "gemini-4-hydrogen",
  "strategy": "cost_first",
  "messages": [{
    "role": "user",
    "content": [
      {"type": "text", "text": "分析图片并只返回 JSON"},
      {"type": "image_url", "image_url": {"url": "data:image/png;base64,..."}}
    ]
  }]
}
```

不传 `stream` 即为非流式。正文取 `choices[0].message.content`；即使 HTTP 200 也检查 `error`。

## 参考图上传

```http
POST /sansi/v1/files
Content-Type: multipart/form-data

file=<PNG 文件>
```

返回 `url` 后才放入生图请求的 `images`。参考图必须是公网可直接下载的 HTTPS URL；不要直接把本地路径或 base64 当作 `images` URL。

## 同步生图

```http
POST /sansi/v1/images/generations
Content-Type: application/json
X-Schedule-Strategy: cost_first

{
  "model": "gemini-nano-banana-2.1-image",
  "prompt": "Redraw the referenced button on a solid #00FF00 background",
  "n": 1,
  "mode": "image-edit",
  "images": ["https://..."],
  "aspect_ratio": "4:3",
  "size": "1K"
}
```

同步调用通常阻塞 40–50 秒，本地代理超时为 5 分钟。结果取 `data[0].original_url || data[0].url || data[0].b64_json`，并打印 `usage.cost_rmb` / `usage.balance_rmb`。插件通过 `/guf/fetch-image?url=...` 取回 CDN 图片，避免 Figma 域名/CORS 限制。

并发：`/v1/skills/guide` 与路由表只说明 429 需退避重试，未公布具体并发上限。插件按 5 路并发 patch 生图（同一 patch 内绿底→洋红底串行），429 按 `Retry-After` 或 1.5s/3s/6s 指数退避，最多 3 次。

若未来改为真异步：`POST /api/v1/model-runtime/invoke`（`model_id/modality/operation/params`），轮询 `GET /v1/tasks/{task_id}` 到 `is_final=true`，结果取 `output_url`；失败不得重复提交造成重复扣费。

## 计费注意

- 内联 base64 素材可能另收传输费；先 `/v1/files` 上传再传 URL 可避开该费用。
- 参数枚举必须传真实 `value`，否则可能静默使用默认值且照常计费。
- 收到 HTTP 200 仍要检查响应体 `error`。
- 价格目录至少缓存 5 分钟，不为每次请求重复拉取。
