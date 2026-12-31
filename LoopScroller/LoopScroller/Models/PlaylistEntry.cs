namespace LoopScroller.Models;

// Stable identity distinguishes repeated files and survives a PDF range edit.
internal sealed class PlaylistEntry
{
    public Guid Id { get; }
    public string Path { get; }
    public DisplayDocument Document { get; }
    public string Title => Document.Title;
    public bool CanSelectPdfPages => Document.Kind == DocumentKind.Pdf &&
        string.Equals(System.IO.Path.GetExtension(Path), ".pdf", StringComparison.OrdinalIgnoreCase);
    public string PageRangeDescription => !CanSelectPdfPages ? string.Empty :
        Document.Blocks.OfType<DisplayPdf>().Single().Selection is { } selection
            ? $"第 {selection.RangeText} 页（共 {selection.Count} 页）" : "全部页";

    public PlaylistEntry(string path, DisplayDocument document) : this(Guid.NewGuid(), path, document) { }

    private PlaylistEntry(Guid id, string path, DisplayDocument document)
    {
        Id = id;
        Path = path;
        Document = document;
    }

    public PlaylistEntry WithPdfSelection(PdfPageSelection? selection)
    {
        if (!CanSelectPdfPages) throw new InvalidOperationException("只有 PDF 文件可以设置播放页范围。");
        var pdf = Document.Blocks.OfType<DisplayPdf>().Single();
        return new PlaylistEntry(Id, Path, Document with { Blocks = [pdf with { Selection = selection }] });
    }
}
