# BiliPocketReader 维护指南

B 站 MV3 内容脚本扩展，提供漫画阅读、收藏快捷入口和动态过滤，同时发布 userscript。用户安装与操作见 [安装指南](安装指南.txt)。

## 项目结构

`manifest.json` 是脚本加载顺序、样式和权限的唯一清单。模块依次挂载到 `window.Shared` / `window.BilibiliToolbox`，入口 `content.js` 最后初始化。新增模块同时检查依赖顺序并重建 userscript。

| 范围 | 文件 | 维护入口 |
| --- | --- | --- |
| 公共模型与存储 | `shared.js`、`storage-service.js` | 收藏格式、默认设置、归一化、串行保存与变更通知 |
| 站点与路由 | `bilibili-dom-adapter.js`、`content-url.js`、`content-page-info.js` | DOM 选择器、URL 变化、当前页收藏信息 |
| 页面入口 | `content.js` | 服务初始化、设置按需刷新、路由与关闭清理 |
| 收藏 UI | `favorites-ui.js`、`settings-popover-ui.js`、`favorites-text-dialog.js` | 收藏卡片、设置、文本导入导出 |
| 空间与动态 | `space-opus-tabs.js`、`dynamic-filter.js` | 自动选择专栏、转发识别、增量关键词过滤 |
| 图片来源与缓存 | `comic-reader-images.js`、`reader-image-loader.js` | URL/懒加载收集、原图选择、逐张预加载与文章缓存 |
| 阅读调度与分页 | `comic-reader.js`、`comic-reader-page-groups.js` | 当前组、渲染提交、单双页与宽图判断 |
| 阅读 DOM 与偏好 | `reader-dom.js`、`reader-preferences.js`、`reader-settings.js` | 设置控件、合法值、持久化与显示效果 |
| 输入和翻页 | `comic-reader-interactions.js`、`reader-touch.js`、`reader-swipe.js`、`animations.js` | 按钮/键盘、手势分流、跟手翻页与过渡 |
| 几何与截图 | `reader-transform.js`、`reader-selection.js`、`reader-screenshot.js` | 缩放/旋转/平移、选区、PNG 输出 |
| 缩略图 | `reader-thumbnails.js` | 按需预览、定位、键盘焦点与跳转 |
| 样式 | `content-base.css`、`content-toolbox.css`、`content-reader.css`、`content-responsive.css` | 主题变量、收藏、阅读器和响应式覆盖 |
| 发布 | `build-userscript.ps1`、`build-userscript.cmd`、`dist/BiliPocketReader.user.js` | 从 manifest 合并源码和样式、注入 GM 存储适配 |

`dist` 是生成产物，修改源文件后重建，不直接手改。扩展没有运行时第三方依赖，测试文件不进入 userscript。

## 数据和生命周期

`chrome.storage.local` 的 `bilibiliToolboxSharedData.v1` 保存 `{ favorites, settings }`。收藏身份为 `user:<uid>`、`opus:<uid>` 或 `readlist:<id>`；导入时归一化并去重。设置键为 `hideForwardDynamics`、`favoriteColumns`、`readerPreferences`。

