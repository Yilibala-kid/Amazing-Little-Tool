using System.Windows;
using System.Windows.Controls;
using LoopScroller;
using LoopScroller.Rendering;

internal static class DesktopWidgetTests
{
    internal static async Task WindowAsync(string path)
    {
        var widget = new MainWindow { ShowActivated = false, Opacity = 0 };
        try
        {
            widget.EnableDesktopWidget();
            widget.Show();
            await widget.LoadFileAsync(path);
            var surface = (LoopSurface)widget.FindName("Surface");
            var document = surface.Document;
            if (document is null || widget.WindowStyle != WindowStyle.None)
                throw new InvalidOperationException("The desktop widget opens files in fullscreen");

            widget.CollapseWidget();
            var tab = (Button)widget.FindName("WidgetTab");
            double offset = surface.Offset;
            if (!tab.IsVisible) throw new InvalidOperationException("Collapse exposes the desktop tab");
            tab.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            if (tab.IsVisible || surface.Document != document || surface.Offset != offset)
                throw new InvalidOperationException("Reopening the widget resumes at the same position");
        }
        finally { widget.Close(); }
    }
}
