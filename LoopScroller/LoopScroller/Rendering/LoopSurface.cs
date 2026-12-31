using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;
using LoopScroller.Scrolling;

namespace LoopScroller.Rendering;

// A retained strip of image tiles. Between tile crossings only one transform changes.
public sealed class LoopSurface : FrameworkElement, IDisposable
{
    public const double SeparatorHeight = 3;
    private readonly DrawingVisual _strip = new();
    private readonly TranslateTransform _translation = new();
    private CancellationTokenSource? _prefetch;
    private CancellationTokenSource? _seek;
    private double _seekTarget;
    private int _firstChunk = -1;
    private double _baseOffset;
    private double _horizontalPan;
    internal RenderedDocument? Document { get; private set; }
    internal int StripBuildCount { get; private set; }
    public double CycleHeight => Document?.CycleHeight ?? 0;
    public double Offset { get; private set; }
    public bool IsSeeking => _seek is not null;
    public double TargetOffset => IsSeeking ? _seekTarget : Offset;
    internal bool CanPanHorizontally => GetHorizontalOverflow(RenderSize.Width) > 0;
    public event Action<Exception>? RenderFailed;
    public event Action? SeekStateChanged;
    public event Action? OffsetChanged;

    public LoopSurface()
    {
        ClipToBounds = true;
        _strip.Transform = _translation;
        AddVisualChild(_strip);
    }

    protected override int VisualChildrenCount => 1;
    protected override Visual GetVisualChild(int index) => index == 0 ? _strip : throw new ArgumentOutOfRangeException(nameof(index));

    internal void SetDocument(RenderedDocument document, double offset, bool preserveHorizontalPan = false)
    {
        double horizontalPan = preserveHorizontalPan ? _horizontalPan : 0;
        Clear();
        Document = document;
        _horizontalPan = horizontalPan;
        ApplyHorizontalPan(RenderSize.Width);
        SetOffset(offset);
    }

    internal void PanHorizontally(double delta)
    {
        _horizontalPan += delta;
        ApplyHorizontalPan(RenderSize.Width);
    }

    private double GetHorizontalOverflow(double viewportWidth) =>
        Document is { } document && document.ContentWidth > document.Width && viewportWidth > 0
            ? Math.Max(0, document.ContentWidth - viewportWidth) : 0;

    private void ApplyHorizontalPan(double viewportWidth)
    {
        double halfOverflow = GetHorizontalOverflow(viewportWidth) / 2;
        _horizontalPan = Math.Clamp(_horizontalPan, -halfOverflow, halfOverflow);
        _translation.X = _horizontalPan - halfOverflow;
    }

    internal void RefreshDocument(double offset)
    {
        CancelSeek();
        _prefetch?.Cancel();
        _firstChunk = -1;
        ApplyOffset(offset);
    }

    public void SetOffset(double offset)
    {
        CancelSeek();
        ApplyOffset(offset);
    }

    // Each gesture supersedes the previous target. Only ready, full-resolution
    // strips are installed; a cache miss never waits on the input thread.
    public async Task SeekAsync(double offset)
    {
        CancelSeek();
        if (Document is not { } document) return;
        double target = LoopMath.Normalize(offset, CycleHeight);
        var wanted = document.ViewportChunks(target, RenderSize.Height).ToArray();
        if (wanted.All(document.HasChunk))
        {
            try { ApplyOffset(target); }
            catch (Exception ex) { RenderFailed?.Invoke(ex); }
            return;
        }
        using var request = new CancellationTokenSource();
        _seek = request;
        _seekTarget = target;
        var token = request.Token;
        _prefetch?.Cancel();
        SeekStateChanged?.Invoke();
        try
        {
            await document.WarmAsync(wanted, token, DispatcherPriority.Input);
            token.ThrowIfCancellationRequested();
            ApplyOffset(_seekTarget);
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (!token.IsCancellationRequested) RenderFailed?.Invoke(ex); }
        finally
        {
            if (ReferenceEquals(Document, document) && document.CacheBytes > RenderedDocument.CacheBudget)
                document.Trim(document.ViewportChunks(Offset, RenderSize.Height)
                    .Concat(document.ViewportChunks(TargetOffset, RenderSize.Height)).ToHashSet());
            if (ReferenceEquals(_seek, request))
            {
                _seek = null;
                SeekStateChanged?.Invoke();
            }
        }
    }

