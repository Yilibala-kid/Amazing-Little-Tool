using System.ComponentModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using LoopScroller.Scrolling;

namespace LoopScroller;

public partial class MainWindow : Window
{
    public const double DefaultSpeed = 20;
    public const double DefaultZoom = 100;
    private readonly bool _fullscreenOnOpen;
    private readonly DispatcherTimer _resizeTimer;
    private Point? _dragPosition;
    private Point _dragOrigin;
    private bool _didDrag;
    private TimeSpan? _lastRenderingTime;
    private bool _renderingSubscribed;
    private bool _closed;
    private bool _isPlaying = true;
    private bool _isFullscreen;
    private (WindowStyle Style, ResizeMode Resize, WindowState State, bool Topmost) _savedWindow;
    private bool CanAnimate => !_closed && !_widgetCollapsed && _isPlaying && !IsBlockingLoad && !_editingPdfPages && !_dragPosition.HasValue && !Surface.IsSeeking &&
        _playlist.Count > 0 && PlayerPage.Visibility == Visibility.Visible && WindowState != WindowState.Minimized;

    public MainWindow() : this(standardWindow: false) { }

    internal MainWindow(bool standardWindow)
    {
        InitializeComponent();

        _fullscreenOnOpen = !standardWindow;
        if (standardWindow)
        {
            // Use the player directly as the window content, without the widget footer or edge tab.
            WidgetFrame.Children.Remove(RootGrid);
            Content = RootGrid;
        }

        _resizeTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(180) };
        _resizeTimer.Tick += async (_, _) => await RebuildLoopAsync();

