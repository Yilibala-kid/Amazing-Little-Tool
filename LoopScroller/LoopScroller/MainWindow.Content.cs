using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;
using LoopScroller.Loaders;
using LoopScroller.Models;
using LoopScroller.Rendering;
using Microsoft.Win32;

namespace LoopScroller;

public partial class MainWindow
{
    private CancellationTokenSource? _loadCancellation;
    private CancellationTokenSource? _renderCancellation;
    private bool _backgroundLoad;
    private bool IsLoading => _loadCancellation is not null;
    private bool IsBlockingLoad => IsLoading && !_backgroundLoad;
    private RenderLayout CurrentLayout => new(ScrollViewport.ActualWidth,
        ZoomSlider.Value / 100d, VisualTreeHelper.GetDpi(Surface));

    public Task LoadFileAsync(string path) => string.IsNullOrWhiteSpace(path)
        ? Task.CompletedTask : OpenFilesAsync([path]);

    public Task OpenFilesAsync(IReadOnlyList<string> paths) => LoadFilesAsync(paths, append: false);

    public Task AppendFilesAsync(IReadOnlyList<string> paths) => LoadFilesAsync(paths, append: true);

    private async void OpenFile_Click(object sender, RoutedEventArgs e) => await ChooseFilesAsync(append: false);
    private async void AddFiles_Click(object sender, RoutedEventArgs e) => await ChooseFilesAsync(append: true);

