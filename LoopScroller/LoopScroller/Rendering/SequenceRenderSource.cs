using System.Windows;
using System.Windows.Media;
using LoopScroller.Models;

namespace LoopScroller.Rendering;

// Keep each file's own layout and PDF renderer, sharing one scrolling tile cache.
internal sealed class SequenceRenderSource : IRenderSource
{
    private readonly List<(IRenderSource Source, double Top)> _items = [];
    private readonly double _width;
    private readonly double[] _fileStarts;
    internal double[] FileStarts => _fileStarts;
    internal int[] FileBlockStarts { get; }
    public double Height { get; }
    public double[] BlockStarts { get; }
    internal IRenderSource FileSource(int index) => _items[index].Source;

    public static IRenderSource Create(DisplayDocument document, RenderLayout layout, double pageWidth, CancellationToken token)
    {
        if (document.Kind == DocumentKind.Pdf)
            return new PdfRenderSource(document.Blocks.OfType<DisplayPdf>().Single(), layout.Width, layout.Zoom, layout.Dpi, token);
        var content = DocumentVisualBuilder.Build(document, layout.Width, layout.Zoom, pageWidth, token);
        return new WpfRenderSource(content, content.Width);
    }

    // Metadata only: existing file sources stay on their original rendering worker.
    // Ownership transfers to this flat sequence only when the append is committed.
    public static SequenceRenderSource Append(IRenderSource current, IReadOnlyList<IRenderSource> added, double width)
        => new((current is SequenceRenderSource sequence
            ? sequence._items.Select(item => item.Source) : [current]).Concat(added), width);

    private SequenceRenderSource(IEnumerable<IRenderSource> sources, double width)
    {
        _width = width;
        var starts = new List<double>();
        var fileBlocks = new List<int>();
        double top = 0;
        foreach (var source in sources)
        {
            _items.Add((source, top));
            fileBlocks.Add(starts.Count);
            starts.AddRange(source.BlockStarts.Select(start => top + start));
            top += source.Height + LoopSurface.SeparatorHeight;
        }
        Height = top - LoopSurface.SeparatorHeight;
        BlockStarts = starts.ToArray();
        _fileStarts = _items.Select(item => item.Top).ToArray();
        FileBlockStarts = fileBlocks.ToArray();
    }

    public SequenceRenderSource(IReadOnlyList<DisplayDocument> documents, RenderLayout layout, double pageWidth, CancellationToken token)
    {
        _width = Math.Max(layout.Width, pageWidth);
        var starts = new List<double>();
        var fileBlocks = new List<int>();
        double top = 0;
        try
        {
            foreach (var document in documents)
            {
                token.ThrowIfCancellationRequested();
                var source = Create(document, layout, pageWidth, token);
                _items.Add((source, top));
                fileBlocks.Add(starts.Count);
                starts.AddRange(source.BlockStarts.Select(start => top + start));
                top += source.Height + LoopSurface.SeparatorHeight;
            }
            Height = top - LoopSurface.SeparatorHeight;
            BlockStarts = starts.ToArray();
            _fileStarts = _items.Select(item => item.Top).ToArray();
            FileBlockStarts = fileBlocks.ToArray();
        }
        catch { Dispose(); throw; }
    }

    public void Draw(DrawingContext context, Rect region, CancellationToken token)
    {
        int first = Array.BinarySearch(_fileStarts, region.Top);
        if (first < 0) first = ~first - 1;
        for (int index = Math.Max(0, first); index < _items.Count; index++)
        {
            var (source, top) = _items[index];
            if (top >= region.Bottom) break;
            token.ThrowIfCancellationRequested();
            context.PushTransform(new TranslateTransform(0, top));
            source.Draw(context, new Rect(region.X, region.Y - top, region.Width, region.Height), token);
            // The final separator is drawn by RenderedDocument, including loop overlap.
            if (top + source.Height < Height)
                context.DrawRectangle(Brushes.RoyalBlue, null,
                    new Rect(0, source.Height, _width, LoopSurface.SeparatorHeight));
            context.Pop();
        }
    }

    public void Dispose()
    {
        foreach (var (source, _) in _items) source.Dispose();
        _items.Clear();
    }
}
