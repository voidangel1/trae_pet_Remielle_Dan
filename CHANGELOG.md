# 更新日志

本项目所有对 Trae 主程序（`main.js` / `floatingButton.html`）的修改均为**补丁式**修改：
Trae 升级会还原官方文件，重新运行安装器（完整或轻量均可）即可一键恢复全部补丁。

## [v2.1.3] - 2026-12-09

### 适配 Trae 3.4.30：修复"更新后宠物不见了"

- **现象**：Trae 升级到 3.4.30 后，右下角悬浮窗还在（约 140px、可点击），但里面一片空白，
  Remielle 消失；重跑安装器也无效。
- **根因**：3.4.30 把渲染进程里的 `runningTasks`（任务数组）改名为 `runningTaskCount`（数字）。
  注入的轮询脚本在 `getTraebaoSrc()` 中无条件读取 `runningTasks.length`，未定义变量直接抛
  `ReferenceError`；`renderIcon()` 在清空容器的下一行就抛错，于是 `<img>` 根本没被创建，
  悬浮窗变成空透明窗口。
- **修复**：轮询脚本改用 `runningCount()` 自适应两代命名（`runningTaskCount` 数字 /
  `runningTasks.length` 数组 / 都没有则 0）；`getTraebaoSrc()` 整体加 `try/catch`，
  官方变量或结构再变化时回落官方素材，宠物至少不会消失。
- 版本号升至 2.1.3（安装器 / 构建脚本 / 发布脚本 / 文档）。

## [v2.1.2] - 2026-12-01

### 适配 Trae 3.4.28：修复"宠物卡在一个画面、不切换形态"

- **现象**：打开 Trae 后宠物没有动画、停在一帧；有时该切换形态时不切换。
- **根因**：轮询脚本只在 Hook 状态未过期（25s 内）时才使用 `EXTRA.idle`
  （`default.webp`，61 帧动画）。一旦超过 25 秒没有 Hook 事件，`hookState` 变为 null，
  脚本回落到官方的 `currentStaticPath`——官方 `default.png` 是**单帧静态图**，
  于是宠物彻底静止。实测：注入 25 秒前的过期状态后，连续 5 帧截图完全一致。
- **修复**：状态过期/未知时同样走 idle 动画；语音、有任务、悬停/拖拽仍保留官方
  动画素材（busy / super-busy / voice / hover-drag）；状态名未变但图片被官方逻辑
  改回静态图时，每 500ms 自动校正。
- **安装器修复**：`InjectPoller` 原为"检测到轮询标记就跳过"，导致轮询脚本的修复
  永远装不进去；现改为整块替换并提示"已更新到最新版本"。
- 版本号升至 2.1.2（安装器 / 构建脚本 / 发布脚本 / 文档）。

## [v2.1.1] - 2026-11-11

### 适配 Trae 3.4.17 + 修复状态误判与安装器伪报错

- **验证 Trae 3.4.17 可用**：悬浮窗 HTML 已迁至
  `resources\app\out\vs\platform\iCubeFloatingChat\electron-main\media\floatingButton.html`，
  安装器此前已使用该路径；`main.js` 的尺寸表 / 拖拽锚点、轮询脚本标记、
  `renderer.js` 禁用补丁均在原位，尺寸与浮窗交互不受影响。
- **Notification 新增 `notification_type` 适配**。3.4.17 会在任务完成时发
  `idle_prompt`（"Agent has completed the task"）——旧逻辑一律映射为 `notification`，
 而 notification 态刻意常驻不过期，宠物会卡在举手的通知图里。现在：
  `idle_prompt → idle`，`permission_prompt` / `ask_user_question` 仍为 `notification`。
- **PostToolUse 失败不再被吞**。3.4.17 的 `tool_response` 会带
  `status:"failed"` / `is_error` / `success:false` 等结构化失败信息，旧逻辑一律
  `thinking`，工具报错在宠物上永远看不到 error 表情。新增 `toolFailed()` 只读结构化
  字段（不看工具输出正文，避免日志里出现 "error" 字样误判）→ 失败映射 `error`。
- **去掉 27315 死端口推送**。原生悬浮窗模式不存在独立版桥，每次 Hook 都会写一行
  `ECONNREFUSED 127.0.0.1:27315`，日志无限增长（实测 2.7MB）。现只落盘
  `hook-state.json`；同时加 256KB 日志轮转（`hook-debug.log.1`），并移除状态推送后的
  3s 拖尾定时器（Hook 进程立即退出）。
