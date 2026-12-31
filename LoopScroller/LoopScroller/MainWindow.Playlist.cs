using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using LoopScroller.Models;
using LoopScroller.Rendering;

namespace LoopScroller;

public partial class MainWindow
{
    private IReadOnlyList<PlaylistEntry> _playlist = [];

    private void CommitPlaylist(IReadOnlyList<PlaylistEntry> entries)
    {
        _playlist = entries;
        PlayerTitle.Text = string.Join(" → ", entries.Select(entry => entry.Title));
        RefreshPlaylist();
    }

    private void RefreshPlaylist()
    {
        EndPlaylistReorder();
        ShowPlaylistOrder(_playlist);
    }

    private void ShowPlaylistOrder(IReadOnlyList<PlaylistEntry> entries)
    {
        var selected = PlaylistList.SelectedItem as PlaylistEntry;
        PlaylistList.ItemsSource = entries;
        PlaylistList.SelectedItem = entries.FirstOrDefault(entry => entry.Id == selected?.Id) ?? entries.FirstOrDefault();
        PlaylistHeading.Text = $"播放列表（{entries.Count}）";
        UpdatePlaylistPlayback(force: true);
    }

    private void Playlist_Click(object sender, RoutedEventArgs e)
    {
        ShowControls();
        PlaylistPanel.Visibility = PlaylistPanel.Visibility == Visibility.Visible ? Visibility.Collapsed : Visibility.Visible;
        if (PlaylistPanel.Visibility == Visibility.Visible) PlaylistList.Focus();
    }

    private void ClosePlaylist_Click(object sender, RoutedEventArgs e) => PlaylistPanel.Visibility = Visibility.Collapsed;

    private async void JumpPlaylist_Click(object sender, RoutedEventArgs e)
    {
        if (PlaylistList.SelectedIndex >= 0) await JumpToFileAsync(PlaylistList.SelectedIndex);
    }

    internal async Task JumpToFileAsync(int index)
    {
        if (IsLoading || index < 0 || index >= _playlist.Count || Surface.Document is not { } document) return;
        await Surface.SeekAsync(document.FileOffset(index));
    }

    private async void RemovePlaylist_Click(object sender, RoutedEventArgs e)
    {
        if (PlaylistList.SelectedIndex >= 0) await RemoveFileAsync(PlaylistList.SelectedIndex);
    }

    internal Task RemoveFileAsync(int index)
    {
        if (IsLoading || index < 0 || index >= _playlist.Count) return Task.CompletedTask;
        var entries = _playlist.ToList();
        entries.RemoveAt(index);
        return ApplyPlaylistAsync(entries);
    }

    internal async Task MoveFileAsync(int from, int to)
    {
        if (IsLoading || from < 0 || from >= _playlist.Count || to < 0 || to >= _playlist.Count || from == to)
            return;
        var entries = _playlist.ToList();
        var entry = entries[from];
        entries.RemoveAt(from);
        entries.Insert(to, entry);
        await ApplyPlaylistAsync(entries, previewOrder: true);
        if (to < _playlist.Count && _playlist[to].Id == entry.Id)
        {
            PlaylistList.SelectedItem = _playlist[to];
            PlaylistList.ScrollIntoView(_playlist[to]);
        }
    }

    private async void MovePlaylistUp_Click(object sender, RoutedEventArgs e) =>
        await MoveFileAsync(PlaylistList.SelectedIndex, PlaylistList.SelectedIndex - 1);
    private async void MovePlaylistDown_Click(object sender, RoutedEventArgs e) =>
        await MoveFileAsync(PlaylistList.SelectedIndex, PlaylistList.SelectedIndex + 1);