- 收藏与设置写入经过 `storage-service.js` 的串行队列。存储服务将数据归一化，并随通知提供收藏是否变化、哪些设置发生变化。
- `reader-preferences.js` 定义阅读设置的按钮、默认值、档位和更新动作。按钮生成、点击绑定及读写共用此定义。值相同时跳过保存和更新。
- `readerPreferences.interfaceTheme` 记录深色、浅色或暖纸。阅读器在本地同步切换，`content.js` 在初始化和偏好变更时把主题同步给工具箱。颜色变量限定在扩展组件内。界面主题、背景颜色和图像滤镜分别保存。`backgroundMode: warm` 只改变阅读底衬，`filterMode: warm` 只改变图片显示效果。
- 清晰度保存为 `0 / 40 / 100`。旧滑块数值取最近档位，等距取低档；仅在缺少新字段时将旧 `clarityMode: mild` 转为 40，保存时移除旧字段。
- `transitionEnabled` 默认开启，控制触屏跟手过渡；关闭时拖动期间保持画面，松手后播放所选常规翻页动画。按钮和键盘始终使用所选翻页动画。
- 输入关键词即筛选，清空即取消该筛选。关键词仅在内存中生效。收藏列数上限为 2–5，面板宽度受视口限制，空间不足时网格自动减少列数。横屏低高度窗口优先并排显示两组设置，内容区允许滚动。
- 普通收藏卡片仅用于跳转。管理模式下改为独立的移除操作。删除成功后把被删项和位置压入内存栈，8 秒内可逆序撤销。恢复时通过存储队列读取最新列表并按身份去重，不覆盖后续添加或修改。
- `content.js` 按变动字段刷新相关服务；收藏内容相同时复用 DOM，列数变化仅更新布局。
- 路由桥对 history、popstate、hashchange、Navigation API 的通知去重。阅读器按文章路径判断是否重建；离页、关闭和 BFCache 恢复均由生命周期代码处理。

空间图文收藏链接由 `Shared.getFavoriteLink()` 生成，形如 `https://space.bilibili.com/<uid>/upload/opus`。进入页面后立即安排检查，标签或正文容器挂载时由 MutationObserver 唤醒同一个定时器。正文容器存在且同组包含“全部图文 / 专栏 / 动态”时，尝试点击可见、可用的“专栏”。最多点击 3 次，间隔至少 800 ms，同一个标签连续选中 1.2 秒后停止检查。用户手动选择、离开页面或等待满 15 秒时清理监听和定时器。同一 UID 仅更改查询参数或锚点时保留手动选择。

## 阅读与图片约束

`currentIndex` 是请求的第一张图片下标，`displayedIndex` 是已经提交的图片组。目标组解码完成后才替换画面；`pageFlipToken` 阻止旧请求覆盖新请求，失败保留当前页。

`commitImages()` 完成换图、入场动画、页码和缩略图更新，再安排预加载和相邻页预览。普通动画在换页时调用阅读器提供的提交回调，阅读器校验请求是否仍有效。

- 新偏好默认 `adaptive`，由 `effectiveViewMode` 将小于 768 CSS px 的视口映射为单图，其他宽度映射为双图。跨越断点时从当前组首图重新排版，正在截图则延至取消选区。前台渲染和手势预览使用相同模式。已有 `single` 单图、`double` 尽量双图、`auto` 宽图单独成组的语义不变。
- `resumePage` 仅在成功提交画面后更新。同一实例重新打开按图片 URL 优先、下标兜底恢复组首图。进度不写入持久存储，换篇销毁实例时清空。
- 首屏等待 300 ms 后显示加载提示，超过 8 秒或首图失败后提供重试。重试会释放当前组未完成的加载并开始新一代渲染。首屏成功前禁用截图，关闭时清理加载提示和计时器。
- 工具栏隐藏时同时设置 `inert` 和禁用指针事件，鼠标移动、Tab 和触屏中部点击均可唤醒。方向键直接调用翻页逻辑。
- 工具栏和标题悬浮，图片根据整个视口等比适配。翻页工具栏靠右下角，右上角操作按钮竖排。缩略图按钮的悬停提示和无障碍描述包含当前页码范围。胶片与网格共用同一个对话框、页码输入框、可见区域观察器和缩略图释放流程。
- `sharp` 使用原图 URL；`smooth` 可保留 B 站缩放后缀。缩放和截图继续使用可用的原始像素，避免仅放大低清预览。
- 图片采集按资源路径排除 `/bfs/face/` 头像，覆盖正文 DOM、相册状态和缩略图回退；不依赖头像容器或图片尺寸，避免署名头像混入漫画及误删漫画小图。
- 当前组与相邻预览共用无副作用的 `getImageDisplayLayout()`。只有当前组更新缩放基准，预览不能改变当前页的缩放和平移。
- 图片布局在静止时控制在视口附近，几何缓存用于拖拽边界；触摸移动不反复读取布局。
- 文章从第一页起按顺序后台解码。翻页后从第一个未完成的页面继续，失败的图片在下一次后台加载时可重试。图片列表变化时重新计算进度。
- 关闭阅读覆盖层时取消未完成的加载，已解码的图片可在同一文章内复用。离开文章时释放整篇缓存。载入旧偏好时忽略以前的预加载数量和内存策略。
- 触屏使用文章缓存准备前后相邻组的预览。相同 URL 的显示节点按需克隆，供同一画面或相邻预览同时显示。