    private void CancelSeek()
    {
        if (_seek is not { } request) return;
        _seek = null;
        request.Cancel();
        SeekStateChanged?.Invoke();
    }

    private void ApplyOffset(double offset)
    {
        double previous = Offset;
        Offset = LoopMath.Normalize(offset, CycleHeight);
        if (Document is not { } document) return;
        int chunk = document.ChunkAt(Offset);
        if (chunk != _firstChunk || Math.Abs(Offset - previous) > document.ChunkHeight)
            RebuildStrip();
        _translation.Y = _baseOffset - Offset;
        OffsetChanged?.Invoke();
    }

    protected override Size ArrangeOverride(Size finalSize)
    {
        ApplyHorizontalPan(finalSize.Width);
        // Prepare the first frame during layout, not a deferred SizeChanged event.
        try { RebuildStrip(finalSize.Height); }
        catch (Exception ex) { RenderFailed?.Invoke(ex); }
        return finalSize;
    }

    private void RebuildStrip(double? viewportHeight = null)
    {
        double height = viewportHeight ?? RenderSize.Height;
        if (Document is not { } document || height <= 0) return;
        _firstChunk = document.ChunkAt(Offset);
        _baseOffset = _firstChunk * document.ChunkHeight;
        var pinned = new HashSet<int>();
        double position = _baseOffset;
        double end = Offset + height + document.ChunkHeight;
        int index = _firstChunk;
        using (var dc = _strip.RenderOpen())
        {
            while (position < end - 0.00001)
            {
                var bitmap = document.GetChunk(index);
                pinned.Add(index);
                // Overlap samples the same page on both sides of a tile boundary.
                dc.DrawImage(bitmap, new Rect(0, position - _baseOffset - 1 / document.Dpi.DpiScaleY,
                    bitmap.PixelWidth / document.Dpi.DpiScaleX, bitmap.PixelHeight / document.Dpi.DpiScaleY));
                position += document.HeightOf(index);
                index = (index + 1) % document.ChunkCount;
            }
        }
        StripBuildCount++;
        _translation.Y = _baseOffset - Offset;
        document.Trim(pinned);
        _prefetch?.Cancel();
        _prefetch?.Dispose();
        _prefetch = new CancellationTokenSource();
        if (IsLoaded) _ = PrefetchAsync(document, pinned, _prefetch.Token);
    }

    private async Task PrefetchAsync(RenderedDocument document, HashSet<int> pinned, CancellationToken token)
    {
        try
        {
            var wanted = document.ChunksIn(Offset, RenderSize.Height * 2 + document.ChunkHeight)
                .Concat(document.ChunksIn(Offset - RenderSize.Height * 2, RenderSize.Height * 2)).Distinct();
            foreach (int index in wanted)
            {
                await document.WarmAsync([index], token);
                document.Trim(pinned);
            }
        }
        catch (OperationCanceledException) { }
        catch (Exception ex) { if (!token.IsCancellationRequested) RenderFailed?.Invoke(ex); }
    }

    public void Clear()
    {
        CancelSeek();
        _prefetch?.Cancel();
        _prefetch?.Dispose();
        _prefetch = null;
        Document?.Dispose();
        Document = null;
        using (var dc = _strip.RenderOpen()) { }
        _horizontalPan = 0;
        _translation.X = 0;
        _translation.Y = 0;
        Offset = 0;
        _firstChunk = -1;
    }

    public void Dispose() => Clear();
}