- **安装器"一直报错但能正常用"根因修复**。Trae 运行中执行
  `cli.js --install-extension --force` 必然失败：CLI 需在扩展目录内 rename，目录被
  占用 → 重试 1112 次 → `EPERM` → exit 1，随后安装器打印
  `[警告] 已回退为目录拷贝方式…` 并继续（所以"报错但能用"）。现在扩展已安装且已注册时
  **跳过 CLI 重装，原地刷新扩展文件**；CLI 超时 90s → 45s；全部相关文案由
  `[警告]` 降级为 `[提示]`，并说明"Trae 运行时扩展目录被占用是常见原因"。
- **安装器新增持久日志**：同步写 `%LOCALAPPDATA%\ClawdPet-v2\install.log`
  （超 1MB 滚动为 `install.old.log`），窗口关闭后仍可事后排查；日志每行带时间戳。
- 版本号统一升至 2.1.1（安装器 / 构建脚本 / 发布脚本 / 文档）。

## [v2.1.0] - 2026-10-26

### 适配 Trae 3.4.7（官方 TRAE Bao 正式上线）

- **官方架构重做带来的第四次失效与全面适配**。3.4.7 官方把 TRAE Bao 正式发布：形象 gate
  已删除（右键「切换外观」可在悬浮球 / trae宝 间切换，settings 直接生效）、尺寸表改为
  `{ball:60,traebao:105}`、新增 `voice` 语音态素材、静态位改名 `default.png`。
- **空闲态被官方 three.js 3D 实时渲染接管**（`media\traebao\renderer.js`，1.2MB bundle，
  含视线跟踪 / 眨眼 / 拖拽物理 / 彩蛋），换 webp 素材在空闲态完全不可见。适配方案：
  HTML 里把 renderer.js 引用改名使其加载失败，宠物自动回落官方 `<img>` 素材管线
  （与旧版一致），全部状态可换素材；卸载时恢复引用即回到官方 3D。
- **素材集更新**：`default.png`（静态 fallback，GIF 首帧转换）+ `voice.webp`（语音态用
  notification 素材）+ `default.webp`（hooks 模式空闲呼吸动画——官方位是静态图，轮询
  脚本 idle 态改用我们的动画版）。
- 尺寸补丁目标更新：窗口 105 → 140、CSS 内容区 85 → 113（保持官方 105:85 比例）。
- drag-move 高 DPI 修复保留（官方仍用渲染进程 screenX，锚点结构未变）。
- 官方素材备份兼容两代：探针文件按 `default.png`（3.4.7）/ `default.webp`（旧版）自适应，
  检测到 Trae 升级换素材时自动刷新备份；卸载按 3.4.7 五件套还原（default.png/busy/
  super-busy/hover-drag/voice）。
- 安装器升到 v2.1.0：三处 CSS 改结构正则锚点、禁 3D 补丁、命中报告区分
  「3.4.7 官方已解锁」与「锚点失配告警」。

## [v2.0.3] - 2026-10-19

### 修复

- **Trae 3.4.4 升级后宠物第三次变回官方小球**。3.4.4 把形象 gate `tB` 改名 `TB`
  （`function TB(t){return"ball"}`）、尺寸表 `oB` 改名 `PB`、`drag-move` 处理者改名为
  `sn`，v2.0.2 携带的新旧两套硬编码锚点全部失配；且旧代码用 `String.Replace` 静默无操作、
  日志无条件报 `[OK]`，故障被完全掩盖。
- **锚点全面改用结构正则，不再依赖混淆变量名**。三处锚点按代码结构匹配：
  `function X(t){return"ball"}`、`X={ball:60,traebao:100}`、
  `X.on("icube-floating-chat:drag-move",(e,i,r)=>{`——Trae 未来再改名也无需适配。
  拖拽补丁的 `screen` 别名改为动态探测（取离 handler 最近的 `getCursorScreenPoint` 引用，
  3.4.4 实测为 `lm`）。安装/卸载前先正则归一化任意历史版本补丁 → 官方结构，跨版本重装幂等。
- **锚点失配时明确告警**，不再假报成功。
- 部署脚本（`deploy-native-pet.ps1` / `deploy-step-main.ps1`）多重 BOM 叠加导致
  `param()` 绑定失效的问题（同类问题 v2.0.1 只修了 `build-installer.ps1`）。