## 手势与过渡

`reader-touch.js` 分流点击、双击、双指缩放；`ReaderSwipe` 管理单指翻页。图片变换留在内层容器，外层舞台仅修改 transform 和 opacity。

实际拖动距离与待绘制偏移都保存在当前 `gesture` 中；松手判定由 `end()` 一次性消费，`finishTurn()` 负责等候邻页并选择常规翻页或跟手动画收尾，过期请求通过代次和动画标识忽略。

- 约 10 CSS px 后锁定手势方向；纵向操作不翻页。放大时先平移图片，到边缘继续拖动的溢出距离才用于翻页。
- 拖动前 24 CSS px 为无视觉变化区域，超过后扣除该距离再驱动画面，避免起步跳动。松手达到固定 80 CSS px，或至少 32px 且最近 100ms 速度达到 0.5px/ms，即可翻页；快速反向移动取消。手机和平板使用同一距离。
- 平行保持页面与手指等距移动；淡入和平滑采用固定 240px 过渡行程。120px 中点两页均透明，显示所选阅读背景。平滑附加 48px 位移与 5% 缩放。
- 按钮和键盘翻页时，平滑和淡入用 140ms 淡出、210ms 淡入。连续翻页会撤销旧的换图回调，等待解码时恢复当前画面，下一次过渡从实际透明度和变换开始。
- 跟手松开后，按剩余距离与速度调整时长。平行收尾和边界回弹为 80–220ms，平滑和淡入的单阶段收尾为 80–210ms。跨中点时两页使用同步的 Web Animations 关键帧，保留 17ms 纯背景。减少动态效果时即时完成。
- 跟手过渡关闭时，相邻组只提前准备图片。松手后将准备好的组交给常规渲染动画，平行动画在实际翻页时创建舞台。双页内 URL 重复时在实际提交前克隆第二个节点。减少动态效果或已经到达目标位置时直接收尾。
- 动画中的再次触摸从实际画面继续，双指或额外触点取消翻页，剩余触点全部抬起后才允许新手势。单指手势仅接受一次结束事件，重复结束/剩余移动不能再次翻页；长拖只在抬手时提交一个相邻组。
- 缺页时等待解码，失败回弹并允许重试。取消、改设置、旋转、窗口变化和关闭均清理计时器、帧回调和预览节点。异步回调只提交当前代次。
- 同帧移动合并到一次 requestAnimationFrame。相邻组已就绪或正在准备时复用现有任务，静止后恢复后台预加载。

## 清晰度、截图与缩略图

清晰度通过每个阅读器独立的 SVG 卷积滤镜锐化文字和线条，不使用 AI 模型、不改变图片尺寸。显示滤镜与清晰度可以组合；截图仅应用清晰度，排除暖色/灰度等显示滤镜。导出开始时克隆清晰度滤镜，避免异步输出受中途设置变化影响，完成或取消均释放克隆。

截图的“全图”只扩展选区，复制/下载分别输出；取消、关闭或失败须清理临时画布与任务。复制失败保持选区，不自动下载。

截图模式在进入时记录图片位置。调整窗口后按图片边界重新计算选区，取消拖动时恢复拖动前的选区。尺寸预览和 PNG 画布共用 `getOutputSize()`，只解码与选区相交的图片。阅读器按钮禁用文本选择，页码、关键词和导入导出文本框保留原生选择行为。

