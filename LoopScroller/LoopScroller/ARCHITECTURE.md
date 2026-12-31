# 播放结构

文件 → 加载器 → 内容数据 → 渲染源 → 分块缓存 → 循环滚动

- `IContentLoader` 声明格式名称、扩展名和读取方法。静态 `ContentLoaderFactory` 从同一份声明生成选择框、首页格式按钮和加载分派，`ContentFormat` 同时携带按钮名称与对应文件筛选字符串，避免界面另行维护扩展名及窗口持有无状态工厂实例。新增格式无需修改窗口里的筛选字符串。
- `ContentFile` 统一图片、TXT 和 PDF 的有界字节读取，在同一个文件句柄上检查大小并读取完整快照，支持取消；各加载器保留自己的格式检查和限制文案。
- `DisplayDocument` 保存内容快照。PDF 保留原始字节，避免缩放时重新读取用户文件，也不预先展开整本文档的页面图片。
- `IRenderSource` 只负责内容高度、阅读位置边界和局部画面。`WpfRenderSource` 处理图片/TXT/DOCX，`PdfRenderSource` 处理 PDF。渲染源由后台工作线程创建、使用和释放。
- `RenderedDocument` 统一负责循环分割线、256 物理像素分块、DPI、阅读位置恢复、预加载和 96 MiB 图片缓存。逐块绘制无需按文件格式分支。
- `SequenceRenderSource` 将各文件的渲染源按顺序串接，统一阅读位置边界和文件分割线。局部绘制先通过二分查找定位文件，仅遍历与当前区域相交的文件；单文件直接使用原渲染源。
- `LoopSurface` 负责复用并平移可见分块；`MainWindow.xaml.cs` 管理播放、鼠标拖动、快捷键、全屏和控制栏；`MainWindow.Content.cs` 集中管理文件选择、打开/追加、重排和取消请求。保留轻量窗口事件处理，避免为界面状态另建一套同步模型。
- `MainWindow.Playlist.cs` 管理本次播放的列表面板、排序/删除/跳转。`PlaylistEntry` 用稳定 ID 区分同一路径的重复条目；更改 PDF 范围时保留该 ID，以便映射阅读位置和选中项。`SequenceRenderSource` 保留文件起点和段落索引；列表编辑按条目身份及文件内阅读位置恢复，沿用候选排版完成后再切换的事务流程。
- `PdfPageSelection` 解析并保存只读、升序且去重的原始页面索引；`DisplayPdf.Selection` 为 null 时播放全部页。`PdfRenderSource` 只为所选页建立布局边界，绘制时映射回 PDF 原始页面，原始字节快照不变。`MainWindow.PdfPages.cs` 和 `PdfPageRangeWindow` 仅为源路径为 PDF 的条目提供范围设置；PPT 转换后的 PDF 不显示入口。修改范围使用候选排版事务，按原始页码及页内位置恢复，旧范围在取消或失败时继续使用。
- 播放列表 `_playlist` 是窗口内唯一提交后的内容状态，文档集合只在排版请求时从条目生成快照，不再维护需要同步的第二份集合。
- 打开和追加共用 `LoadFilesAsync`；排序、删除和页范围修改共用 `ApplyPlaylistAsync`。二者统一交给 `RunContentUpdateAsync` 管理取消、界面禁用、错误显示、预览回滚与收尾，只有当前请求能更新这些状态。打开、追加和缩放重排仍共用 `RenderAndShowAsync`，预热完成后按最新阅读位置切换画面。失败或取消的候选渲染源在同一处释放。
- `RenderLayout` 保存宽度、缩放和 DPI。准备期间若设置改变，则丢弃旧候选并按最新设置重新准备，防止加载结束后的画面与滑条显示不一致。
- `RenderedDocument.Append.cs` 管理增量追加事务：在原工作线程只创建新增文件的渲染源，预热当前目标后一次提交；已有文件源直接接入扁平序列，内部冻结图片保持原对象，仅使首尾重叠分块失效。设置变化时回到完整准备路径。
- 窗口直接从滑条读取速度和缩放，文字提示使用 WPF 绑定，不再保存重复数值；文本视觉树以 `Border` 包裹段落面板，`WpfRenderSource` 从该面板提取阅读位置边界。
- `PdfNative` 隔离 PDFium 原生接口。PDF 文档、页面和位图均有明确释放位置，原生调用共用一把锁以符合 PDFium 的线程要求。
- `PptContentLoader` 支持 PPT/PPTX，`PowerPointConverter` 检测本机 PowerPoint、创建独立临时源文件快照并启动同一 EXE 的 `--convert-ppt` 后台模式。`PowerPointWorker` 在 STA 启动线程上以只读方式打开副本，禁用宏，导出静态 PDF（不含隐藏页），然后关闭副本并释放 COM 对象。结果复用 `DisplayPdf`，不增加渲染分支。
- PPT 转换有 2 分钟等待上限，取消时先请求正常清理，必要时只结束转换辅助进程，不强制结束可能承载用户文稿的 PowerPoint。辅助进程监测父进程退出，防止播放器退出后继续无限等待。请求目录在读取 PDF 快照后清理；Office 仍占用文件时允许清理失败。

