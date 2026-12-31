using System.Windows;
using System.Globalization;
using System.Windows.Data;

namespace LoopScroller;

public partial class MainWindow
{
    public static readonly DependencyProperty IsPlaylistCurrentProperty = DependencyProperty.RegisterAttached(
        "IsPlaylistCurrent", typeof(bool), typeof(MainWindow), new PropertyMetadata(false));

    public static bool GetIsPlaylistCurrent(DependencyObject element) => (bool)element.GetValue(IsPlaylistCurrentProperty);
    public static void SetIsPlaylistCurrent(DependencyObject element, bool value) => element.SetValue(IsPlaylistCurrentProperty, value);

    private Guid? _playlistPlayingId;

    private void UpdatePlaylistPlayback() => UpdatePlaylistPlayback(force: false);

    private void UpdatePlaylistPlayback(bool force)
    {
        if (PlaylistPanel.Visibility != Visibility.Visible) return;
        Guid? id = null;
        if (Surface.Document is { } document && _playlist.Count > 0)
        {
            int index = document.CaptureFileAnchor(Surface.Offset).FileIndex;
            if (index >= 0 && index < _playlist.Count) id = _playlist[index].Id;
        }
        if (!force && _playlistPlayingId == id) return;
        _playlistPlayingId = id;
        PlaylistList.Tag = id;
    }

    private void PlaylistPlacement_SizeChanged(object sender, SizeChangedEventArgs e) => UpdatePlaylistPlacement();

    private void UpdatePlaylistPlacement()
    {
        if (PlaylistPanel is null || ControlOverlay is null || PlayerPage.ActualHeight <= 0) return;
        // Reserve the actual height of the toolbar's one- or two-row layout.
        double bottom = ControlOverlay.Margin.Bottom + ControlOverlay.ActualHeight + 12;
        PlaylistPanel.Margin = new Thickness(16, 16, 16, bottom);
        PlaylistPanel.MaxHeight = Math.Max(0, Math.Min(600, PlayerPage.ActualHeight - bottom - 16));
    }

    private void PlaylistPanel_VisibilityChanged(object sender, DependencyPropertyChangedEventArgs e)
    {
        if (PlaylistPanel.Visibility != Visibility.Visible) return;
        UpdatePlaylistPlacement();
        UpdatePlaylistPlayback(force: true);
    }
}

public sealed class PlaylistCurrentConverter : IMultiValueConverter
{
    public object Convert(object[] values, Type targetType, object parameter, CultureInfo culture) =>
        values.Length == 2 && values[0] is Guid entry && values[1] is Guid current && entry == current;

    public object[] ConvertBack(object value, Type[] targetTypes, object parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
