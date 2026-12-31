using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using LoopScroller.Models;
using LoopScroller.Scrolling;

namespace LoopScroller.Rendering;

// The WPF tree belongs to one STA worker. Only frozen images and numeric layout
// metadata cross threads. Cache access belongs to the caller (the UI thread).
internal sealed partial class RenderedDocument : IDisposable
{
    public const long CacheBudget = 96L * 1024 * 1024;
    private readonly Dispatcher _worker;
    private IRenderSource _source;
    private static readonly Brush Background = (Brush)new SolidColorBrush(Color.FromRgb(5, 7, 12)).GetAsFrozen();
    private readonly CancellationTokenSource _lifetime = new();
    private readonly CancellationToken _lifetimeToken;
    private readonly Dictionary<int, (BitmapSource Image, long Used)> _cache = new();
    private double[] _blockStarts;
    private int _revision;
    private static int _activeWorkers;
    internal static int ActiveWorkerCount => Volatile.Read(ref _activeWorkers);
    private long _clock;
    private volatile bool _disposed;
    public RenderLayout Layout { get; }
    public double Width => Layout.Width;
    public double PageWidth { get; }
    public double ContentWidth => Math.Max(Width, PageWidth);
    public double CycleHeight { get; private set; }
    public DpiScale Dpi => Layout.Dpi;
    public double ChunkHeight { get; }
    public int ChunkCount => (int)Math.Ceiling(CycleHeight / ChunkHeight);
    public long CacheBytes { get; private set; }
    public int RenderCount { get; private set; }
    public int WorkerThreadId { get; }

    private RenderedDocument(IRenderSource source, RenderLayout layout, double pageWidth)
    {
        _worker = Dispatcher.CurrentDispatcher;
        _lifetimeToken = _lifetime.Token;
        WorkerThreadId = Environment.CurrentManagedThreadId;
        Layout = layout;
        PageWidth = pageWidth;
        ChunkHeight = 256 / Dpi.DpiScaleY;
        _source = source;
        CycleHeight = source.Height + LoopSurface.SeparatorHeight;
        _blockStarts = source.BlockStarts;
    }

    public static Task<RenderedDocument> CreateAsync(DisplayDocument document, double width, double zoom,
        DpiScale dpi, CancellationToken token = default)
        => CreateAsync(new[] { document }, width, zoom, dpi, token);

