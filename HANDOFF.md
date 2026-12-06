# Game UI Forge 交接卡

更新时间：2026-12-07
仓库：https://github.com/52158278/GUITOOL
当前环境：Windows + Figma 桌面版；桥接端口 8083（本地 Gemini）/ 8084（插件代理）。

## 一句话状态

第 1～5 步已稳定；「可编辑还原」已能生成原生层级 + AutoLayout + 组件/实例，并接入 2 层复合部件（底框共享组件 + 覆盖层）。蓝/红发光格已验证；双色重抠蓝框成功，红框因两版前景尺寸不一致失败。

## 明天换电脑先做

1. 复制/克隆仓库到新电脑，双击 `start-guf.bat`。
2. 首次运行会自动下载便携 Node；按提示在 `server/.env` 填叁思Ai `API_KEY`（只放服务端）。
3. Figma 桌面版 → Plugins → Development → Import plugin from manifest → 选 `plugin/manifest.json`。
4. 插件设置代理填 `http://localhost:8084`；跑一张已跑通的 UI，确认第 1～5 步和可编辑还原正常。
5. 看 `server/data/guf.log`，不要只看小面板。

## 已完成（按时间）

- 第 1 步：原生结构、最多 6 张风格参考、拖拽/置顶/置末、多选导入、AI 动态概念提示词。
- 第 3 步：绿/洋红双背景差分抠图稳定；清理框体已验证；默认抠图 NB 2.1。
- 第 4 步：背景补全加入 AI 动态提示词，洞不再容易被补成格子。
- 第 5 步：像素级还原保留；新增独立「UI 还原·可编辑」Frame。
- 可编辑还原 v2：几何匹配修复；全幅/占位填充清理；未匹配部件按识别框贴图兜底。
- S1 结构审计：第 2 步可识别复合部件并出建议，用户逐项采用。
- S2 拆分：底框按自身 UI 框/部件 UI 框比例缩放居中；差分提取覆盖层；blue 覆盖 55.9%/diff 2.02%，red 覆盖 62.4%/diff 2.37%。
- S2 还原集成：分层部件生成 Frame[共享底框组件实例 + 覆盖层图片]；blue/red 共用 `共享底框/tile_dark_1`。
- 素材解析：同名优先，找不到按位置匹配旧命名素材；日志写 `按位置匹配素材「…」IoU …`，解决大量原生色块。
- 双色重抠：拆分卡新增「用双色重抠覆盖层（2 张图）」；绿底 + 洋红底走现有 `dualKeyAtlas`。
- 结构刷新：第 1 步新增「仅更新原生结构（保留部件/背景）」；概念图不再覆盖交互图结构；spec 无子层级时禁用/取消可编辑还原，避免空图；第 3 步按素材数量放宽导航。
- 便携部署：根目录 `start-guf.bat` + `tools/start-guf.ps1`；自动下载便携 Node、检查 `.env`、启动 8083/8084；`.env.example`、`.gitignore`、`README.md`。

## 待办（按优先级）

1. **红/蓝发光框小一圈**：可编辑还原里比原图大约一圈；加 3%～6% inset（底框和覆盖层一起按中心缩放），先在一张 UI 上验证。
2. **双色重抠尺寸归一**：`dualKeyAtlas` 在前景尺寸差 >5% 时抛错（红框已遇到）。下一步：先估两版前景包围盒，把洋红版按包围盒比例缩放/平移，再做差分；失败时保留旧覆盖层。
3. **3 层人物格**：`tile_character` 目前只做 2 层；需要底框 + 人物 + 墨框三层。
4. **项目管理**：同 Page 内用 projectId 标记 Frame，支持关闭/继续；资产文件化（`data/projects/<id>/` + 独立资产）一起做。
5. 任务文件仍可能 40MB+；GET 超时会退回轻量状态，恢复时注意不要覆盖完整任务（已有保护）。

## 关键文件

- `plugin/ui.html`：界面/流程/提示词/拆分/可编辑计划。
- `plugin/code.js`：Figma 沙盒建树、组件/实例、恢复。
- `server/cors-proxy.js`：8084 代理、任务/日志、CORS。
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
- 8084 必须保持运行；重启 8084 后插件不用重载，但代理改动需要重启。
- Figma 插件改动必须重新运行开发插件才生效。
- 概念图没有子层级，不能当 `selectionSpec`；用第 1 步「仅更新原生结构」修复。
- 恢复的旧 Frame 素材名可能是 `tile_glow_blue`/`tile_dark_*`；当前分析名是 `tile_blue_aura`/`tile_empty_*`，靠位置匹配。
- 双色重抠失败不会破坏旧覆盖层；看日志决定是否重试。
