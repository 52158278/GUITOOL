# Game UI Forge 交接卡

更新时间：2026-12-11
仓库：https://github.com/52158278/GUITOOL
当前环境：Windows + Figma 桌面版；桥接端口 8083（本地 Gemini）/ 8084（插件代理）。

## 一句话状态

主流程第 1～5 步稳定；「可编辑还原」可生成原生层级 + AutoLayout + 组件/实例，支持 2 层复合部件（底框共享组件 + 覆盖层）与三层拆分（底框 + 人物 + 墨框）。独立「增量状态」工具可用（任意 Frame 当基线，按标记生成状态图并就地回填），回填位置/层级已实测通过：可写基线就地嵌入并与原控件重合、原控件隐藏；实例/只读节点则在右侧克隆可写宿主。AI 识别建议支持 `isStateOf` 选中态自动并入父控件，出多状态图集，面板可逐状态编辑外观；风格参考支持多张（最多 4 张，批量上传或从 Figma 选中一键添加）。多项目管理已接入。套组精修改为两阶段并发（先全绿、再全洋红，上限 5 路），双背景抠图失败自动重试/兜底，不再因「两版前景尺寸不一致」整轮崩溃。套组出图比例锁定到成员格子比例：贴边的方形格子不再被裁切压成横宽/竖长，模型偶发画歪的 silhouette 也会被 contain 回格子比例，回填比例稳定对齐交互网格。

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
- 风格参考：支持多张（最多 4 张），批量上传或「从 Figma 选中添加」（复用 `export-reference` 多选导出）；按 `#1` 主、其余补充传给生图与 AI 识别，旧任务单张 `styleBase64` 自动迁移为列表第 1 张。控件参考：裁剪图或「用当前选中图层作参考」。
- 统一「补充说明」输入框 `notes`：轮廓、状态差异、风格自由度、特殊效果混写均可，prompt 里作为 `SUPPLEMENTARY NOTES` 最高优先级段；不再做关键词分流，风格锁松绑为「同 genre 但允许自由发挥」；中文自动附英文材质/物理词翻译提示。

### 生成与回填

- 生成：每个 patch 两次生图（绿底 + 洋红底）→ 双色抠图 → 所有状态共用包围盒切图，保证同尺寸；空图/NaN 立即报错。
- 停止按钮：生成/回填进行中可点「⏹ 停止」，按 patch 粒度中断，已发起的请求自然完成，已完成素材保留。
- 回填（两种宿主）：
  - 可写 Frame/Group：结果帧「增量结果」直接嵌进基线内部，坐标对齐原控件实时 `x/y`，与原控件重合；原控件 `visible=false` 隐藏保留，可随时恢复。
  - 实例 / 形状等只读节点：在基线右侧 80px 克隆一份并 `detachInstance()` 成可写宿主，在副本里回填，原基线完全不动；纯形状则建同尺寸空 Frame 当宿主。
- 需要时 `detachAutoLayout()`：否则 AutoLayout 会忽略手动 `x/y` 导致内容跑到很远（副本会转绝对坐标固定）。
- 成员去重：AI 可能把同一控件的多层嵌套节点（rect 相同）归为一组，回填按 rect 去重只画一张，避免同位置叠出多张一样的图；真正的网格多格因 x/y 不同会保留。
- 清理旧结果只扫基线子树 + 基父/页面顶层直接子节点，不再整页递归，避免大页面下点回填时鼠标长时间卡住。
- 每个控件建容器叠所有状态图（默认态可见，其余隐藏）；单选/页签每个选项位置都叠放全部状态，首个选项默认显示选中态，图层面板切可见性可把选中态换到任意选项。

### 12-09 增量回填修复 + AI 识别建议

- 回填定位改用 copy 里实时节点的 `absoluteTransform` 换算（参考 figma-ps-bridge），不依赖扫描时缓存的相对坐标，修复 clone + `detachAutoLayout()` 后状态图错位。
- 非选项组支持多位置复用：AI / 手动标记的同款格子组（一个 patch 含多个 item），一张生成图会复用到所有成员位置。
- 增量模式新增可选「AI 识别建议」：
  - 扫描时存 `exported.structure` 到 `inc.structure`（带编号/坐标/填充色的图层清单，`flattenIncrementStructure` 扁平化）。
  - 面板加「方向」输入框 + 「AI 识别建议」按钮；调用 `API.chat(analyzeModel, [text, 基线图, (风格参考图)])`。
  - 大模型返回分组 JSON（`kind/label/members/states/qualityColor/appearanceNote`），由 `applyIncrementAISuggestions` 转成 patch 卡片，预填控件类型、状态、中文补充说明。
  - 选了风格参考图会一并发给识别大模型，提示词要求外观描述对齐风格参考的造型/材质/色调。
  - 中文补充说明直接进 `patch.notes`（生图提示词最高优先级段 `SUPPLEMENTARY NOTES`），现有管道自动把中文转成英文材质/物理词再画。
  - 大模型只填信息、不自动出图；用户核对卡片后手动生成，误判可在生成前修改。