    public static Task<RenderedDocument> CreateAsync(IReadOnlyList<DisplayDocument> documents, double width, double zoom,
        DpiScale dpi, CancellationToken token = default)
    {
        if (documents.Count == 0) throw new ArgumentException("至少需要一个文件。", nameof(documents));
        var completion = new TaskCompletionSource<RenderedDocument>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            Interlocked.Increment(ref _activeWorkers);
            var dispatcher = Dispatcher.CurrentDispatcher;
            IRenderSource? source = null;
            RenderedDocument? result = null;
            try
            {
                token.ThrowIfCancellationRequested();
                var layout = new RenderLayout(width, zoom, dpi);
                double pageWidth = layout.GetPageWidth(documents);
                source = documents.Count == 1
                    ? SequenceRenderSource.Create(documents[0], layout, pageWidth, token)
                    : new SequenceRenderSource(documents, layout, pageWidth, token);
                token.ThrowIfCancellationRequested();
                result = new RenderedDocument(source, layout, pageWidth);
                completion.SetResult(result);
                Dispatcher.Run();
            }
            catch (OperationCanceledException) { completion.TrySetCanceled(token); }
            catch (Exception ex) { completion.TrySetException(ex); }
            finally
            {
                try
                {
                    if (result is null) source?.Dispose();
                    else result.ReleaseSources();
                    if (!dispatcher.HasShutdownFinished) dispatcher.InvokeShutdown();
                }
                finally { Interlocked.Decrement(ref _activeWorkers); }
            }
        }) { IsBackground = true, Name = "LoopScroller image renderer", Priority = ThreadPriority.BelowNormal };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return completion.Task;
    }

    public (int Index, double Fraction) CaptureAnchor(double offset)
    {
        offset = LoopMath.Normalize(offset, CycleHeight);
        int index = Array.BinarySearch(_blockStarts, offset);
        if (index < 0) index = ~index - 1;
        index = Math.Clamp(index, 0, _blockStarts.Length - 1);
        double end = index + 1 < _blockStarts.Length ? _blockStarts[index + 1] : CycleHeight;
        return (index, (offset - _blockStarts[index]) / Math.Max(0.001, end - _blockStarts[index]));
    }

    public double RestoreAnchor((int Index, double Fraction) anchor)
    {
        int index = Math.Clamp(anchor.Index, 0, _blockStarts.Length - 1);
        double end = index + 1 < _blockStarts.Length ? _blockStarts[index + 1] : CycleHeight;
        return _blockStarts[index] + anchor.Fraction * (end - _blockStarts[index]);
    }

    public double FileOffset(int index) => _source is SequenceRenderSource sequence
        ? sequence.FileStarts[Math.Clamp(index, 0, sequence.FileStarts.Length - 1)] : 0;

    public int PdfPageCount(int fileIndex) =>
        (_source is SequenceRenderSource sequence ? sequence.FileSource(fileIndex) : _source) is PdfRenderSource pdf
            ? pdf.TotalPageCount : 0;

    public (int FileIndex, int BlockIndex, double Fraction) CaptureFileAnchor(double offset)
    {
        var anchor = CaptureAnchor(offset);
        if (_source is not SequenceRenderSource sequence) return (0, anchor.Index, anchor.Fraction);
        int file = Array.BinarySearch(sequence.FileBlockStarts, anchor.Index);
        if (file < 0) file = ~file - 1;
        file = Math.Max(0, file);
        return (file, anchor.Index - sequence.FileBlockStarts[file], anchor.Fraction);
    }

    public double RestoreFileAnchor(int file, int block, double fraction)
    {
        int start = 0, end = _blockStarts.Length;
        if (_source is SequenceRenderSource sequence)
        {
            file = Math.Clamp(file, 0, sequence.FileBlockStarts.Length - 1);
            start = sequence.FileBlockStarts[file];
            if (file + 1 < sequence.FileBlockStarts.Length) end = sequence.FileBlockStarts[file + 1];
        }
        return RestoreAnchor((Math.Clamp(start + block, start, end - 1), fraction));
    }

    public int ChunkAt(double offset) => ChunkAt(offset, CycleHeight, ChunkHeight);

    private static int ChunkAt(double offset, double cycleHeight, double chunkHeight)
    {
        double position = LoopMath.Normalize(offset, cycleHeight);
        int count = (int)Math.Ceiling(cycleHeight / chunkHeight);
        int index = Math.Min(count - 1, (int)(position / chunkHeight));
        // Division can round an exact boundary down (e.g. tile 7 at 150% DPI).
        // Compare against the same boundaries used to position the actual tiles.
        if (index + 1 < count && position >= (index + 1) * chunkHeight) index++;
        else if (index > 0 && position < index * chunkHeight) index--;
        return index;
    }
    public double HeightOf(int index) => Math.Min(ChunkHeight, CycleHeight - index * ChunkHeight);
    public bool HasChunk(int index) => _cache.ContainsKey(index);

    public IEnumerable<int> ViewportChunks(double offset, double height)
        => ViewportChunks(offset, height, CycleHeight, ChunkHeight);

    private static IEnumerable<int> ViewportChunks(double offset, double height, double cycleHeight, double chunkHeight)
    {
        offset = LoopMath.Normalize(offset, cycleHeight);
        double start = ChunkAt(offset, cycleHeight, chunkHeight) * chunkHeight;
        return ChunksIn(start, offset - start + height + chunkHeight, cycleHeight, chunkHeight);
    }

    public IEnumerable<int> ChunksIn(double start, double length)
        => ChunksIn(start, length, CycleHeight, ChunkHeight);

    private static IEnumerable<int> ChunksIn(double start, double length, double cycleHeight, double chunkHeight)
    {
        double position = LoopMath.Normalize(start, cycleHeight);
        double remaining = Math.Min(length, cycleHeight);
        int count = (int)Math.Ceiling(cycleHeight / chunkHeight);
        int index = ChunkAt(position, cycleHeight, chunkHeight);
        double available = Math.Min((index + 1) * chunkHeight, cycleHeight) - position;
        // Walk integer indices, never recover the next index from floating-point
        // coordinates. One cycle needs at most ChunkCount distinct cache entries.
        for (int visited = 0; visited < count && remaining > 0.00001; visited++)
        {
            yield return index;
            remaining -= available;
            index = (index + 1) % count;
            available = Math.Min(chunkHeight, cycleHeight - index * chunkHeight);
        }
    }

    private BitmapSource RenderChunk(int index, CancellationToken token, IRenderSource? candidate = null)
    {
        if (_disposed) throw new OperationCanceledException();
        // An append may commit while this worker is drawing an old tile.
        // Keep one immutable source/height snapshot for the entire tile.
        var source = candidate ?? _source;
        double cycleHeight = source.Height + LoopSurface.SeparatorHeight;
        double top = index * ChunkHeight - 1 / Dpi.DpiScaleY;
        double contentWidth = ContentWidth;
        int pixelWidth = checked((int)Math.Ceiling(contentWidth * Dpi.DpiScaleX));
        int pixelHeight = checked((int)Math.Ceiling(Math.Min(ChunkHeight, cycleHeight - index * ChunkHeight) * Dpi.DpiScaleY) + 2);
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
        {
            dc.PushTransform(new TranslateTransform(0, -top));
            var region = new Rect(0, top, pixelWidth / Dpi.DpiScaleX, pixelHeight / Dpi.DpiScaleY);
            dc.DrawRectangle(Background, null, region);
            // Include neighboring cycles for overlap pixels and short documents.
            for (double cycle = Math.Floor(top / cycleHeight) * cycleHeight; cycle < region.Bottom; cycle += cycleHeight)
            {
                token.ThrowIfCancellationRequested();
                dc.PushTransform(new TranslateTransform(0, cycle));
                source.Draw(dc, new Rect(0, top - cycle, region.Width, region.Height), token);
                dc.DrawRectangle(Brushes.RoyalBlue, null, new Rect(0, source.Height, contentWidth, LoopSurface.SeparatorHeight));
                dc.Pop();
            }
            dc.Pop();
        }
        var bitmap = new RenderTargetBitmap(pixelWidth, pixelHeight, Dpi.PixelsPerInchX, Dpi.PixelsPerInchY, PixelFormats.Pbgra32);
        bitmap.Render(visual);
        bitmap.Freeze();
        return bitmap;
    }

    public BitmapSource GetChunk(int index)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_cache.TryGetValue(index, out var cached))
        {
            _cache[index] = (cached.Image, ++_clock);
            return cached.Image;
        }
        // Large seeks may briefly wait for a missing tile. Normal playback prefetches;
        // never replace a missing tile with a blank or a low-resolution image.
        return Store(index, _worker.Invoke(() => RenderChunk(index, _lifetimeToken)));
    }

    private BitmapSource Store(int index, BitmapSource image)
    {
        if (!_cache.ContainsKey(index))
        {
            CacheBytes += (long)image.PixelWidth * image.PixelHeight * 4;
            RenderCount++;
        }
        _cache[index] = (image, ++_clock);
        return image;
    }

    public async Task WarmAsync(IEnumerable<int> indices, CancellationToken token,
        DispatcherPriority priority = DispatcherPriority.Background)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(token, _lifetimeToken);
        token = linked.Token;
        int revision = _revision;
        foreach (int index in indices)
        {
            token.ThrowIfCancellationRequested();
            if (_disposed || revision != _revision) throw new OperationCanceledException();
            if (_cache.ContainsKey(index)) continue;
            var bitmap = await _worker.InvokeAsync(() => RenderChunk(index, token), priority, token);
            token.ThrowIfCancellationRequested();
            if (_disposed || revision != _revision) throw new OperationCanceledException();
            Store(index, bitmap);
        }
    }

    public void Trim(ISet<int> protectedIndices)
    {
        if (CacheBytes <= CacheBudget) return;
        foreach (var pair in _cache.OrderBy(entry => entry.Value.Used).ToArray())
        {
            if (CacheBytes <= CacheBudget) break;
            if (protectedIndices.Contains(pair.Key)) continue;
            CacheBytes -= (long)pair.Value.Image.PixelWidth * pair.Value.Image.PixelHeight * 4;
            _cache.Remove(pair.Key);
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _lifetime.Cancel();
        _lifetime.Dispose();
        _cache.Clear();
        CacheBytes = 0;
        // Detach WPF visuals while the worker's MediaContext is still alive.
        // Touching them after Dispatcher shutdown can recreate native resources
        // whose shutdown handlers would never run.
        _ = _worker.BeginInvoke(DispatcherPriority.Send, new Action(() =>
        {
            ReleaseSources();
            _worker.InvokeShutdown();
        }));
    }
}