缩略图使用原生对话框，按可见区域加载预览并标记当前组。每次打开时更新总页数和网格的 `dir`，按阅读方向排列并定位当前页。胶片滚轮和左右方向键跟随该方向，DOM 顺序和图片索引始终按页码递增。关闭时释放预览节点和观察器。

## 构建与验证

以下命令从仓库根目录运行。无依赖检查包含源码/测试语法、manifest 资源、userscript 源码一致性及全部 Node 单元测试：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File BiliPocketReader/build-userscript.ps1
node scripts/verify-js.cjs
```

仅运行阅读器单元测试：

```powershell
node --test BiliPocketReader/tests/*.test.js
```

浏览器测试需要可解析的 Playwright（可通过 `NODE_PATH` 指向已有依赖），默认使用其 Chromium；`BPR_BROWSER_PATH` 可指定系统 Edge/Chrome。

```powershell
$env:BPR_BROWSER_PATH = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
foreach ($suite in @('reader', 'clarity', 'swipe', 'original-layout', 'thumbnails', 'experience', 'space-opus')) {
    node "BiliPocketReader/tests/browser/$suite.browser.cjs"
    if ($LASTEXITCODE -ne 0) { throw "$suite failed" }
}
```

| 测试 | 覆盖重点 |
| --- | --- |
| `content-modules.test.js` | URL/DOM 适配、动态过滤、收藏、分页和图片布局计算 |
| `storage-service.test.js`、`storage-concurrency.test.js` | 数据归一化、导入导出、并发保存、失败恢复与通知去重 |
| `reader-settings.test.js` | 全部设置选项/合法值、旧数据迁移、保存及控件事件 |
| `reader-lifecycle.test.js` | 路由/关闭/BFCache、按需刷新、截图输出与取消 |
| `render-pipeline.test.js` | 解码竞态、加载失败、预加载队列、缓存释放和几何缓存 |
| `reader-swipe.test.js` | 固定阈值、快速甩动、方向锁定、帧合并、中点与取消 |
| `browser/reader.browser.cjs` | 完整入口、设置布局/输入、缓存、截图、DOM/监听器清理、增量过滤 |
| `browser/clarity.browser.cjs` | 扩展和脚本版的实际 PNG 像素、设置交互及导出期间强度快照 |
| `browser/swipe.browser.cjs` | 两种发布格式、手机/平板触摸、背景像素、开关、解码失败与关闭清理 |
| `browser/original-layout.browser.cjs` | 2400×16000 原图、旋转布局、缩放和控件可点击性 |
| `browser/thumbnails.browser.cjs` | 桌面/触屏预览、懒加载、焦点、跳转失败和资源释放 |
| `browser/experience.browser.cjs` | 扩展和脚本版完整入口、首屏重试、隐藏控件、同篇续读、屏幕适配、收藏管理与撤销、横屏工具箱 |
| `browser/space-opus.browser.cjs` | 扩展和脚本版的延迟加载、隐藏和无关标签组、触屏和键盘手动选择、跨空间切换与离页取消 |

浏览器准备逻辑集中在 `tests/browser/helpers.cjs`：浏览器启动、临时截图目录、存储模拟和按 manifest 加载源码。脚本版只模拟 GM，让生成产物自己的存储适配实际运行；完整入口用例加载 `content.js`，其余用例直接创建阅读器。

各浏览器套件拦截全部网络请求，使用本地生成的图片；截图输出到系统临时目录。测试不会写入用户浏览器配置，不代表真实 B 站 DOM、扩展隔离世界或手机帧率/发热已验证。

维护测试时，合法值/选项遍历放单元测试，浏览器测试聚焦真实布局、输入、像素及资源生命周期。删除用例前确认相同行为已有覆盖，保留失败、取消、关闭和旧数据兼容路径。兼容迁移代码仍服务已保存的数据，不因旧 UI 被删除而移除。
