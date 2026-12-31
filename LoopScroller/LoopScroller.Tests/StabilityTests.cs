using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using LoopScroller.Models;
using LoopScroller.Rendering;

internal static class StabilityTests
{
    public static void Run(int seconds = 180) => DispatcherTest.Run(async () =>
    {
        DisplayDocument[] files =
        [
            new("text", DocumentKind.Text, Enumerable.Range(0, 200).Select(index =>
                (DisplayBlock)new DisplayParagraph([new DisplayRun($"第 {index} 段 stability scroll test")])).ToArray()),
            new("pdf", DocumentKind.Pdf, [new DisplayPdf(PdfTests.Fixture(5))]),
            new("image", DocumentKind.Image, [new DisplayImage(RegressionTests.Png(320, 1000))])
        ];
        var samples = new List<object>();
        long maxCache = 0;
        using var process = Process.GetCurrentProcess();
        long Sample(int cycles)
        {
            GC.Collect(); GC.WaitForPendingFinalizers(); GC.Collect(); process.Refresh();
            long managed = GC.GetTotalMemory(true);
            samples.Add(new { Cycles = cycles, ManagedBytes = managed, PrivateBytes = process.PrivateMemorySize64,
                Handles = process.HandleCount, RenderWorkers = RenderedDocument.ActiveWorkerCount });
            return managed;
        }

        // Accelerated logical playback validates repeated cache turnover, not display FPS.
        var simulation = Stopwatch.StartNew();
        using (var surface = new LoopSurface())
        {
            DisplayDocument[] simulationFiles =
            [
                files[0] with { Blocks = files[0].Blocks.Concat(files[0].Blocks).ToArray() },
                new("long.pdf", DocumentKind.Pdf, [new DisplayPdf(PdfTests.Fixture(30))]), files[2]
            ];
            surface.SetDocument(await RenderedDocument.CreateAsync(simulationFiles, 640, 1, new DpiScale(1, 1)), 0);
            surface.Measure(new Size(640, 360)); surface.Arrange(new Rect(0, 0, 640, 360));
            for (int frame = 0; frame < 36000; frame++)
            {
                surface.SetOffset(frame * 2.5);
                maxCache = Math.Max(maxCache, surface.Document!.CacheBytes);
                Check(surface.Document.CacheBytes <= RenderedDocument.CacheBudget, "Playback cache budget");
                if (frame % 1200 == 0) await Task.Yield();
            }
        }
        await WorkersStopped();
        simulation.Stop();
        long initialManaged = Sample(0);
        var timer = Stopwatch.StartNew();
        var random = new Random(42);
        int cycles = 0, committed = 0, canceled = 0, rebuilds = 0;
        long? warmedManaged = null;
        int? warmedHandles = null;
        while (timer.Elapsed < TimeSpan.FromSeconds(seconds))
        {
            using (var surface = new LoopSurface())
            {
                var documents = new List<DisplayDocument> { files[0] };
                double zoom = new[] { 0.5, 1d, 3d }[cycles % 3];
                double dpi = cycles % 2 == 0 ? 1 : 1.5;
                surface.SetDocument(await RenderedDocument.CreateAsync(documents, 640, zoom, new DpiScale(dpi, dpi)), 0);
                surface.Measure(new Size(640, 360)); surface.Arrange(new Rect(0, 0, 640, 360));
                for (int round = 0; round < 4; round++)
                {
                    var renderer = surface.Document!;
                    var added = files[(round + cycles) % files.Length];
                    using (var append = await renderer.PrepareAppendAsync([added], CancellationToken.None))
                    {
                        if (round % 3 == 0) canceled++;
                        else
                        {
                            await append.WarmAsync(surface.TargetOffset, surface.ActualHeight, CancellationToken.None);
                            append.Commit(); surface.RefreshDocument(surface.TargetOffset);
                            documents.Add(added); committed++;
                        }
                    }
                    var seeks = Enumerable.Range(0, 16).Select(_ => surface.SeekAsync(
                        surface.TargetOffset + random.Next(-16000, 16000))).ToArray();
                    await Task.WhenAll(seeks);
                    maxCache = Math.Max(maxCache, renderer.CacheBytes);
                    Check(renderer.CacheBytes <= RenderedDocument.CacheBudget, "Mixed operations cache budget");
                    Check(!surface.IsSeeking, "Latest seek must settle");
                    if (round == 2)
                    {
                        surface.SetDocument(await RenderedDocument.CreateAsync(documents, 480, zoom,
                            new DpiScale(dpi, dpi)), 0);
                        surface.Measure(new Size(480, 360)); surface.Arrange(new Rect(0, 0, 480, 360));
                        rebuilds++;
                    }
                }
                // Shutdown while a candidate is pending must dispose both current and uncommitted sources.
                var pending = surface.Document!.PrepareAppendAsync([files[1]], CancellationToken.None);
                surface.Clear();
                try { using var abandoned = await pending; }
                catch (OperationCanceledException) { }
                canceled++;
            }
            await WorkersStopped();
            cycles++;
            if (cycles % 10 == 0)
            {
                long managed = Sample(cycles);
                warmedManaged ??= managed;
                warmedHandles ??= process.HandleCount;
                Check(managed < warmedManaged + 8L * 1024 * 1024, "Managed memory must not grow continuously after warmup");
                Check(process.HandleCount <= warmedHandles + 128, "Native handles must stabilize after warmup");
            }
            if (cycles % 20 == 0) Console.WriteLine($"SOAK {timer.Elapsed.TotalSeconds:F0}s: cycles={cycles}, appends={committed}, workers={RenderedDocument.ActiveWorkerCount}, maxCacheMiB={maxCache / 1048576d:F1}");
            await Task.Delay(100);
        }
        long finalManaged = Sample(cycles);
        Check(RenderedDocument.ActiveWorkerCount == 0, "All rendering workers must stop");
        var result = new
        {
            ActualMixedOperationSeconds = timer.Elapsed.TotalSeconds, Cycles = cycles,
            CommittedAppends = committed, CanceledAppends = canceled, LayoutRebuilds = rebuilds,
            SimulatedPlaybackSeconds = 600, SimulationWallSeconds = simulation.Elapsed.TotalSeconds,
            MaxCacheMiB = maxCache / 1048576d, InitialManagedBytes = initialManaged,
            FinalManagedBytes = finalManaged, FinalRenderWorkers = RenderedDocument.ActiveWorkerCount, Samples = samples,
            Scope = $"{seconds} seconds of real-time mixed operations plus 600 seconds of accelerated logical playback; not monitor FPS or a multi-hour endurance claim."
        };
        string directory = Path.Combine(AppContext.BaseDirectory, "qa"); Directory.CreateDirectory(directory);
        File.WriteAllText(Path.Combine(directory, "stability-report.json"), JsonSerializer.Serialize(result, new JsonSerializerOptions { WriteIndented = true }));
        Console.WriteLine(JsonSerializer.Serialize(result));
    });

    private static async Task WorkersStopped()
    {
        var timer = Stopwatch.StartNew();
        while (RenderedDocument.ActiveWorkerCount != 0 && timer.Elapsed < TimeSpan.FromSeconds(10)) await Task.Delay(10);
        Check(RenderedDocument.ActiveWorkerCount == 0, "Canceled or replaced render workers must shut down");
    }

    private static void Check(bool condition, string message)
    { if (!condition) throw new InvalidOperationException(message); }
}
