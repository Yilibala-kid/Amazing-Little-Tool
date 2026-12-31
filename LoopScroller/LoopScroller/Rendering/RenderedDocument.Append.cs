using System.Collections.Concurrent;
using System.Windows.Threading;
using System.Windows.Media.Imaging;
using LoopScroller.Models;

namespace LoopScroller.Rendering;

internal sealed partial class RenderedDocument
{
    // The worker also owns abandoned candidates, so shutdown cannot leak a PDF
    // handle if it happens before an awaiting UI continuation gets to run.
    private readonly ConcurrentDictionary<PreparedAppend, byte> _pendingAppends = new();
    private bool _sourcesReleased;

    public async Task<PreparedAppend> PrepareAppendAsync(IReadOnlyList<DisplayDocument> documents, CancellationToken token)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        double addedPageWidth = Layout.GetPageWidth(documents);
        if (addedPageWidth != Width && addedPageWidth != PageWidth)
            throw new InvalidOperationException("添加这些文件需要重新排版。");
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(token, _lifetimeToken);
        token = linked.Token;
        var original = _source;
        int revision = _revision;
        double oldHeight = CycleHeight;
        var prepared = await _worker.InvokeAsync(() =>
        {
            var sources = new List<IRenderSource>();
            try
            {
                foreach (var document in documents)
                {
                    token.ThrowIfCancellationRequested();
                    sources.Add(SequenceRenderSource.Create(document, Layout, PageWidth, token));
                }
                token.ThrowIfCancellationRequested();
                var batch = new PreparedAppend(this, sources.ToArray(), original, revision, oldHeight);
                _pendingAppends.TryAdd(batch, 0);
                return batch;
            }
            catch { foreach (var source in sources) source.Dispose(); throw; }
        }, DispatcherPriority.Background, token);
        if (token.IsCancellationRequested)
        {
            prepared.Dispose();
            token.ThrowIfCancellationRequested();
        }
        return prepared;
    }

    private void ReleaseSources()
    {
        if (_sourcesReleased) return;
        _sourcesReleased = true;
        foreach (var batch in _pendingAppends.Keys) batch.ReleaseOnWorker();
        _source.Dispose();
    }

    internal sealed class PreparedAppend(RenderedDocument owner, IRenderSource[] sources,
        IRenderSource original, int revision, double oldHeight) : IDisposable
    {
        private readonly IRenderSource _combined = SequenceRenderSource.Append(original, sources, owner.ContentWidth);
        private readonly int _revision = revision;
        private readonly double _oldHeight = oldHeight;
        private readonly Dictionary<int, BitmapSource> _tiles = new();
        private int _state; // 0 pending, 1 transferred, 2 disposal requested, 3 released

        private IEnumerable<int> Visible(double offset, double height) => ViewportChunks(offset, height,
            _combined.Height + LoopSurface.SeparatorHeight, owner.ChunkHeight);

        private bool Reusable(int index) => index != 0 &&
            (index + 1) * owner.ChunkHeight + 1 / owner.Dpi.DpiScaleY <= _oldHeight && owner.HasChunk(index);

        public bool IsReady(double offset, double height) => Visible(offset, height).All(index => Reusable(index) || _tiles.ContainsKey(index));

        public async Task WarmAsync(double offset, double height, CancellationToken token)
        {
            using var linked = CancellationTokenSource.CreateLinkedTokenSource(token, owner._lifetimeToken);
            token = linked.Token;
            var wanted = Visible(offset, height).ToHashSet();
            foreach (int index in wanted)
            {
                token.ThrowIfCancellationRequested();
                if (Reusable(index) || _tiles.ContainsKey(index)) continue;
                var image = await owner._worker.InvokeAsync(() => owner.RenderChunk(index, token, _combined),
                    DispatcherPriority.Input, token);
                token.ThrowIfCancellationRequested();
                _tiles[index] = image;
            }
            foreach (int index in _tiles.Keys.Where(index => !wanted.Contains(index)).ToArray()) _tiles.Remove(index);
        }

        public void Commit()
        {
            ObjectDisposedException.ThrowIf(owner._disposed || _state != 0, this);
            if (_revision != owner._revision) throw new InvalidOperationException("内容已改变，请重新准备追加。");
            double oldHeight = owner.CycleHeight;
            owner._source = _combined;
            owner._blockStarts = _combined.BlockStarts;
            owner.CycleHeight = _combined.Height + LoopSurface.SeparatorHeight;
            owner._revision++;
            // Interior tiles are unchanged. Boundary tiles sample the old loop
            // and must be regenerated; all other frozen bitmaps stay cached.
            foreach (int index in owner._cache.Keys.Where(index => index == 0 ||
                (index + 1) * owner.ChunkHeight + 1 / owner.Dpi.DpiScaleY > oldHeight).ToArray())
            {
                var image = owner._cache[index].Image;
                owner.CacheBytes -= (long)image.PixelWidth * image.PixelHeight * 4;
                owner._cache.Remove(index);
            }
            foreach (var (index, image) in _tiles) owner.Store(index, image);
            _tiles.Clear();
            Interlocked.Exchange(ref _state, 1);
            owner._pendingAppends.TryRemove(this, out _);
        }

        public void Dispose()
        {
            if (Interlocked.CompareExchange(ref _state, 2, 0) != 0) return;
            if (!owner._worker.HasShutdownStarted)
                _ = owner._worker.BeginInvoke(DispatcherPriority.Send, new Action(ReleaseOnWorker));
        }

        internal void ReleaseOnWorker()
        {
            int state = Interlocked.Exchange(ref _state, 3);
            if (state is 1 or 3) return;
            owner._pendingAppends.TryRemove(this, out _);
            foreach (var source in sources) source.Dispose();
        }
    }
}
