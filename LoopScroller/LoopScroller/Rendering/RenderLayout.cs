using System.Windows;
using LoopScroller.Models;

namespace LoopScroller.Rendering;

// The complete set of values that determine a renderer's layout and resolution.
internal readonly record struct RenderLayout(double Width, double Zoom, DpiScale Dpi)
{
    public double GetPageWidth(IReadOnlyList<DisplayDocument> documents) =>
        documents.Any(document => document.Kind is DocumentKind.Image or DocumentKind.Pdf)
            ? Width * Zoom : Width;

    public static double GetContentWidth(double width, double zoom) => width * Math.Max(1, zoom);
}
