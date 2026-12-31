using System.Diagnostics;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using LoopScroller.Models;
using LoopScroller.Rendering;

internal static class RenderingTests
{
    public static void FileSequence()
    {
        DisplayDocument[] documents =
        [
            new("red.png", DocumentKind.Image, [new DisplayImage(RegressionTests.Png(320, 320))]),
            new("mixed.pdf", DocumentKind.Pdf, [new DisplayPdf(PdfTests.Fixture())]),
            new("text.txt", DocumentKind.Text, [new DisplaySpacer(100)])
        ];
        foreach (var (dpi, zoom) in new[] { (1d, 0.5), (1.5, 3d) })
        {
            var scale = new DpiScale(dpi, dpi);
            using var first = RenderedDocument.CreateAsync(documents[0], 320, zoom, scale).GetAwaiter().GetResult();
            using var renderer = RenderedDocument.CreateAsync(documents, 320, zoom, scale).GetAwaiter().GetResult();
            Check(Math.Abs(renderer.CycleHeight - (1700 * zoom + 9)) < 0.001, "Each file appears once, in order, with separators");
            var anchor = first.CaptureAnchor(first.CycleHeight - 1);
            Check(Math.Abs(renderer.RestoreAnchor(anchor) - (first.CycleHeight - 1)) < 0.001,
                "Appending preserves anchors inside the old loop separator");
            using var enlarged = RenderedDocument.CreateAsync(documents, 640, zoom, scale).GetAwaiter().GetResult();
            var pdfAnchor = renderer.CaptureAnchor(320 * zoom + 3 + 560 * zoom);
            Check(Math.Abs(enlarged.RestoreAnchor(pdfAnchor) - (640 * zoom + 3 + 1120 * zoom)) < 0.001,
                "Mixed-file zoom/resize keeps the same PDF page and fraction");
            using var surface = new LoopSurface();
            surface.SetDocument(renderer, 0);
            surface.Measure(new Size(320, 256)); surface.Arrange(new Rect(0, 0, 320, 256));
            Check(renderer.PageWidth == 320 * zoom && surface.CanPanHorizontally == (zoom > 1),
                "A mixed playlist uses one zoomed layout width for every file");
            double pdfStart = 320 * zoom + 3, textStart = pdfStart + 1280 * zoom + 3;
            double[] boundaries = [0, 320 * zoom, pdfStart, pdfStart + 240 * zoom, pdfStart + 480 * zoom,
                pdfStart + 640 * zoom, pdfStart + 1280 * zoom, textStart, textStart + 100 * zoom, renderer.CycleHeight];
            foreach (double offset in new[] { pdfStart - 20, textStart - 20, renderer.CycleHeight - 30 })
            {
                surface.SetOffset(offset);
                int width = (int)(320 * dpi), height = (int)(256 * dpi);
                var bitmap = new RenderTargetBitmap(width, height, 96 * dpi, 96 * dpi, PixelFormats.Pbgra32);
                bitmap.Render(surface);
                var pixels = new byte[width * height * 4]; bitmap.CopyPixels(pixels, width * 4, 0);
                for (int y = 0; y < height; y++)
                {
                    double phase = (surface.Offset + (y + 0.5) / dpi) % renderer.CycleHeight;
                    if (boundaries.Any(boundary => Math.Abs(phase - boundary) < 2)) continue;
                    if (phase >= pdfStart && phase < pdfStart + 60 * zoom) continue; // Fixture heading.
                    Color expected;
                    if (phase < 320 * zoom) expected = Colors.Red;
                    else if (phase < pdfStart || phase >= textStart + 100 * zoom ||
                             (phase >= pdfStart + 1280 * zoom && phase < textStart)) expected = Colors.RoyalBlue;
                    else if (phase >= textStart) expected = Color.FromRgb(248, 250, 252);
                    else
                    {
                        double pagePosition = phase - pdfStart;
                        expected = pagePosition < 240 * zoom ? Colors.Lime : pagePosition < 480 * zoom ? Colors.Red :
                            pagePosition < 640 * zoom ? Colors.Blue : Colors.Yellow;
                    }
                    int index = (y * width + (int)(160 * dpi)) * 4;
                    Check(pixels[index] == expected.B && pixels[index + 1] == expected.G &&
                        pixels[index + 2] == expected.R && pixels[index + 3] == 255,
                        $"Mixed files, separators and loop pixels at DPI {dpi}, zoom {zoom}, phase {phase}");
                }
            }
        }
    }

    public static void RealDocument(string path)
    {
        var timer = Stopwatch.StartNew();
        Console.WriteLine("Parsing document");
        var document = new LoopScroller.Loaders.DocxContentLoader().Load(path, CancellationToken.None);
        Console.WriteLine($"Parsed {document.Blocks.Count} blocks in {timer.ElapsedMilliseconds} ms");
        ImageCache.Prepare(document, CancellationToken.None);
        foreach (double dpi in new[] { 1d, 1.25, 1.5, 1.75, 2d })
        foreach (double zoom in new[] { 1d, 3d })
        {
            Console.WriteLine($"Layout at DPI {dpi}, zoom {zoom}");
            using var renderer = RenderedDocument.CreateAsync(document, 1920 / dpi, zoom, new DpiScale(dpi, dpi)).GetAwaiter().GetResult();
            Console.WriteLine($"Layout height {renderer.CycleHeight:F2}, {renderer.ChunkCount} tiles, elapsed {timer.ElapsedMilliseconds} ms");
            Console.WriteLine("Enumerating full cycle");
            var indices = renderer.ChunksIn(0, renderer.CycleHeight).ToArray();
            Check(indices.Length == renderer.ChunkCount, "Full cycle must visit every tile exactly once");
            Console.WriteLine("Rendering initial tiles");
            renderer.WarmAsync(renderer.ChunksIn(0, 1080 / dpi + renderer.ChunkHeight * 2), CancellationToken.None).GetAwaiter().GetResult();
            using var surface = new LoopSurface();
            surface.SetDocument(renderer, 0);
            surface.Measure(new Size(1920 / dpi, 1080 / dpi));
            surface.Arrange(new Rect(0, 0, 1920 / dpi, 1080 / dpi));
            foreach (double offset in new[] { renderer.ChunkHeight * 7, renderer.CycleHeight - 50, renderer.CycleHeight + 100, -120d })
                surface.SetOffset(offset);
            Console.WriteLine($"PASS DPI {dpi}, elapsed {timer.ElapsedMilliseconds} ms");
        }
    }

    private static void Check(bool condition, string message)
    { if (!condition) throw new InvalidOperationException(message); }
}
