using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using LoopScroller.Models;
using LoopScroller.Scrolling;

namespace LoopScroller;

public partial class MainWindow
{
    private const string PlaylistDragFormat = "LoopScroller.PlaylistEntry";
    private Point _playlistDragStart;
    private PlaylistEntry? _playlistDragEntry;
    private Guid? _playlistDragId;
    private Point? _playlistDragPoint;
    private int _playlistDropSlot = -1;
    private bool _playlistOleDragging;
    private ScrollViewer? _playlistScroller;
    private ScrollContentPresenter? _playlistPresenter;
    private DispatcherTimer? _playlistScrollTimer;
    private long _playlistScrollTime;

    private static T? PlaylistVisualChild<T>(DependencyObject parent) where T : DependencyObject
    {
        for (int i = 0; i < VisualTreeHelper.GetChildrenCount(parent); i++)
        {
            var child = VisualTreeHelper.GetChild(parent, i);
            if (child is T found) return found;
            if (PlaylistVisualChild<T>(child) is { } nested) return nested;
        }
        return null;
    }

    private IEnumerable<ListBoxItem> PlaylistVisibleRows() =>
        PlaylistVisualChild<VirtualizingStackPanel>(PlaylistList)?.Children.OfType<ListBoxItem>() ?? [];

    private Rect PlaylistViewport() => _playlistPresenter is { ActualWidth: > 0, ActualHeight: > 0 } presenter
        ? presenter.TransformToAncestor(PlaylistList).TransformBounds(new Rect(presenter.RenderSize)) : Rect.Empty;

    private void PlaylistList_MouseDown(object sender, MouseButtonEventArgs e)
    {
        _playlistDragStart = e.GetPosition(PlaylistList);
        _playlistDragEntry = !IsLoading && e.ClickCount == 1 && !IsPlaylistButton(e.OriginalSource as DependencyObject)
            ? PlaylistItemAt(e.OriginalSource as DependencyObject)?.Content as PlaylistEntry : null;
    }

    private void PlaylistList_MouseUp(object sender, MouseButtonEventArgs e) => _playlistDragEntry = null;

    private void PlaylistList_MouseMove(object sender, MouseEventArgs e)
    {
        if (e.LeftButton != MouseButtonState.Pressed || IsLoading || _playlistDragEntry is not { } entry) return;
        var point = e.GetPosition(PlaylistList);
        if (Math.Abs(point.X - _playlistDragStart.X) < SystemParameters.MinimumHorizontalDragDistance &&
            Math.Abs(point.Y - _playlistDragStart.Y) < SystemParameters.MinimumVerticalDragDistance) return;
        BeginPlaylistReorder(entry);
        _playlistOleDragging = true;
        try
        {
            UpdatePlaylistDrag(point);
            DragDrop.DoDragDrop(PlaylistList, new DataObject(PlaylistDragFormat, entry.Id.ToString("N")), DragDropEffects.Move);
        }
        finally
        {
            _playlistOleDragging = false;
            EndPlaylistReorder();
            Mouse.SetCursor(null);
        }
        e.Handled = true;
    }

    private void BeginPlaylistReorder(PlaylistEntry entry)
    {
        EndPlaylistReorder();
        PlaylistList.SelectedItem = entry;
        PlaylistList.UpdateLayout();
        _playlistScroller = PlaylistVisualChild<ScrollViewer>(PlaylistList);
        _playlistPresenter = PlaylistVisualChild<ScrollContentPresenter>(PlaylistList);
        _playlistDragId = entry.Id;
        PlaylistContainersChanged(null, EventArgs.Empty);
        PlaylistDragTitle.Text = entry.Title;
        PlaylistDragSubtitle.Text = entry.PageRangeDescription;
        PlaylistDragSubtitle.Visibility = string.IsNullOrEmpty(entry.PageRangeDescription) ? Visibility.Collapsed : Visibility.Visible;
        PlaylistList.ItemContainerGenerator.StatusChanged += PlaylistContainersChanged;
        _playlistScrollTimer ??= new DispatcherTimer(TimeSpan.FromMilliseconds(16), DispatcherPriority.Input,
            PlaylistScrollTick, Dispatcher);
        _playlistScrollTime = Stopwatch.GetTimestamp();
        _playlistScrollTimer.Start();
    }

    private void EndPlaylistReorder()
    {
        _playlistDragEntry = null;
        _playlistDragId = null;
        _playlistDragPoint = null;
        _playlistDropSlot = -1;
        _playlistScrollTimer?.Stop();
        PlaylistList.ItemContainerGenerator.StatusChanged -= PlaylistContainersChanged;
        foreach (var row in PlaylistVisibleRows()) row.ClearValue(OpacityProperty);
        PlaylistDragLayer.Visibility = Visibility.Collapsed;
        _playlistScroller = null;
        _playlistPresenter = null;
    }

    private void PlaylistContainersChanged(object? sender, EventArgs e)
    {
        foreach (var row in PlaylistVisibleRows())
            row.Opacity = row.Content is PlaylistEntry entry && entry.Id == _playlistDragId ? 0.4 : 1;
    }

