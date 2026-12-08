# Game UI Forge

Figma 插件 + 本地桥：从「交互图 + 风格参考图」生成游戏 UI 概念图，再拆成可编辑的 Figma 图层。

仓库：<https://github.com/52158278/GUITOOL>

## 当前状态

- 第 1～5 步已多次完整跑通：交互图导出、AI 概念图、视觉拆分、部件图集、绿/洋红双背景抠图、背景补全、像素级还原。
- 第 5 步新增独立「UI 还原·可编辑」Frame：读取交互图原生层级，按名称 + 几何位置匹配部件，生成 AutoLayout、单状态组件和实例。
- 复合部件拆分：2 层（底框共享组件 + 覆盖层）与 3 层（底框 + 人物 + 墨框）均已接入；新增「分层部件内缩（%）」修正发光框偏大一圈。
- 双色重抠尺寸归一：两版前景差 >5% 时按包围盒缩放对齐洋红版再差分，失败保留旧覆盖层。
- 新增独立「增量状态」模式：任意 Frame 当基线，用 `@toggle/@radio/@tabs/@check/@btn` 标记控件，生成选中/未选中状态图并回填到 1 个自动居中的结果 Frame。
- 增量模式新增可选「AI 识别建议」：大模型看图 + 方向提示 + 图层清单，自动分组并填好控件类型、状态和中文补充说明（选了风格参考图会一并对齐），核对后再生成；回填用实时坐标定位并支持同款格子多位置复用。
- 新增多项目管理：`/guf/projects` 接口 + 顶部项目条（切换/新建/改名/关闭/续做），任务按项目独立存放。
- 默认叁思Ai，生图和对话均走 `cost_first`；生图模型与抠图模型可分开设置，抠图默认 NB 2.1。

## 架构

```text
Figma 插件 (plugin/ui.html + plugin/code.js)
        │  任务保存 / 日志 / 生图 / 对话
        ▼
本地 CORS 代理  http://127.0.0.1:8084   (server/cors-proxy.js)
        │                         │
        │ /sansi/*                │ 其余请求
        ▼                         ▼
叁思Ai API                 本地 gemini-web2api-go  http://127.0.0.1:8083
```

- 密钥只放在 `server/.env`，由代理注入，插件和日志里没有密钥。
- 任务保存在 `server/data/guf-task.json`；插件日志同时写到 `server/data/guf.log`。

## 快速开始（Windows）

1. **启动桥接**：双击根目录 `start-guf.bat`。
   - 首次运行会自动下载便携 Node 到 `runtime/`（约 30 MB，无需管理员权限）。
   - 如果没有 `server/.env`，会复制 `.env.example` 并用记事本打开；把叁思Ai 的 `API_KEY` 填进去，保存并关闭记事本。
   - 启动后会自动打开 `http://localhost:8083/admin`；插件里填的代理地址是 `http://localhost:8084`。
2. **导入插件**：Figma 桌面版 → 菜单 `Plugins` → `Development` → `Import plugin from manifest...` → 选择 `plugin/manifest.json`。
3. **运行插件**：`Plugins` → `Development` → `Game UI Forge`。
4. 在插件设置里确认：
   - 代理：`http://localhost:8084`
   - 生图模型、对话模型、抠图模型按需选择
   - 精修去底（双背景差分）保持开启

## 换电脑 / 便携使用

把整个 `game-ui-forge` 文件夹复制到新电脑，然后：

1. 双击 `start-guf.bat`，按提示填 `server/.env` 的 API Key。
2. 在 Figma 里重新导入一次 `plugin/manifest.json`（开发插件不能跨电脑自动同步）。
3. 插件设置里仍填 `http://localhost:8084`。

不需要安装 Node，也不需要管理员权限；只需要 Windows、Figma 桌面版和联网。

## 使用流程

1. **交互图**：在 Figma 选中交互图 Frame，导出原生结构和预览；可导入最多 6 张风格参考图，支持拖拽排序。
2. **AI 概念图**：生成 UI 概念图；可选「使用选中的已有概念图」。
3. **识别分层**：AI 分析部件并生成透明部件；可运行「结构审计」识别复合部件（底框 + 覆盖层），逐项采用。
4. **背景补全**：绿/洋红双背景抠图 + 清理框体；洞会被 AI 补成场景背景，而不是格子。
5. **导入画布**：
   - 「像素级还原」：保留原图的像素级 Frame。
   - 「可编辑还原」：独立 Frame，读取原生层级、AutoLayout、组件和实例。
   - 复合部件会生成「底框共享组件实例 + 覆盖层」的父子结构；覆盖层可单独隐藏。
   - 拆分卡片可点「用双色重抠覆盖层（2 张图）」重新抠覆盖层。

