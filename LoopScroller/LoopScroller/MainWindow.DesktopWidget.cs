using System.Windows;
using System.Windows.Threading;
using LoopScroller.Desktop;
using Microsoft.Win32;

namespace LoopScroller;

public partial class MainWindow
{
    private bool _desktopWidget;
    private bool _widgetCollapsed;
    private DesktopWindowLayer? _desktopLayer;
    private StartupRegistration? _startupRegistration;

    internal void EnableDesktopWidget(StartupRegistration? startupRegistration = null, bool expanded = true)
    {
        if (_desktopWidget) return;
        _desktopWidget = true;
        _startupRegistration = startupRegistration;
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        ShowInTaskbar = false;
        ShowActivated = false;
        WindowStartupLocation = WindowStartupLocation.Manual;
        MinWidth = MinHeight = 0;
        StartupCheckBox.IsEnabled = startupRegistration is not null;
        if (startupRegistration is not null)
        {
            try { StartupCheckBox.IsChecked = startupRegistration.Initialize(); }
            catch (Exception ex) when (IsStartupError(ex))
            {
                StartupCheckBox.IsChecked = false;
                StartupCheckBox.ToolTip = $"开机启动未设置成功，点击可重试：{ex.Message}";
            }
        }
        _desktopLayer = new DesktopWindowLayer(this);
        SystemParameters.StaticPropertyChanged += DesktopParametersChanged;
        SetWidgetExpanded(expanded);
    }

    private void DesktopParametersChanged(object? sender, System.ComponentModel.PropertyChangedEventArgs e)
    {
        if (e.PropertyName == nameof(SystemParameters.WorkArea))
            Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(UpdateWidgetLayout));
    }

    internal void ExpandWidget() => SetWidgetExpanded(true);
    internal void CollapseWidget() => SetWidgetExpanded(false);

    private void SetWidgetExpanded(bool expanded)
    {
        if (!_desktopWidget) return;
        _widgetCollapsed = !expanded;
        if (!expanded)
        {
            EndDrag();
            ExitFullscreen();
        }
        UpdateWidgetLayout();
        if (expanded && Surface.Document is { } document && document.Layout != CurrentLayout) ScheduleRebuild();
        UpdateRenderingSubscription();
    }

    private void UpdateWidgetLayout()
    {
        if (!_desktopWidget || _closed) return;
        _desktopLayer?.SetFullscreen(_isFullscreen);
        WidgetFooter.Visibility = _isFullscreen ? Visibility.Collapsed : Visibility.Visible;
        WidgetTab.Visibility = _widgetCollapsed ? Visibility.Visible : Visibility.Collapsed;
        Background = _widgetCollapsed ? WidgetTab.Background : WidgetFrame.Background;
        // Hidden keeps the expanded viewport intact while a file is still loading.
        WidgetFrame.Visibility = _widgetCollapsed ? Visibility.Hidden : Visibility.Visible;
        if (_isFullscreen)
        {
            WidgetFrame.Width = WidgetFrame.Height = double.NaN;
            return;
        }
        var workArea = SystemParameters.WorkArea;
        WindowState = WindowState.Normal;
        WidgetFrame.Width = Math.Max(1, Math.Min(800, workArea.Width - 24));
        WidgetFrame.Height = Math.Max(1, Math.Min(780, workArea.Height - 24));
        Width = _widgetCollapsed ? Math.Min(52, workArea.Width) : WidgetFrame.Width;
        Height = _widgetCollapsed ? Math.Min(96, workArea.Height) : WidgetFrame.Height;
        Left = Math.Max(workArea.Left, workArea.Right - Width - 12);
        Top = workArea.Top + (workArea.Height - Height) / 2;
    }

    private void ExpandWidget_Click(object sender, RoutedEventArgs e) => ExpandWidget();
    private void CollapseWidget_Click(object sender, RoutedEventArgs e) => CollapseWidget();
    private void ExitWidget_Click(object sender, RoutedEventArgs e) => Close();

    private void StartupCheckBox_Click(object sender, RoutedEventArgs e)
    {
        if (_startupRegistration is null) return;
        bool enabled = StartupCheckBox.IsChecked == true;
        try
        {
            _startupRegistration.SetEnabled(enabled);
            StartupCheckBox.ToolTip = enabled ? "下次登录 Windows 时自动启动并收起在右侧" : "已关闭开机启动";
        }
        catch (Exception ex) when (IsStartupError(ex))
        {
            StartupCheckBox.IsChecked = !enabled;
            MessageBox.Show(this, $"无法更新开机启动设置：{ex.Message}", "LoopScroller", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
    }

    private static bool IsStartupError(Exception ex) => ex is UnauthorizedAccessException or IOException or System.Security.SecurityException;

    private void DisposeDesktopWidget()
    {
        SystemParameters.StaticPropertyChanged -= DesktopParametersChanged;
        _desktopLayer?.Dispose();
    }
}