### 12-09 后续（回填跑通 → 状态合并 → 方向入生图）

- 回填实测通过：位置、层级正确；同位置不再叠出多张一样的图。
- `isStateOf` 自动合并（对应原待办 3）：
  - `applyIncrementAISuggestions` 改两遍：先建主组卡片，再把带 `isStateOf` 的选中/高亮变体并入目标卡片（按 label 匹配），追加 `states` 并把外观描述存进 `stateNotes[状态名]`。
  - 找不到目标组时降级为独立卡片（标签带状态名），不丢识别结果；重复的同一状态不重复追加。
- 生成多状态：`states.length > 1` 即画多 cell atlas，不再受静态 kind（slot/frame 等）只出 1 格限制；新增 `PER-STATE APPEARANCE` 段，逐状态描述优先级高于默认补充说明。
- 面板：「逐状态外观」编辑区，可改每个状态的外观；改状态列表/切 kind 时自动清理失效的状态描述。`stateNotes` 随任务整对象存盘，无需改序列化。
- 「方向」字段语义升级：整段原文不再做关键词匹配，直接作为 `GLOBAL ARTIST DIRECTION` 最高优先级进入每张生图，压过 STYLE LOCK 和参考图装饰；仅外轮廓、描边尺寸、单元格几何不可被覆盖。
- STYLE LOCK 松绑：材质/装饰/宝石不再锁定，由方向与补充说明决定，解决「写了无实质材质仍出宝石实体框」问题。
- 回填卡顿修复：清理旧结果只扫基线子树 + 顶层直接子节点，不再整页递归（大页面点回填时鼠标长时间不可用的根因）。

### 12-10 增量多风格参考 + 回填报错修复

- 增量风格参考改为列表 `inc.styleRefs`（最多 4 张）：
  - 可批量上传，或「从 Figma 选中添加」——复用 `export-reference` 多选导出，一次加入多张。
  - 列表显示 `#1…#N`，可逐张移除/一键清空；旧任务单张 `styleBase64` 自动迁移为列表第 1 张。
  - 生图按 `[裁剪图, 风格#1…, 控件参考]` 顺序传图，提示词按序号区分「Images 2-N 为风格参考，#1 为主」，控件参考序号自动顺延。
  - AI 识别建议也会带上全部风格参考，提示词改为「第二张起是风格参考」。
- 修复 `ReferenceError: 'placedBeside' is not defined`：回填 handler 的 `return` 引用了从未声明的变量，发生在结果已生成之后，所以画面正常但日志报失败。改为返回已有的 `placeNextTo`（`placedBeside: placeNextTo`），旁置提示逻辑不变。
- 说明：`plugin-multiref/` 是本次改动的临时测试副本，`plugin/` 已覆盖为最终版本，副本可按需删除。

### 12-10 生图提速（5 路并发 + 上传缓存 + 429 重试）

- 排查结论：慢是插件自身串行 + 重复上传造成的，不是 8084 代理排队；`/v1/skills/guide` 与路由表只写「429 限流需退避重试」，未公布并发上限。
- `generateIncrementAssets` 改为 patch 级 worker 池，`INC_GEN_CONCURRENCY = 5`：不同部件同时生图；同一部件内绿底→洋红底仍串行（洋红依赖绿底）；「⏹ 停止」语义不变（不再发新 patch，已在途的完成）。
- `API.uploadReference` 增加内容缓存与在途 Promise 复用：同一会话同一张图只上传一次，多个并发 patch、绿底→洋红底都复用同一个 URL；上限 200 条。
- `API.image` 参考图改为 `Promise.all` 并行上传，`images` 顺序保持不变。
- `API.fetch` 对 429 自动退避重试（优先 `Retry-After`，否则 1.5s/3s/6s），最多 3 次；只重试 429，避免重复扣费。
- 日志新增「共 N 个部件，5 路并发生图（同一部件的绿底→洋红底仍串行）」。

### 12-11 套组精修两阶段并发 + 抠图失败兜底

- 套组精修（`runIncrementFamilyTask`）改为两阶段批处理，对齐「生成流程」整图绿 → 整图洋红的节奏：
  - 阶段 1：套组所有成员的绿图并发出完（上限 `INC_GEN_CONCURRENCY = 5`）。
  - 阶段 2：所有成员的洋红图并发出完（仅绿图成功的成员；绿图失败的不再发洋红，不浪费额度）。
  - 阶段 3：逐成员抠图 + 切 cell + 组装（`keyAtlasRobust` 兜底可能再请求洋红，同样限并发）。
  - 单成员失败只标记该成员，不阻断其他成员；4 成员套组从「绿→绿洋红→蓝→蓝洋红…」8 轮串行降为「全绿→全洋红」2 轮并发。