        Surface.RenderFailed += ShowRenderError;
        Surface.SeekStateChanged += UpdateRenderingSubscription;
        Surface.OffsetChanged += UpdatePlaylistPlayback;
        StateChanged += (_, _) => UpdateRenderingSubscription();
        Deactivated += (_, _) => EndDrag();
    }

    private void ShowPlayer()
    {
        StartPage.Visibility = Visibility.Collapsed;
        PlayerPage.Visibility = Visibility.Visible;
        _isPlaying = true;
        PlayPauseButton.Content = "暂停";
        _lastRenderingTime = null;
        HideControls();
    }

    private void ShowStartPage()
    {
        CancelPending();
        LoadingOverlay.Visibility = Visibility.Collapsed;
        ExitFullscreen();
        PlayerPage.Visibility = Visibility.Collapsed;
        StartPage.Visibility = Visibility.Visible;
        _isPlaying = false;
        HideControls();
        Surface.Clear();
        _playlist = [];
        RefreshPlaylist();
        PlayerStatusText.Visibility = Visibility.Collapsed;
        UpdateRenderingSubscription();
    }

    private void UpdateRenderingSubscription()
    {
        bool needed = CanAnimate;
        if (needed == _renderingSubscribed) return;
        if (needed) CompositionTarget.Rendering += CompositionTarget_Rendering;
        else CompositionTarget.Rendering -= CompositionTarget_Rendering;
        _renderingSubscribed = needed;
        _lastRenderingTime = null;
    }

    private void CompositionTarget_Rendering(object? sender, EventArgs e)
    {
        if (e is not RenderingEventArgs renderingArgs)
        {
            return;
        }

        if (_lastRenderingTime is null)
        {
            _lastRenderingTime = renderingArgs.RenderingTime;
            return;
        }

        var elapsed = (renderingArgs.RenderingTime - _lastRenderingTime.Value).TotalSeconds;
        _lastRenderingTime = renderingArgs.RenderingTime;

        if (!CanAnimate || Surface.CycleHeight <= 0) return;

        elapsed = Math.Min(elapsed, 0.1);
        _ = Surface.SeekAsync(LoopMath.Advance(Surface.Offset, SpeedSlider.Value, elapsed, Surface.CycleHeight));
    }

    private void Window_PreviewMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (PlayerPage.Visibility != Visibility.Visible) return;
        if (e.OriginalSource is DependencyObject source && PlaylistPanel.IsAncestorOf(source)) return;

        // Handle at the window so a focused slider cannot change speed/zoom on wheel input.
        e.Handled = true;
        if (IsBlockingLoad || Surface.CycleHeight <= 0) return;
        if (_dragPosition.HasValue) _didDrag = true;

        // One standard notch (120 delta) moves 120 DIPs; high-resolution deltas stay proportional.
        // Positive wheel delta goes backward. Keep the playing state, speed and frame clock intact.
        _ = Surface.SeekAsync(Surface.TargetOffset - e.Delta);
    }

    private void ScrollViewport_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (IsBlockingLoad || Surface.CycleHeight <= 0) return;
        BeginDrag(e.GetPosition(ScrollViewport));
        e.Handled = true;
    }

    private void BeginDrag(Point position)
    {
        if (!ScrollViewport.CaptureMouse()) return;
        _dragPosition = position;
        _dragOrigin = position;
        _didDrag = false;
        UpdateRenderingSubscription();
    }

    private void ScrollViewport_MouseMove(object sender, MouseEventArgs e)
    {
        if (!_dragPosition.HasValue) return;
        if (e.LeftButton != MouseButtonState.Pressed) { EndDrag(); return; }
        ContinueDrag(e.GetPosition(ScrollViewport));
        e.Handled = true;
    }

    private void ContinueDrag(Point position)
    {
        if (_dragPosition is not { } previous) return;
        if (!_didDrag)
        {
            if (Math.Abs(position.X - _dragOrigin.X) < SystemParameters.MinimumHorizontalDragDistance &&
                Math.Abs(position.Y - _dragOrigin.Y) < SystemParameters.MinimumVerticalDragDistance) return;
            _didDrag = true;
        }
        _dragPosition = position;
        bool canPan = ZoomSlider.Value > DefaultZoom && Surface.CanPanHorizontally;
        ScrollViewport.Cursor = canPan ? Cursors.SizeAll : Cursors.SizeNS;
        if (canPan && position.X != previous.X)
            Surface.PanHorizontally(position.X - previous.X);
        if (position.Y != previous.Y)
            _ = Surface.SeekAsync(Surface.TargetOffset - (position.Y - previous.Y));
    }

    private void ScrollViewport_MouseLeftButtonUp(object sender, MouseButtonEventArgs e)
    {
        if (!_dragPosition.HasValue) return;
        FinishPointerGesture(e.GetPosition(ScrollViewport));
        e.Handled = true;
    }

    private void FinishPointerGesture(Point position)
    {
        if (!_dragPosition.HasValue) return;
        ContinueDrag(position);
        bool clicked = !_didDrag;
        EndDrag();
        if (clicked) SetControlsVisible(ControlOverlay.Opacity == 0);
    }

    private void ScrollViewport_LostMouseCapture(object sender, MouseEventArgs e) => EndDrag();

    private void EndDrag()
    {
        if (!_dragPosition.HasValue) return;
        _dragPosition = null;
        ScrollViewport.Cursor = null;
        if (ScrollViewport.IsMouseCaptured) ScrollViewport.ReleaseMouseCapture();
        UpdateRenderingSubscription();
    }

    private void ShowRenderError(Exception exception) => ShowError($"文件内容无法显示：{exception.Message}");

    private void PlayPause_Click(object sender, RoutedEventArgs e) => TogglePlayPause();

    private void TogglePlayPause()
    {
        if (_playlist.Count == 0) return;
        _isPlaying = !_isPlaying;
        PlayPauseButton.Content = _isPlaying ? "暂停" : "继续";
        _lastRenderingTime = null;
        UpdateRenderingSubscription();
        ShowControls();
    }

    private void ZoomSlider_ValueChanged(object sender, RoutedPropertyChangedEventArgs<double> e)
    {
        if (IsLoaded) ScheduleRebuild();
    }

    private void PlaybackValue_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ClickCount != 2) return;
        if (sender == SpeedText) SpeedSlider.Value = DefaultSpeed;
        else ZoomSlider.Value = DefaultZoom;
        e.Handled = true;
    }

    private void Window_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (PlaylistPanel.IsKeyboardFocusWithin && e.Key is Key.Up or Key.Down or Key.Home or Key.End or Key.Delete or Key.Enter)
            return;
        switch (e.Key)
        {
            case Key.Escape when PlaylistPanel.Visibility == Visibility.Visible:
                PlaylistPanel.Visibility = Visibility.Collapsed;
                break;
            case Key.Escape when IsLoading && _backgroundLoad:
                CancelAppend_Click(sender, e);
                break;
            case Key.Escape when IsLoading || PlayerPage.Visibility == Visibility.Visible:
                ShowStartPage();
                break;
            case Key.O when (Keyboard.Modifiers & ModifierKeys.Control) != 0:
                OpenFile_Click(sender, e);
                break;
            case var _ when PlayerPage.Visibility != Visibility.Visible:
                return;
            case Key.Space:
                TogglePlayPause();
                break;
            case Key.Up or Key.Down:
                AdjustSlider(SpeedSlider, e.Key == Key.Up ? 10 : -10);
                break;
            case Key.Add:
            case Key.OemPlus:
                AdjustSlider(ZoomSlider, 10);
                break;
            case Key.Subtract:
            case Key.OemMinus:
                AdjustSlider(ZoomSlider, -10);
                break;
            case Key.F11:
                ExitFullscreen_Click(sender, e);
                break;
            default:
                return;
        }
        e.Handled = true;
    }

    private static void AdjustSlider(Slider slider, double delta) =>
        slider.Value = Math.Clamp(slider.Value + delta, slider.Minimum, slider.Maximum);

    private void EnterFullscreen()
    {
        if (_isFullscreen) return;

        _savedWindow = (WindowStyle, ResizeMode, WindowState, Topmost);

        WindowState = WindowState.Normal;
        WindowStyle = WindowStyle.None;
        ResizeMode = ResizeMode.NoResize;
        _isFullscreen = true;
        UpdateWidgetLayout();
        Topmost = false;
        WindowState = WindowState.Maximized;
        if (_desktopWidget) Activate();
        FullscreenButton.Content = "退出全屏";
    }

    private void ExitFullscreen()
    {
        if (!_isFullscreen) return;

        Topmost = _savedWindow.Topmost;
        WindowState = WindowState.Normal;
        WindowStyle = _savedWindow.Style;
        ResizeMode = _savedWindow.Resize;
        WindowState = _savedWindow.State;
        _isFullscreen = false;
        FullscreenButton.Content = "进入全屏";
        UpdateWidgetLayout();
    }

    private void ExitFullscreen_Click(object sender, RoutedEventArgs e)
    {
        if (_isFullscreen) ExitFullscreen(); else EnterFullscreen();
        ShowControls();
    }

    private void ShowControls() => SetControlsVisible(true);
    private void HideControls() => SetControlsVisible(false);

    private void SetControlsVisible(bool visible)
    {
        ControlOverlay.Opacity = visible ? 1 : 0;
        ControlOverlay.IsHitTestVisible = visible;
        ControlOverlay.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        PlayerTitle.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        if (!visible) PlaylistPanel.Visibility = Visibility.Collapsed;
    }

    private void Window_SizeChanged(object sender, SizeChangedEventArgs e)
    {
        UpdatePlaylistPlacement();
        ScheduleRebuild();
    }

    private void PlayerPage_SizeChanged(object sender, SizeChangedEventArgs e)
    {
        bool compact = e.NewSize.Width < 1040;
        Grid.SetColumnSpan(PlaybackActions, compact ? 2 : 1);
        Grid.SetRow(PlaybackAdjustments, compact ? 1 : 0);
        Grid.SetColumn(PlaybackAdjustments, compact ? 0 : 1);
        Grid.SetColumnSpan(PlaybackAdjustments, compact ? 3 : 1);
        PlaybackAdjustments.Margin = compact ? new Thickness(0, 10, 0, 0) : new Thickness(16, 0, 4, 0);
        PlaybackAdjustments.Padding = compact ? new Thickness(0, 8, 0, 0) : new Thickness(16, 0, 0, 0);
        PlaybackAdjustments.BorderThickness = compact ? new Thickness(0, 1, 0, 0) : new Thickness(1, 0, 0, 0);
    }

    private void Window_PreviewDragOver(object sender, DragEventArgs e)
    {
        if (!e.Data.GetDataPresent(DataFormats.FileDrop)) return;
        e.Effects = e.Data.GetDataPresent(DataFormats.FileDrop)
            ? DragDropEffects.Copy
            : DragDropEffects.None;
        e.Handled = true;
    }

    private void Window_PreviewDrop(object sender, DragEventArgs e)
    {
        if (e.Data.GetData(DataFormats.FileDrop) is string[] { Length: > 0 } files)
        {
            if (_desktopWidget) ExpandWidget();
            _ = OpenDroppedFilesAsync(files);
            e.Handled = true;
        }
    }

    private void ShowError(string message)
    {
        ShowStartPage();
        StartStatusText.Text = message;
    }

    private static string GetFriendlyMessage(Exception exception) => exception switch
    {
        NotSupportedException => exception.Message,
        UnauthorizedAccessException => "没有权限读取这个文件。",
        FileNotFoundException => "找不到指定的文件。",
        IOException => $"文件当前无法读取：{exception.Message}",
        InvalidDataException => exception.Message,
        _ => $"文件无法打开：{exception.Message}"
    };

    private void Window_Closing(object? sender, CancelEventArgs e)
    {
        DisposeDesktopWidget();
        _closed = true;
        CancelPending();
        Surface.Clear();
        UpdateRenderingSubscription();
    }
}
