# Game UI Forge 交接卡

更新时间：2026-12-09
仓库：https://github.com/52158278/GUITOOL
当前环境：Windows + Figma 桌面版；桥接端口 8083（本地 Gemini）/ 8084（插件代理）。

## 一句话状态

主流程第 1～5 步稳定；「可编辑还原」可生成原生层级 + AutoLayout + 组件/实例，支持 2 层复合部件（底框共享组件 + 覆盖层）与三层拆分（底框 + 人物 + 墨框）。独立「增量状态」工具可用（任意 Frame 当基线，按标记生成状态图并回填到 1 个自动居中 Frame）；单选组每选项叠放全部状态、回填用实时坐标定位并支持同款格子多位置复用；新增可选「AI 识别建议」（大模型分组 + 自动填控件分类/状态/中文补充说明）。多项目管理已接入。

## 明天换电脑先做

1. 复制/克隆仓库到新电脑，双击 `start-guf.bat`。
2. 首次运行会自动下载便携 Node；按提示在 `server/.env` 填叁思Ai `API_KEY`（只放服务端）。
3. Figma 桌面版 → Plugins → Development → Import plugin from manifest → 选 `plugin/manifest.json`。
4. 插件设置代理填 `http://localhost:8084`；跑一张已跑通的 UI，确认第 1～5 步和可编辑还原正常。
5. 看 `server/data/guf.log`，不要只看小面板。

## 已完成（按时间）

### 主流程 1～5 步

- 第 1 步：原生结构、最多 6 张风格参考、拖拽/置顶/置末、多选导入、AI 动态概念提示词；「仅更新原生结构（保留部件/背景）」。
- 第 3 步：绿/洋红双背景差分抠图稳定；清理框体；默认抠图 NB 2.1。
- 第 4 步：背景补全接入 AI 动态提示词，洞不易被补成格子。
- 第 5 步：像素级还原 + 独立「UI 还原·可编辑」Frame（几何匹配、全幅/占位填充清理、未匹配部件贴图兜底）。
- 结构审计：第 2 步可识别复合部件并出建议，用户逐项采用。
- 拆分还原：分层部件生成 Frame[共享底框组件实例 + 覆盖层图片]。
- 便携部署：`start-guf.bat` + `tools/start-guf.ps1`；自动下载便携 Node、检查 `.env`、启动 8083/8084。

### 三项修复（12-07 之后）

- 双色重抠尺寸归一：前景尺寸差 >5% 时按包围盒缩放对齐洋红版再差分；缩放比超出 0.6～1.5 判失败，失败保留旧覆盖层。
- 分层部件内缩：设置项「分层部件内缩（%）」，默认 4，填 0 关闭；底框/内容层/覆盖层围绕 item 中心等比内缩，修正发光框偏大一圈。
- 三层拆分：`tile_character` 按 content 层框切内容 + 矩形外为覆盖层，还原为底框 + 人物 + 墨框。

### 项目管理

- 代理新增 `GET/POST/PUT/DELETE /guf/projects`，任务文件按 `server/data/projects/<id>.json` 独立存放。
- 插件顶部项目条：下拉切换、新建、改名、关闭、选中续做。
- 所有回填 Frame 写 `guf:projectId` + `guf:incrementOf=<baseId>`；同项目同基线旧结果自动清理。
- 注意：Figma 跨文件复制 Frame 会丢 `pluginData`，需在下拉里手动重选项目。

### 增量状态（独立模式页签）

- 顶部模式：生成流程 / 增量状态；任意 Frame 可当基线（不必是插件处理过的），选「最低共同祖先」。
- 控件标记：`@toggle:标签`、`@radio:母组名`（子层=选项）、`@tabs`、`@check`、`@btn`；也可选中节点手动添加，单选组按选项数自动均分。
- 16 种类型：静态部件 `bg/plate/frame/title/ornament/slot/badge/input/icon/track/barfill`（单状态，自动跳过文字）与交互控件 `btn/toggle/radio/tabs/check`。
- 每种类型有独立 `INC_STRUCTURE_HINT`（画什么、哪里中空）与 `INC_STATE_HINT`（状态间允许变化）。
- 风格参考：手动上传或复用流程 #1；控件参考：裁剪图或「用当前选中图层作参考」。
- 统一「补充说明」输入框 `notes`：轮廓、状态差异、风格自由度、特殊效果混写均可，prompt 里作为 `SUPPLEMENTARY NOTES` 最高优先级段；不再做关键词分流，风格锁松绑为「同 genre 但允许自由发挥」；中文自动附英文材质/物理词翻译提示。

### 生成与回填