- 为支持两阶段，把 `generateSingleIncrementAssets` 拆成 `incrementGreenPhase` / `incrementMagentaPhase` / `incrementKeyPhase` 三个可复用阶段；独立部件、soloRedraw 仍按原顺序串起三阶段，行为不变。
- 新增 `mapWithConcurrency(items, limit, worker)`：限并发、顺序对齐、单任务错误隔离（错误进 `err` 字段，不整体 reject）。
- 抠图失败兜底：`dualKeyAtlas` 抛「两版前景尺寸不一致，可能被模型重画」时，原来套组/增量/特效三处裸调无 try/catch → 整轮崩溃；现统一走 `keyAtlasRobust`：失败 → 重生洋红版重试一次 → 仍失败退 `singleKeyAtlas` 单图键控，与生成流程 `extractAtlasAssets` 既有的 try/catch→单图兜底对齐。
- 修复套组/增量洋红版 `letterboxImage` 补边误用默认绿 `#00FF00`，改为 `#FF00FF`。
- 修复 `getImageData: source image width is 0`：`dualKeyAtlas` 读 `greenImage.naturalWidth`，但增量/套组传入的是 letterbox 后的 canvas（无 `naturalWidth`）→ undefined → 宽 0。新增 `sourceDimensions(src)` 兼容层（img 用 naturalWidth/Height，canvas 用 width/height），`canvasFromImage`/`dimsForRatio`/`letterboxImage`/`dualKeyAtlas` 全部切换并加零尺寸守卫。
- 修复增量面板复选框被全局 `input { width:100% }` 撑到 199px、把 kind 下拉和删除按钮挤出可视区：加 `.row > input[type=checkbox] { width:auto; flex:0 0 auto }`，首行 `flex-wrap:wrap`，kind 下拉改 `flex:0 1 92px; min-width:64px`。
- **修复套组出图比例与交互网格不符（蓝/紫被画成竖长）**：
  - 根因 1：`buildIncrementCrop` 贴基线边界时用单轴 `clamp`，把方形格子的一边 pad 裁掉、另一边保留 → crop 比例从 1.0 漂到 ~1.10（横宽），整图 blockout / 精修参考 / 请求比例全部偏离方形，模型自然画歪。改为**整体等比缩进**（`fit = min(1, availW/cw0, availH/ch0)`），冻结 `item.rect` 原始比例；非方形控件（如宽按钮）保持原比例不变。
  - 根因 2：最终资源 rect 取键控前景包围盒（`uw/uh`），模型一旦把 silhouette 画竖就跟着竖。`incrementKeyPhase` 新增可选 `cellAspect`：把键控内容 **contain 进同比例画布**（透明边居中），rect **同比例居中扩出并夹回基线**，锁定输出格子比例不随模型漂移。套组阶段 3 传入家族统一格子比例 `blockout.cellW/cellH`；独立部件 / soloRedraw 不传 → 行为不变。
- 验证：内联脚本语法解析通过（`Parsed 1 inline script(s)`）。浏览器实测并发（提取真实 `mapWithConcurrency` + 模拟两阶段）6 成员 / 上限 5 → 最大在途 5、所有绿图请求先于任何洋红请求、单成员绿图失败不发洋红且不阻断他人、结果顺序对齐，全部 PASS。比例修复用真实源码桩测 7/7 PASS：贴顶边方形 crop 52×52=1.000（修复前 1.130）、宽按钮保持 1.926、模型画竖内容(31×45)+lock=1 → 输出 23×23 方形、无 lock 仍 16×23 竖（对照）、内容本方形时零改动、竖内容+lock=2 → 锁到 2.04。

## 待办（按优先级）

1. **验证多风格参考**：批量上传 + Figma 选中添加，确认多张按序传入生图与 AI 识别、旧任务迁移正常。
2. **验证 AI 识别建议准确性**：背包格、技能栏等场景测分组（同款合并、品质分开、带框=状态）与 `isStateOf` 合并效果；误判时调整方向提示。
3. **验证 `isStateOf` 合并出图**：识别出选中/高亮态自动合并后，确认多状态 atlas 的 selected cell 外观正确、回填叠放可切换可见性预览。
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
# 校验 ui.html 内联 <script> 语法（在 f:\GUITOOL 下执行）：
node -e "const fs=require('fs'); const html=fs.readFileSync('plugin/ui.html','utf8'); const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]; scripts.forEach((m,i)=>{ new Function(m[1]); }); console.log('Parsed '+scripts.length+' inline script(s)');"
# 期望输出：Parsed 1 inline script(s)
```

## 坑 / 注意

- 密钥只在 `server/.env`，绝不提交；`server/data/` 也不提交。
- 8084 必须保持运行；代理改动需重启，插件改动只需在 Figma 重新运行开发插件。
- 概念图没有子层级，不能当 `selectionSpec`；用第 1 步「仅更新原生结构」修复。
- 恢复的旧 Frame 素材名可能是 `tile_glow_blue`/`tile_dark_*`；当前分析名是 `tile_blue_aura`/`tile_empty_*`，靠位置匹配。
- 双色重抠失败不会破坏旧覆盖层；看日志决定是否重试。
- 直连 GitHub 443 不通，推送走本地代理：`git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push origin main`。
- 仓库未设全局 git 身份，本仓库用 `bathfire <52158278@users.noreply.github.com>`。
