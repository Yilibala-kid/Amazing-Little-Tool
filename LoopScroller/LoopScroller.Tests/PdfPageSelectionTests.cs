using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using LoopScroller.Models;

internal static class PdfPageSelectionTests
{
    private static void Check(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static void Throws<T>(Action action) where T : Exception
    {
        try { action(); } catch (T) { return; }
        throw new InvalidOperationException($"Expected {typeof(T).Name}");
    }

    public static void Ranges()
    {
        var selected = PdfPageSelection.Parse("9-12， 6、3, 1–3, 6", 12);
        Check(selected.PageIndices.SequenceEqual(new[] { 0, 1, 2, 5, 8, 9, 10, 11 }) && selected.Count == 8 &&
            selected.RangeText == "1-3, 6, 9-12", "Ranges are normalized, deduplicated and sorted in original page order");
        Check(PdfPageSelection.Parse("１－３，６", 6).RangeText == "1-3, 6", "Full-width digits and Chinese punctuation are accepted");
        Throws<FormatException>(() => PdfPageSelection.Parse("13", 12));

        var pdf = new DisplayDocument("source.pdf", DocumentKind.Pdf, [new DisplayPdf(PdfTests.Fixture())]);
        var entry = new PlaylistEntry("source.PDF", pdf);
        var changed = entry.WithPdfSelection(PdfPageSelection.Parse("2", 3));
        Check(entry.CanSelectPdfPages && changed.Id == entry.Id && entry.PageRangeDescription == "全部页" &&
            changed.PageRangeDescription.Contains("第 2 页"), "A PDF range edit preserves identity without changing the old entry");
        var presentation = new PlaylistEntry("slides.pptx", pdf with { Title = "slides.pptx" });
        Check(!presentation.CanSelectPdfPages && presentation.PageRangeDescription == string.Empty,
            "A PPT converted to PDF is still excluded from page selection");
        Check(new PlaylistEntry("source.pdf", pdf).Id != entry.Id, "Repeated copies have independent selection identities");
    }

    public static void Rendering()
    {
        var bytes = PdfTests.Fixture();
        var document = new DisplayDocument("selected.pdf", DocumentKind.Pdf,
            [new DisplayPdf(bytes, PdfPageSelection.Parse("3, 2, 3", 3))]);
        const double dpi = 1.5;
        foreach (double zoom in new[] { 1d, 3d })
        {
            using var surface = RegressionTests.CreateSurface(document, 320, zoom, dpi);
            surface.Measure(new Size(320, 240));
            surface.Arrange(new Rect(0, 0, 320, 240));
            var renderer = surface.Document!;
            Check(renderer.PdfPageCount(0) == 3 && Math.Abs(renderer.CycleHeight - (800 * zoom + 3)) < 0.001,
                "Selection keeps the original total but only selected pages contribute to layout height");
            foreach (double offset in new[] { 0d, 160 * zoom - 20, 800 * zoom - 20 })
            {
                surface.SetOffset(offset);
                int width = (int)(320 * dpi), height = (int)(240 * dpi);
                var bitmap = new RenderTargetBitmap(width, height, 96 * dpi, 96 * dpi, PixelFormats.Pbgra32);
                bitmap.Render(surface);
                var pixels = new byte[width * height * 4];
                bitmap.CopyPixels(pixels, width * 4, 0);
                for (int y = 0; y < height; y++)
                {
                    double phase = (surface.Offset + (y + 0.5) / dpi) % renderer.CycleHeight;
                    if (new[] { 0d, 160 * zoom, 800 * zoom, renderer.CycleHeight }.Any(edge => Math.Abs(phase - edge) < 2)) continue;
                    var expected = phase < 160 * zoom ? Colors.Blue : phase < 800 * zoom ? Colors.Yellow : Colors.RoyalBlue;
                    int pixel = (y * width + width / 2) * 4;
                    Check(Math.Abs(pixels[pixel] - expected.B) < 8 && Math.Abs(pixels[pixel + 1] - expected.G) < 8 &&
                        Math.Abs(pixels[pixel + 2] - expected.R) < 8,
                        $"Selected pages retain original content and seams at DPI {dpi}, zoom {zoom}, phase {phase}");
                }
            }
        }

    }
}