- 生成：每个 patch 两次生图（绿底 + 洋红底）→ 双色抠图 → 所有状态共用包围盒切图，保证同尺寸；空图/NaN 立即报错。
- 停止按钮：生成/回填进行中可点「⏹ 停止」，按 patch 粒度中断，已发起的请求自然完成，已完成素材保留。
- 回填：只生成 1 个 Frame「基线名 · 增量结果」，放基线父级、基线右侧 80px，随后自动居中到当前 viewport。
- 回填前 `detachAutoLayout()`：否则 AutoLayout 会忽略手动 `x/y` 导致内容跑到很远。
- 每个控件建容器叠所有状态图（默认态可见，其余隐藏）；单选/页签每个选项位置都叠放全部状态，首个选项默认显示选中态，图层面板切可见性可把选中态换到任意选项。

### 12-09 增量回填修复 + AI 识别建议

- 回填定位改用 copy 里实时节点的 `absoluteTransform` 换算（参考 figma-ps-bridge），不依赖扫描时缓存的相对坐标，修复 clone + `detachAutoLayout()` 后状态图错位。
- 非选项组支持多位置复用：AI / 手动标记的同款格子组（一个 patch 含多个 item），一张生成图会复用到所有成员位置。
- 增量模式新增可选「AI 识别建议」：
  - 扫描时存 `exported.structure` 到 `inc.structure`（带编号/坐标/填充色的图层清单，`flattenIncrementStructure` 扁平化）。
  - 面板加「AI 识别方向」输入框 + 「AI 识别建议」按钮；调用 `API.chat(analyzeModel, [text, 基线图, (风格参考图)])`。
  - 大模型返回分组 JSON（`kind/label/members/states/qualityColor/appearanceNote`），由 `applyIncrementAISuggestions` 转成 patch 卡片，预填控件类型、状态、中文补充说明。
  - 选了风格参考图会一并发给识别大模型，提示词要求外观描述对齐风格参考的造型/材质/色调。
  - 中文补充说明直接进 `patch.notes`（生图提示词最高优先级段 `SUPPLEMENTARY NOTES`），现有管道自动把中文转成英文材质/物理词再画。
  - 大模型只填信息、不自动出图；用户核对卡片后手动生成，误判可在生成前修改。`isStateOf` 暂不自动合并到父控件，先独立成卡片。

## 待办（按优先级）

1. **验证回填位置对齐**：实时坐标修复后重新生成 + 回填，确认状态图精确盖在对应按钮/格子上（单选组、物品格都测）。
2. **验证 AI 识别建议准确性**：背包格场景测分组（同款合并、品质分开、带框=状态）与中文补充说明质量；误判时调整方向提示。
3. **AI 识别的 `isStateOf` 自动合并**：目前选中态独立成卡片，未自动并入父控件的状态；评估是否需要自动合并。
4. **复合部件 `@panel/@card/@hudbar`**：未做，风险最高留最后。
5. **进度条/滑块分离**：计划用 `@track` + `@barfill` / `@icon` / `@badge` 组合，两处独立补丁。
6. **九宫格数据**：仍未做（优先级最低）。
7. 任务文件仍可能 40MB+；GET 超时会退回轻量状态，恢复时不要覆盖完整任务（已有保护）。

## 关键文件

- `plugin/ui.html`：界面/流程/提示词/拆分/可编辑计划/增量状态面板。
- `plugin/code.js`：Figma 沙盒建树、组件/实例、恢复、增量回填。
- `server/cors-proxy.js`：8084 代理、任务/项目/日志、CORS。
- `shared/prompts.js` / `shared/schema.js`：提示词与结构 schema。
- `start-guf.bat` / `tools/start-guf.ps1`：便携启动。
- `README.md`：新电脑使用说明。

## 验证命令

```powershell
node --check plugin/code.js
# 提取 ui.html 内联 <script> 后 node --check
```

## 坑 / 注意

- 密钥只在 `server/.env`，绝不提交；`server/data/` 也不提交。
- 8084 必须保持运行；代理改动需重启，插件改动只需在 Figma 重新运行开发插件。
- 概念图没有子层级，不能当 `selectionSpec`；用第 1 步「仅更新原生结构」修复。
- 恢复的旧 Frame 素材名可能是 `tile_glow_blue`/`tile_dark_*`；当前分析名是 `tile_blue_aura`/`tile_empty_*`，靠位置匹配。
- 双色重抠失败不会破坏旧覆盖层；看日志决定是否重试。
- 直连 GitHub 443 不通，推送走本地代理：`git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push origin main`。
- 仓库未设全局 git 身份，本仓库用 `bathfire <52158278@users.noreply.github.com>`。