    private async void OpenFormat_Click(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement { DataContext: ContentFormat format })
            await ChooseFilesAsync(append: false, filter: format.Filter);
    }

    private async Task ChooseFilesAsync(bool append, string? filter = null)
    {
        var dialog = new OpenFileDialog
        {
            Title = append ? "添加到当前内容后面（可多选）" : "选择要滚动显示的文件",
            Filter = filter ?? ContentLoaderFactory.FileFilter,
            CheckFileExists = true,
            Multiselect = true
        };
        if (dialog.ShowDialog(this) == true)
        {
            if (append) await AppendFilesAsync(dialog.FileNames);
            else await OpenFilesAsync(dialog.FileNames);
        }
    }

    private Task LoadFilesAsync(IReadOnlyList<string> paths, bool append)
    {
        if (_closed || paths.Count == 0 || (append && _playlist.Count == 0)) return Task.CompletedTask;
        return RunContentUpdateAsync(append, append ? "添加失败：" : string.Empty, async token =>
        {
            var entries = append ? _playlist.ToList() : [];
            foreach (string path in paths)
            {
                if (!File.Exists(path)) throw new FileNotFoundException();
                var loader = ContentLoaderFactory.GetLoader(path);
                string status = loader is PptContentLoader
                    ? $"正在通过 PowerPoint 转换 {Path.GetFileName(path)}…"
                    : $"正在读取 {Path.GetFileName(path)}…";
                if (append) AppendText.Text = status;
                else LoadingText.Text = status;
                var document = await Task.Run(() =>
                {
                    var document = loader.Load(path, token);
                    ImageCache.Prepare(document, token);
                    return document;
                }, token);
                entries.Add(new PlaylistEntry(Path.GetFullPath(path), document));
                token.ThrowIfCancellationRequested();
            }

            if (!append)
            {
                ShowPlayer();
                // If the user folds the widget during loading, respect that choice.
                if (_fullscreenOnOpen && !_widgetCollapsed) EnterFullscreen();
                await Dispatcher.Yield(DispatcherPriority.Loaded);
            }
            var documents = entries.Select(entry => entry.Document).ToArray();
            await RenderAndShowAsync(documents, preservePosition: append, token);
            CommitPlaylist(entries);
            if (append) ShowControls();
        });
    }

    // Opening files, appending, reordering and PDF page edits share one request owner.
    // A replaced request may finish, but only the current request can change the UI.
    private async Task RunContentUpdateAsync(bool background, string failurePrefix, Func<CancellationToken, Task> update)
    {
        CancelPending();
        using var request = new CancellationTokenSource();
        _loadCancellation = request;
        _backgroundLoad = background;
        LoadingOverlay.Visibility = background ? Visibility.Collapsed : Visibility.Visible;
        AppendOverlay.Visibility = background ? Visibility.Visible : Visibility.Collapsed;
        AddFilesButton.IsEnabled = !background;
        PlaylistActions.IsEnabled = false;
        StartStatusText.Text = string.Empty;
        PlayerStatusText.Visibility = Visibility.Collapsed;
        UpdateRenderingSubscription();
        try { await update(request.Token); }
        catch (OperationCanceledException) { }
        catch (Exception exception)
        {
            if (!request.IsCancellationRequested && ReferenceEquals(_loadCancellation, request))
            {
                string message = failurePrefix + GetFriendlyMessage(exception);
                if (background) ShowPlaylistError(message);
                else ShowError(message);
            }
        }
        finally
        {
            if (ReferenceEquals(_loadCancellation, request))
            {
                _loadCancellation = null;
                LoadingOverlay.Visibility = Visibility.Collapsed;
                AppendOverlay.Visibility = Visibility.Collapsed;
                AddFilesButton.IsEnabled = true;
                PlaylistActions.IsEnabled = true;
                if (!ReferenceEquals(PlaylistList.ItemsSource, _playlist)) RefreshPlaylist();
                UpdateRenderingSubscription();
                if (Surface.Document is { } rendered && rendered.Layout != CurrentLayout) ScheduleRebuild();
            }
        }
    }

    // All loads and layout changes prepare off-screen, then swap once at the latest anchor.
    private async Task RenderAndShowAsync(IReadOnlyList<DisplayDocument> documents,
        bool preservePosition, CancellationToken token, Func<RenderedDocument, double>? restoreOffset = null)
    {
        if (restoreOffset is null && preservePosition && documents.Count > _playlist.Count &&
            Surface.Document is { } current && current.Layout == CurrentLayout &&
            current.PageWidth == current.Layout.GetPageWidth(documents))
        {
            using var append = await current.PrepareAppendAsync(documents.Skip(_playlist.Count).ToArray(), token);
            token.ThrowIfCancellationRequested();
            while (ReferenceEquals(Surface.Document, current) && current.Layout == CurrentLayout)
            {
                double offset = Surface.TargetOffset;
                await append.WarmAsync(offset, ScrollViewport.ActualHeight, token);
                token.ThrowIfCancellationRequested();
                if (!ReferenceEquals(Surface.Document, current) || current.Layout != CurrentLayout) break;
                offset = Surface.TargetOffset;
                if (!append.IsReady(offset, ScrollViewport.ActualHeight)) continue;
                append.Commit();
                Surface.RefreshDocument(offset);
                return;
            }
        }
        while (true)
        {
            token.ThrowIfCancellationRequested();
            var layout = CurrentLayout;
            RenderedDocument? prepared = null;
            (int Index, double Fraction) Anchor() => preservePosition
                ? Surface.Document?.CaptureAnchor(Surface.TargetOffset) ?? (0, 0d) : (0, 0d);
            try
            {
                prepared = await RenderedDocument.CreateAsync(documents, layout.Width, layout.Zoom, layout.Dpi, token);
                double offset;
                do
                {
                    offset = restoreOffset?.Invoke(prepared) ?? prepared.RestoreAnchor(Anchor());
                    var wanted = prepared.ViewportChunks(offset, ScrollViewport.ActualHeight).ToHashSet();
                    await prepared.WarmAsync(wanted, token);
                    prepared.Trim(wanted);
                    token.ThrowIfCancellationRequested();
                    offset = restoreOffset?.Invoke(prepared) ?? prepared.RestoreAnchor(Anchor());
                } while (!prepared.ViewportChunks(offset, ScrollViewport.ActualHeight).All(prepared.HasChunk));
                // Resizing or zooming during a load must not install an outdated layout.
                if (layout != CurrentLayout) continue;
                Surface.SetDocument(prepared, offset, preserveHorizontalPan: preservePosition);
                prepared = null; // The surface now owns the renderer.
                return;
            }
            finally { prepared?.Dispose(); }
        }
    }

    private async Task RebuildLoopAsync()
    {
        _resizeTimer.Stop();
        if (_closed || _widgetCollapsed || IsLoading || _playlist.Count == 0 || PlayerPage.Visibility != Visibility.Visible ||
            ScrollViewport.ActualWidth < 100 || ScrollViewport.ActualHeight < 100) return;
        _renderCancellation?.Cancel();
        using var request = new CancellationTokenSource();
        _renderCancellation = request;
        try { await RenderAndShowAsync(_playlist.Select(entry => entry.Document).ToArray(), preservePosition: true, request.Token); }
        catch (OperationCanceledException) { }
        catch (Exception exception)
        {
            if (ReferenceEquals(_renderCancellation, request)) ShowRenderError(exception);
        }
        finally
        {
            if (ReferenceEquals(_renderCancellation, request)) _renderCancellation = null;
        }
    }

    protected override void OnDpiChanged(DpiScale oldDpi, DpiScale newDpi)
    {
        base.OnDpiChanged(oldDpi, newDpi);
        ScheduleRebuild();
    }

    private void ScheduleRebuild()
    {
        if (_closed || _widgetCollapsed || IsLoading || _playlist.Count == 0) return;
        _renderCancellation?.Cancel();
        _resizeTimer.Stop();
        _resizeTimer.Start();
    }

    private void CancelPending()
    {
        EndPlaylistReorder();
        if (!ReferenceEquals(PlaylistList.ItemsSource, _playlist)) RefreshPlaylist();
        EndDrag();
        _loadCancellation?.Cancel();
        _loadCancellation = null;
        AppendOverlay.Visibility = Visibility.Collapsed;
        AddFilesButton.IsEnabled = true;
        PlaylistActions.IsEnabled = true;
        _renderCancellation?.Cancel();
        _renderCancellation = null;
        _resizeTimer.Stop();
    }

    private void CancelAppend_Click(object sender, RoutedEventArgs e)
    {
        if (IsLoading && _backgroundLoad) _loadCancellation?.Cancel();
    }
}
