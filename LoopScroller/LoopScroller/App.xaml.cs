using System.Windows;
using System.Windows.Threading;
using LoopScroller.Desktop;
using Microsoft.Win32;

namespace LoopScroller;

public partial class App : Application
{
    private WidgetInstance? _instance;
    internal bool StartDesktopWidget { get; init; } = true;

#if STANDARD_WINDOW
    private const string InstanceName = "LoopScroller.Windowed";
    private static MainWindow CreateMainWindow(string[] args) => new(standardWindow: true);
#else
    private const string InstanceName = "LoopScroller.Widget";
    private static MainWindow CreateMainWindow(string[] args)
    {
        var window = new MainWindow();
        var executable = Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "LoopScroller.exe");
        window.EnableDesktopWidget(new StartupRegistration(Registry.CurrentUser, executable), expanded: !args.Contains("--startup"));
        return window;
    }
#endif

    protected override async void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        if (!StartDesktopWidget) return;

        if (e.Args.FirstOrDefault() == Loaders.PowerPointWorker.Switch)
        {
            Shutdown(Loaders.PowerPointWorker.Run(e.Args));
            return;
        }

        _instance = new WidgetInstance(InstanceName);
        if (!_instance.IsFirst)
        {
            try { await _instance.ForwardAsync(e.Args); }
            catch (Exception ex) when (ex is IOException or OperationCanceledException or TimeoutException)
            {
                MessageBox.Show("LoopScroller 已在运行，但暂时未能响应。请稍后重试。", "LoopScroller");
            }
            Shutdown();
            return;
        }

        var window = CreateMainWindow(e.Args);
        MainWindow = window;
        window.Show();
        _ = _instance.ListenAsync(args => { _ = HandleLaunchAsync(window, args); });
        await HandleLaunchAsync(window, e.Args);
    }

    private static async Task HandleLaunchAsync(MainWindow window, string[] args)
    {
#if STANDARD_WINDOW
        if (window.WindowState == WindowState.Minimized) SystemCommands.RestoreWindow(window);
        window.Activate();
#else
        if (args.Contains("--startup")) return;
        window.ExpandWidget();
#endif
        var paths = args.Where(arg => !arg.StartsWith("--", StringComparison.Ordinal)).ToArray();
        if (paths.Length > 0)
        {
            // First show must finish layout before preparing document visuals.
            await Dispatcher.Yield(DispatcherPriority.Loaded);
            await window.OpenFilesAsync(paths);
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _instance?.Dispose();
        base.OnExit(e);
    }
}