## [v2.0.2] - 2026-10-16

### 修复

- **Trae 3.4.3 升级后宠物变回官方小球**。Trae 3.4.3（2026-10）重构把形象 gate `qF` 改名为
  `tB`（`function tB(t){return"ball"}`，无论 `settings.json` 写什么都归一成 `ball` 并写回，
  所以手动改配置永远无效）、尺寸表 `XF` 改名为 `oB`，旧版锚点全部失配。安装器现同时携带
  新旧两套锚点（`qF`/`XF` 与 `tB`/`oB`），各自命中才生效，升级后重跑安装器即可恢复
  140px 的 Remielle。卸载/重装归一化同步兼容两套锚点。
- **非 16:9 屏（高 DPI）拖拽错位与点击失灵**。此类屏幕（16:10、3:2 等）Windows 默认缩放
  为 125%/150%，渲染进程 `MouseEvent.screenX` 与主进程 DIP 坐标错位：按住宠物四角拖动时
  窗口会加速跑离鼠标（表现为"宠物自行往反方向移动"），鼠标甩出窗口后 `mouseup` 丢失、
  拖拽状态残留，松开后点击无法呼出 Trae。`drag-move` 处理现改用主进程
  `screen.getCursorScreenPoint()` 权威 DIP 坐标，任何缩放/多屏下精准跟手。补丁内置
  try/catch 兜底：Trae 升级改混淆变量名时自动退回官方原始逻辑，不会引入新问题。

### 变更

- 版本号统一升至 2.0.2（安装器 / 桥接扩展 / package.json / 构建脚本 / 文档）。
- 官方素材备份逻辑加固：本地已有完整备份时不再重复备份，防止把皮肤误存为"官方还原基线"。
- 安装日志会标注本次命中的是旧版锚点还是 3.5 新锚点，便于排查升级适配问题。

## [v2.0.1] - 2026-10-11

### 新增

- **Trae 自定义安装路径检测**。旧版只认进程路径与三个 C 盘固定位置；现注册表改大小写不敏感
  匹配（实测 Trae CN 写入的 DisplayName 为 "TRAE CN (User)"，旧代码匹配 "Trae CN" 必然漏掉）、
  补 WOW6432Node 视图与 DisplayIcon 推导、枚举所有盘符的 Program Files；仍失败时点「安装」
  会弹文件选择框手动指认 `Trae CN.exe`。
- **无 node 环境自动安装 Node LTS**。查找顺序：Trae 托管 node → 系统 PATH → 自动从
  npmmirror（原淘宝镜像，国内直连）下载 Node LTS（约 30MB zip）解压到
  `%LOCALAPPDATA%\ClawdPet-v2\node`，官方 nodejs.org 兜底；zip 魔数校验 + 下载进度日志，
  卸载时随运行时目录一并清理。
- **桥接扩展改走 VSIX + Trae CLI 官方注册**。直接往 `extensions` 目录拷贝的"旁载"方式已被
  Trae 封锁：启动扫描会执行 "Marked extension as removed"，把目录写入 `.obsolete` 延迟删除
  清单并拒绝加载（状态栏与六态服务器全部不出现）。安装器现现场打包 VSIX 并调用 Trae 自带
  CLI（`ELECTRON_RUN_AS_NODE=1 Trae CN.exe cli.js --install-extension --force`）走官方注册
  流程，写入 `extensions.json` 并自动解除移除标记，注册结果硬校验；CLI 不可用或 Trae 运行中
  导致失败时回退目录拷贝，并在日志明确提示重跑。

### 修复

- `build-installer.ps1` 多重 BOM 叠加导致的 PowerShell 解析报错。

## [v2.0] - 2026-10

- 移植进 Trae 原生悬浮窗：Remielle 六态（Trae Hooks 驱动：提问 / 编辑 / 通知 / 错误 / 忙碌 /
  悬停拖拽）+ 官方四态可切换（状态栏点击切换，记住选择）。
- EXE 安装器（WinForms，csc 编译，零第三方依赖，素材全部内嵌）：完整 / 轻量双模式，
  安装后指引；卸载一键还原官方原样，同时清理 v1.0–1.4 独立宠物、扩展、hooks.json、
  自启动与运行时目录。
