using System.Windows;
using LoopScroller.Models;

namespace LoopScroller;

public partial class MainWindow
{
    private bool _editingPdfPages;

    private async void PdfPageRange_Click(object sender, RoutedEventArgs e)
    {
        if (_closed || IsLoading || _editingPdfPages || (sender as FrameworkElement)?.DataContext is not PlaylistEntry { CanSelectPdfPages: true } entry ||
            Surface.Document is not { } rendered) return;
        int index = FindEntry(_playlist, entry.Id);
        if (index < 0) return;
        int count = rendered.PdfPageCount(index);
        if (count <= 0) return;
        PlaylistList.SelectedItem = entry;
        _editingPdfPages = true;
        UpdateRenderingSubscription();
        try
        {
            var selection = entry.Document.Blocks.OfType<DisplayPdf>().Single().Selection;
            var dialog = new PdfPageRangeWindow(entry.Title, count, selection) { Owner = this };
            if (dialog.ShowDialog() == true && !_closed)
                await SetPdfPageRangeAsync(FindEntry(_playlist, entry.Id), dialog.Selection);
        }
        catch (Exception exception) { if (!_closed) ShowPlaylistError($"设置失败：{GetFriendlyMessage(exception)}"); }
        finally
        {
            _editingPdfPages = false;
            UpdateRenderingSubscription();
        }
    }

    internal Task SetPdfPageRangeAsync(int index, PdfPageSelection? selection)
    {
        if (_closed || IsLoading || index < 0 || index >= _playlist.Count || !_playlist[index].CanSelectPdfPages ||
            Surface.Document is not { } rendered) return Task.CompletedTask;
        int pages = rendered.PdfPageCount(index);
        if (selection is not null && selection.PageIndices.Any(page => page >= pages))
            throw new ArgumentOutOfRangeException(nameof(selection), "所选页码超出了 PDF 的页面范围。");
        if (selection?.Count == pages) selection = null;
        var entry = _playlist[index];
        if (entry.Document.Blocks.OfType<DisplayPdf>().Single().Selection?.RangeText == selection?.RangeText)
            return Task.CompletedTask;
        var entries = _playlist.ToArray();
        entries[index] = entry.WithPdfSelection(selection);
        return ApplyPlaylistAsync(entries);
    }
}