## 增量状态模式

顶部页签切到「增量状态」，不必走 1～5 步：

1. 选中一个 Figma Frame 当基线（任意 Frame，不必是插件生成过的）；扫描后选「最低共同祖先」。
2. 标记控件：节点名加 `@toggle:标签`、`@radio:母组名`、`@tabs`、`@check`、`@btn`；也可选中节点点「加为一处」，单选组按选项数自动均分。
3. （可选）AI 识别建议：在「AI 识别方向」写语义提示（如「图中是背包物品栏格子，不同颜色代表不同品质等级；带蓝/红框的是选中/高亮状态」），点「AI 识别建议」让大模型自动分组并填好控件类型、状态和中文补充说明；若选了风格参考图会一并对齐。核对卡片后再生成。
4. 可选风格参考（上传或复用流程 #1）与控件参考（裁剪图 / 用当前选中图层）。
5. 每个控件可在「补充说明」里混写任何要求，例如「选中态边缘像烧红的铁发光，但不要完全照抄参考图」；该说明作为最高优先级交给模型，风格统一与自由发挥同时生效。
6. 点「生成状态图集」（中途可点「⏹ 停止」），再点回填：生成单个「基线名 · 增量结果」Frame，自动居中到当前视口；同项目同基线的旧结果会被清理。回填用实时坐标定位，同款格子可一张图复用多位置。

## 日志与数据

- 日志：`server/data/guf.log`（面板里所有日志都会落盘，超过 8 MB 自动轮转为 `guf.log.1`）。
- 任务：`server/data/guf-task.json`（含 base64 图片，可能几十 MB）。
- 两者都在 `.gitignore` 里，不会进 Git。
- 重载插件后如果图片丢失，可在第 1 步用「从「UI 还原」Frame 恢复部件与背景」找回。

## 已知问题 / 待办

- 「烧红发光」选中态已能生成；回填位置对齐与 AI 识别建议准确性需在 Figma 里实测验证。
- 九宫格数据尚未实现（优先级最低）。
- 复合部件 `@panel/@card/@hudbar` 尚未实现，风险最高留最后。
- 进度条/滑块分离未做，计划 `@track` + `@barfill` 组合分别打补丁。
- Figma 跨文件复制 Frame 会丢失 `guf:projectId` 标记，需在下拉里手动重选项目。
- 恢复的旧素材名与当前识别名不一致时，靠位置匹配兜底；日志会写明匹配依据。

## 故障排查

- **插件报 `Failed to fetch`**：确认 `start-guf.bat` 的两个窗口还在，8084 没被占用。
- **`server/.env 缺少 API_KEY`**：填好 `server/.env` 后重启 `start-guf.bat`。
- **端口被占用**：先运行 `server/停止后端.bat`，或关闭旧的 `cors-proxy` / `gemini-web2api-go` 窗口。
- **插件改了没生效**：Figma 里重新运行开发插件（不是只关面板）。
- **想看完整日志**：直接打开 `server/data/guf.log`。
- **Windows 拦截 `gemini-web2api-go.exe`**：右键文件 → 属性 → 勾选“解除锁定”，或在安全软件里允许；它只监听 127.0.0.1。
- **首次下载 Node 失败**：脚本会先试 npmmirror，再试 nodejs.org；仍失败就手动安装 Node.js 18+，脚本会自动使用系统 Node。

## 开发

- 插件：`plugin/ui.html`（界面/流程）、`plugin/code.js`（Figma 沙盒）、`plugin/manifest.json`。
- 共享提示词/结构：`shared/prompts.js`、`shared/schema.js`。
- 代理：`server/cors-proxy.js`；启动脚本：`start-guf.bat` + `tools/start-guf.ps1`。
- 端口：8083 本地 Gemini 后端，8084 插件代理。
- 修改后至少执行：
  - `node --check plugin/code.js`
  - 提取 `ui.html` 内联 `<script>` 后 `node --check`
- 交接卡：`HANDOFF.md`。

## 安全

- 不要把 `server/.env`、`server/data/` 提交到 Git。
- 如果密钥曾出现在截图、日志或仓库里，立即到叁思Ai 后台轮换。
- 本工具只在本机监听 127.0.0.1，不对外网开放。