## 生命周期

界面参考 LabelMinusinWPF 的 Material 风格，默认使用中性深灰与 RoyalBlue。`App.xaml` 只加载资源字典，`Themes/Controls.xaml` 集中定义颜色、图标、按钮、开机启动开关和收起入口模板；窗口仅保留页面布局、数据绑定及本窗口的列表转换器。图标为 WPF 矢量，播放/暂停和全屏图标直接跟随现有按钮内容状态。

桌面入口由 `App` 启用 `MainWindow.DesktopWidget.cs`，直接创建 `MainWindow` 的现有测试仍使用普通窗口模式。手动启动默认展开，`--startup` 启动默认收起。展开/收起共用 `SetWidgetExpanded`，侧边入口、全屏隐藏的底部操作栏和窗口尺寸由 `UpdateWidgetLayout` 统一更新。隐藏的内容框保持展开尺寸，保证加载时收起不会以侧边按钮宽度重新排版。`CanAnimate` 排除收起状态，恢复时检查排版尺寸。工作区变化后重新贴边，关闭时解除系统事件及窗口消息挂钩。

`DesktopWindowLayer` 使用 tool window 扩展样式和 `ShowInTaskbar=false` 隐藏任务切换入口。只有桌面模式才在 `WM_WINDOWPOSCHANGING` 将提升请求改为 `HWND_BOTTOM`。全屏时解除置底，通过 `WM_GETMINMAXINFO` 按当前显示器的物理像素范围最大化（覆盖任务栏工作区以外的区域），并用 `ITaskbarList2.MarkFullscreenWindow` 通知 Explorer；全屏窗口激活时任务栏自动让到后方。退出全屏取消标记并恢复置底，不直接隐藏或修改系统任务栏设置。依据：[窗口尺寸消息](https://learn.microsoft.com/en-us/windows/win32/winmsg/wm-getminmaxinfo)、[全屏标记](https://learn.microsoft.com/en-us/windows/win32/api/shobjidl_core/nf-shobjidl_core-itaskbarlist2-markfullscreenwindow)。

`StartupRegistration` 使用 HKCU 的 Run 项，以带引号的 EXE 路径和 `--startup` 登录启动，不需要管理员权限。独立偏好值记住禁用设置；启用时更新移动后的路径，已移除的启动项不会自动恢复。失败时开关显示提示并可重试。`WidgetInstance` 使用当前会话命名互斥锁去重，通过限当前用户访问的命名管道转交再次启动和文件参数。PowerPoint 后台转换分支在这些逻辑之前执行。

播放器根据可用宽度切换底栏：低于 1040 DIP 时操作按钮位于第一行、速度和缩放均分第二行；宽屏使用单行并让滑条伸缩。全屏收起 `WidgetFooter`，退出后恢复。

`MainWindow.Playlist.Presentation.cs` 将列表定位到右下角，按底栏实际高度（包含窄窗口两行排版）留出 12 DIP 间距，并根据剩余窗口高度与 600 DIP 上限约束面板。列表保留有限视口和虚拟化，短列表按内容收缩。`LoopSurface.OffsetChanged` 在已显示的位置更新后通知窗口，窗口通过文件锚点取得稳定条目 ID，绑定到每行的播放标记；当前播放与用户选中项分别呈现，虚拟化重新生成的行也能绑定正确状态。

`MainWindow.Playlist.Drag.cs` 管理列表拖动会话：使用稳定条目 ID 校验本窗口拖动数据，按可见行中点计算插入间隙，覆盖层绘制预览和插入线。虚拟列表使用像素滚动，16ms 定时器按边缘距离及实际时间增量滚动；拖出视口停止滚动，Esc、隐藏面板、换内容和关闭清理会话。松手只预览列表顺序，内容和正式列表仍通过候选排版事务一起提交；失败、取消或新请求到来时还原预览，旧请求不能覆盖新列表。

文件加载（打开或追加）与缩放重排各有一个取消请求。开始新加载时取消旧加载及重排；加载状态直接由当前请求是否存在得出，不额外保存一个布尔值。请求由创建者释放，仅当前请求可以提交内容或更新加载界面。

加载时保留旧渲染源，候选内容读取、排版及首屏预热完成后才切换。追加失败保留原内容，打开失败返回首页。重排期间原画面继续显示，完成后按最新阅读位置替换；被取消的结果不能覆盖新文件。

自动播放是否可运行共用 `CanAnimate` 条件，覆盖播放/暂停、加载、拖动、首页、最小化和关闭状态；订阅逐帧事件与帧处理使用同一条件。鼠标拖动只暂时阻止自动前进，不改动播放/暂停状态。

打开新文件属于阻塞加载，追加和列表编辑属于后台加载：后者只显示角落提示，保持旧画面播放及交互。操作类型由当前加载请求的 `_backgroundLoad` 模式标记区分，取消后台更新只取消该请求；返回首页或打开新文件仍取消全部候选工作。

滚轮、拖动和自动前进通过 `LoopSurface.SeekAsync` 请求位置：新请求取消旧请求，目标视口的完整分块以高于普通预加载的优先级在渲染线程准备，缓存命中时同步完成，不改变播放时钟；缓存未命中时保留当前画面并让出输入线程。`TargetOffset` 独立于已显示的 `Offset`，连续输入按最新目标累积，避免画面尚未追上时丢失位移。未完成目标准备期间暂停自动前进，准备完成后恢复原播放状态。窗口重排和追加切换同样按最新目标捕获阅读位置，并确认该位置所需分块已经准备好。

增量追加提交时递增渲染版本，旧版本预加载结果不能写回缓存。渲染每个分块时捕获完整源快照，防止追加提交改变正在绘制的循环高度。未提交追加由工作线程登记并拥有，取消后在该线程释放；即使窗口在 UI 续体运行前关闭，线程退出时也能清理所有未提交 PDF/图形资源。关闭只释放当前扁平序列一次，避免旧文件源被重复释放。

内容区按下时记录起点并捕获鼠标，位移超过系统阈值才开始拖动；释放时只有未拖动、未滚轮且未失去捕获的手势切换控制栏。控制栏不再自动隐藏，按钮及列表事件不经过内容拖动区域。关闭或换内容会同时取消拖动、预加载和候选渲染工作。

关闭渲染文档会取消预加载并清空分块缓存。工作线程先释放当前及未提交的渲染源，再关闭 Dispatcher，使 WPF 图形上下文仍有效时完成 VisualBrush 的解绑；`finally` 仅作幂等兜底。避免线程关闭后操作图形对象而重新创建无法正常回收的原生资源。PDF 页面和临时位图在每次局部绘制后立即释放。

## 验证与发布

在项目根目录运行：

```powershell
dotnet run --project LoopScroller.Tests -c Release
dotnet publish LoopScroller -c Release -r win-x64 --self-contained true -o LoopScroller-Portable-Net8
```

默认回归覆盖文件读取、循环、排版、缩放、选页和窗口操作。使用 `--soak` 运行持续播放和资源检查。发布后还需用便携 EXE 打开 PDF 并检查关闭后无进程残留。只保留 `LoopScroller-Portable-Net8` 发布目录；分发时包含 `ThirdPartyNotices.txt`。
