# LoopScroller

Windows 桌面组件与循环滚动播放器。

## 目录

- `LoopScroller/`：WPF 程序源码和详细使用说明
- `LoopScroller.Tests/`：回归测试
- `LoopScroller-Portable-Net8/LoopScroller.exe` 是桌面组件版。
- `LoopScroller-Portable-Windowed-Net8/LoopScroller-Windowed.exe` 是标准窗口版。启动时居中，打开文件后在窗口内播放，按 F11 可切换全屏。可与桌面组件版同时运行。

两个版本均为 .NET 8 自包含 x64 单文件程序。分享时请保留同目录的 `ThirdPartyNotices.txt`。目标电脑无需安装 .NET、Microsoft Word 或 PDF 阅读器。

当前版本为 **1.9.4**：统一内容更新与取消流程，播放列表作为唯一内容状态来源，通用主题独立管理，精简重复代码。界面沿用深色 Material 风格，收起入口在屏幕右侧中央，显示“滚动 / 播放 / <”。首页整块“选择或拖入”面板可点击，格式按钮筛选图片、TXT、DOCX、PDF 或 PPT（兼容 .ppt/.pptx）。手动启动展开，开机启动收起，全屏覆盖完整显示器。仍为 .NET 8 自包含 x64 便携版。详细说明和验证方式见 [程序说明](LoopScroller/README.md)。

PDF 渲染组件已打包到程序中，不需要安装 PDF 阅读器。需要打开密码的 PDF 请先另存为无密码版本。

代码已统一循环绘制、缓存和格式配置，PDF 底层接口独立封装，结构见 [架构说明](LoopScroller/ARCHITECTURE.md)。

本机离屏性能对比及测试边界见 [性能验证记录](LoopScroller/PERFORMANCE.md)。