    private void UpdatePlaylistDrag(Point point)
    {
        var viewport = PlaylistViewport();
        _playlistDropSlot = -1;
        _playlistDragPoint = null;
        PlaylistDragLayer.Visibility = Visibility.Collapsed;
        if (_playlistDragId is not { } id || !viewport.Contains(point)) return;
        _playlistDragPoint = point;
        double lineY = viewport.Top;
        foreach (var row in PlaylistVisibleRows())
        {
            row.Opacity = row.Content is PlaylistEntry entry && entry.Id == id ? 0.4 : 1;
            var bounds = row.TransformToAncestor(PlaylistList).TransformBounds(new Rect(row.RenderSize));
            if (bounds.Bottom < viewport.Top || bounds.Top > viewport.Bottom) continue;
            int index = PlaylistList.ItemContainerGenerator.IndexFromContainer(row);
            if (point.Y < bounds.Top + bounds.Height / 2)
            {
                _playlistDropSlot = index;
                lineY = bounds.Top;
                break;
            }
            _playlistDropSlot = index + 1;
            lineY = bounds.Bottom;
        }
        if (_playlistDropSlot < 0) return;
        PlaylistDragLayer.Visibility = Visibility.Visible;
        int from = FindEntry(_playlist, id);
        PlaylistDropLine.Visibility = PlaylistDragMath.TargetIndex(from, _playlistDropSlot, _playlist.Count) == from
            ? Visibility.Collapsed : Visibility.Visible;
        PlaylistDropLine.Width = Math.Max(0, viewport.Width - 8);
        Canvas.SetLeft(PlaylistDropLine, viewport.Left + 4);
        Canvas.SetTop(PlaylistDropLine, Math.Clamp(lineY - 1.5, viewport.Top, Math.Max(viewport.Top, viewport.Bottom - 3)));
        PlaylistDragPreview.Width = Math.Max(1, Math.Min(280, viewport.Width - 24));
        PlaylistDragPreview.Measure(new Size(PlaylistDragPreview.Width, double.PositiveInfinity));
        Canvas.SetLeft(PlaylistDragPreview, Math.Clamp(point.X + 12, viewport.Left,
            Math.Max(viewport.Left, viewport.Right - PlaylistDragPreview.Width)));
        // Prefer below the pointer so the insertion line stays visible.
        double height = PlaylistDragPreview.DesiredSize.Height;
        double top = point.Y + 18 + height <= viewport.Bottom ? point.Y + 18 : point.Y - 18 - height;
        Canvas.SetTop(PlaylistDragPreview, Math.Max(viewport.Top, top));
    }

    private void PlaylistScrollTick(object? sender, EventArgs e)
    {
        long now = Stopwatch.GetTimestamp();
        double seconds = Math.Min(0.1, (now - _playlistScrollTime) / (double)Stopwatch.Frequency);
        _playlistScrollTime = now;
        ScrollPlaylistDrag(seconds);
    }

    private void ScrollPlaylistDrag(double seconds)
    {
        if (_playlistDragPoint is not { } point || _playlistScroller is not { } scroller) return;
        var viewport = PlaylistViewport();
        double speed = PlaylistDragMath.EdgeVelocity(point.Y - viewport.Top, viewport.Height);
        if (speed == 0) return;
        scroller.ScrollToVerticalOffset(Math.Clamp(scroller.VerticalOffset + speed * seconds, 0, scroller.ScrollableHeight));
        PlaylistList.UpdateLayout();
        UpdatePlaylistDrag(point);
    }

    private bool IsOwnPlaylistDrag(IDataObject data) => !IsLoading && _playlistDragId is { } id &&
        data.GetData(PlaylistDragFormat) is string value && Guid.TryParse(value, out var received) &&
        received == id && FindEntry(_playlist, id) >= 0;

    private void PlaylistList_DragOver(object sender, DragEventArgs e)
    {
        if (!e.Data.GetDataPresent(PlaylistDragFormat)) return;
        if (IsOwnPlaylistDrag(e.Data)) UpdatePlaylistDrag(e.GetPosition(PlaylistList));
        e.Effects = IsOwnPlaylistDrag(e.Data) && _playlistDropSlot >= 0 ? DragDropEffects.Move : DragDropEffects.None;
        e.Handled = true;
    }

    private void PlaylistList_DragLeave(object sender, DragEventArgs e)
    {
        if (_playlistDragId.HasValue && !PlaylistViewport().Contains(e.GetPosition(PlaylistList)))
            UpdatePlaylistDrag(e.GetPosition(PlaylistList));
    }

    private async void PlaylistList_Drop(object sender, DragEventArgs e)
    {
        if (!e.Data.GetDataPresent(PlaylistDragFormat)) return;
        e.Handled = true;
        e.Effects = DragDropEffects.None;
        if (!IsOwnPlaylistDrag(e.Data)) return;
        UpdatePlaylistDrag(e.GetPosition(PlaylistList));
        int from = FindEntry(_playlist, _playlistDragId!.Value);
        int to = PlaylistDragMath.TargetIndex(from, _playlistDropSlot, _playlist.Count);
        EndPlaylistReorder();
        if (to < 0) return;
        e.Effects = DragDropEffects.Move;
        await MoveFileAsync(from, to);
    }

    private void PlaylistList_QueryContinueDrag(object sender, QueryContinueDragEventArgs e)
    {
        if (!_playlistOleDragging) return;
        if (e.EscapePressed || _closed || IsLoading || !_playlistDragId.HasValue)
        {
            e.Action = DragAction.Cancel;
            EndPlaylistReorder();
            e.Handled = true;
        }
    }

    private void PlaylistList_GiveFeedback(object sender, GiveFeedbackEventArgs e)
    {
        if (!_playlistOleDragging) return;
        e.UseDefaultCursors = false;
        Mouse.SetCursor(e.Effects == DragDropEffects.Move ? Cursors.SizeAll : Cursors.No);
        e.Handled = true;
    }

    private void PlaylistList_ScrollChanged(object sender, ScrollChangedEventArgs e)
    {
        if (_playlistDragPoint is { } point) UpdatePlaylistDrag(point);
    }

    private void PlaylistList_VisibilityChanged(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (!PlaylistList.IsVisible) EndPlaylistReorder();
    }
}