    private double RemapPlaylistOffset(RenderedDocument prepared, IReadOnlyList<PlaylistEntry> entries)
    {
        if (Surface.Document is not { } current || _playlist.Count == 0) return 0;
        var anchor = current.CaptureFileAnchor(Surface.TargetOffset);
        int oldFile = Math.Clamp(anchor.FileIndex, 0, _playlist.Count - 1);
        int newFile = FindEntry(entries, _playlist[oldFile].Id);
        if (newFile >= 0)
        {
            var oldEntry = _playlist[oldFile];
            var newEntry = entries[newFile];
            if (oldEntry.CanSelectPdfPages && !ReferenceEquals(oldEntry.Document, newEntry.Document))
            {
                var oldSelection = oldEntry.Document.Blocks.OfType<DisplayPdf>().Single().Selection;
                var newSelection = newEntry.Document.Blocks.OfType<DisplayPdf>().Single().Selection;
                int page = oldSelection is null ? anchor.BlockIndex : oldSelection.PageIndices[Math.Min(anchor.BlockIndex, oldSelection.Count - 1)];
                int block = newSelection?.IndexOfPage(page) ?? page;
                return block >= 0 ? prepared.RestoreFileAnchor(newFile, block, anchor.Fraction) : prepared.FileOffset(newFile);
            }
            return prepared.RestoreFileAnchor(newFile, anchor.BlockIndex, anchor.Fraction);
        }
        // Deleting the file being read advances to the next surviving original entry.
        for (int step = 1; step <= _playlist.Count; step++)
        {
            newFile = FindEntry(entries, _playlist[(oldFile + step) % _playlist.Count].Id);
            if (newFile >= 0) return prepared.FileOffset(newFile);
        }
        return 0;
    }

    private static int FindEntry(IReadOnlyList<PlaylistEntry> entries, Guid id)
    {
        for (int index = 0; index < entries.Count; index++) if (entries[index].Id == id) return index;
        return -1;
    }

    private Task ApplyPlaylistAsync(IReadOnlyList<PlaylistEntry> entries, bool previewOrder = false)
    {
        if (_closed || IsLoading) return Task.CompletedTask;
        if (entries.Count == 0) { ShowStartPage(); return Task.CompletedTask; }
        return RunContentUpdateAsync(true, "更新失败：", async token =>
        {
            AppendText.Text = "正在更新播放列表…";
            if (previewOrder) ShowPlaylistOrder(entries);
            await RenderAndShowAsync(entries.Select(entry => entry.Document).ToArray(), true, token,
                prepared => RemapPlaylistOffset(prepared, entries));
            CommitPlaylist(entries);
        });
    }

    internal Task OpenDroppedFilesAsync(IReadOnlyList<string> paths) =>
        LoadFilesAsync(paths, append: _playlist.Count > 0);

    private void ShowPlaylistError(string message)
    {
        if (_playlist.Count == 0)
        {
            ShowStartPage();
            StartStatusText.Text = message;
        }
        else
        {
            PlayerStatusText.Text = message;
            PlayerStatusText.Visibility = Visibility.Visible;
            ShowControls();
        }
    }

    private static ListBoxItem? PlaylistItemAt(DependencyObject? source)
    {
        while (source is not null && source is not ListBoxItem)
            source = source is Visual ? VisualTreeHelper.GetParent(source) : LogicalTreeHelper.GetParent(source);
        return source as ListBoxItem;
    }

    private async void PlaylistList_DoubleClick(object sender, MouseButtonEventArgs e)
    {
        if (IsPlaylistButton(e.OriginalSource as DependencyObject) || PlaylistItemAt(e.OriginalSource as DependencyObject) is null) return;
        await JumpToFileAsync(PlaylistList.SelectedIndex);
        e.Handled = true;
    }

    private async void PlaylistList_KeyDown(object sender, KeyEventArgs e)
    {
        if (IsPlaylistButton(e.OriginalSource as DependencyObject)) return;
        if (e.Key == Key.Enter) { e.Handled = true; await JumpToFileAsync(PlaylistList.SelectedIndex); }
        else if (e.Key == Key.Delete) { e.Handled = true; await RemoveFileAsync(PlaylistList.SelectedIndex); }
    }

    private static bool IsPlaylistButton(DependencyObject? source)
    {
        while (source is not null && source is not ListBoxItem)
        {
            if (source is System.Windows.Controls.Primitives.ButtonBase) return true;
            source = source is Visual ? VisualTreeHelper.GetParent(source) : LogicalTreeHelper.GetParent(source);
        }
        return false;
    }
}
