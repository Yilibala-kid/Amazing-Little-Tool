using System.IO;
using System.Reflection;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using DocumentFormat.OpenXml.Packaging;
using LoopScroller;
using LoopScroller.Loaders;
using LoopScroller.Models;
using LoopScroller.Rendering;
using LoopScroller.Scrolling;

internal static class RegressionTests
{
    public static void RealDocumentWindow(string path)
    {
        SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext());
        var frame = new DispatcherFrame();
        Exception? failure = null;
        Dispatcher.CurrentDispatcher.BeginInvoke(async () =>
        {
            var app = new App { StartDesktopWidget = false, ShutdownMode = ShutdownMode.OnExplicitShutdown };
            app.InitializeComponent();
            var window = new MainWindow { Opacity = 0, ShowActivated = false, ShowInTaskbar = false };
            int ticks = 0;
            var heartbeat = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(50) };
            heartbeat.Tick += (_, _) => ticks++;
            try
            {
                window.Show();
                heartbeat.Start();
                Console.WriteLine("Real window: opening DOCX");
                await window.LoadFileAsync(path);
                var surface = Element<LoopSurface>(window, "Surface");
                Check(surface.Document is not null, Element<TextBlock>(window, "StartStatusText").Text);
                Console.WriteLine($"Real window DPI: {surface.Document!.Dpi.DpiScaleY}");
                double before = surface.Offset;
                await Task.Delay(1500);
                Check(ticks >= 10 && surface.Offset != before, "UI heartbeat and automatic scrolling must progress");
                Call(window, "TogglePlayPause");
                double initialHeight = surface.CycleHeight;
                foreach (double zoom in new[] { 100d, 300d })
                {
                    Element<Slider>(window, "ZoomSlider").Value = zoom;
                    await (Task)Call(window, "RebuildLoopAsync")!;
                    // The slider's debounce can supersede our explicit rebuild.
                    // Wait for that actual generation, not just a canceled task.
                    await Task.Delay(250);
                    var pendingField = typeof(MainWindow).GetField("_renderCancellation", BindingFlags.NonPublic | BindingFlags.Instance)!;
                    for (int attempt = 0; attempt < 250 && pendingField.GetValue(window) is not null; attempt++)
                        await Task.Delay(20);
                    Check(pendingField.GetValue(window) is null, "Zoom rendering must finish");
                    Check(surface.Document is not null, "Zoom rebuild must succeed");
                    if (zoom == 300) Check(surface.CycleHeight > initialHeight * 2, "300% content must actually replace 100% content");
                    await CheckWheelAsync(window, playing: false);
                    // Exercise loaded-surface prefetch at every boundary, including tile 7.
                    var renderer = surface.Document!;
                    for (int i = 0; i < renderer.ChunkCount; i++)
                    {
                        surface.SetOffset(i * renderer.ChunkHeight);
                        await Task.Delay(1);
                    }
                }
                surface.SetOffset(0);
                SavePreview(surface, "real-docx-preview.png", (int)surface.ActualWidth, (int)surface.ActualHeight);
                Press(window, Key.Escape);
                Check(Element<Grid>(window, "StartPage").Visibility == Visibility.Visible, "Esc returns home");
                await window.LoadFileAsync(path);
                Check(surface.Document is not null, "Reopening the same document must work");
                Console.WriteLine($"PASS real window: load, scrolling, wheel, 300% zoom, every tile, Esc, reopen; {ticks} heartbeat ticks");
            }
            catch (Exception ex) { failure = ex; }
            finally { heartbeat.Stop(); window.Close(); app.Shutdown(); frame.Continue = false; }
        });
        Dispatcher.PushFrame(frame);
        if (failure is not null) throw failure;
    }

    private static void Check(bool condition, string message)
    { if (!condition) throw new InvalidOperationException(message); }

    public static void Encodings()
    {
        const string text = "hello 中文\r\n12345";
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var utf8 = new UTF8Encoding(encoderShouldEmitUTF8Identifier: true);
        Check(TextContentLoader.Decode(utf8.GetPreamble().Concat(utf8.GetBytes(text)).ToArray()) == text, "UTF-8 BOM");
        Check(TextContentLoader.Decode(Encoding.GetEncoding(54936).GetBytes(text)) == text, "GB18030");
        Check(TextContentLoader.Decode(Encoding.Unicode.GetBytes(text)) == text, "UTF-16 without BOM");
    }

    public static byte[] Png(int width = 4000, int height = 4)
    {
        var pixels = new byte[width * height * 4];
        for (int i = 0; i < pixels.Length; i += 4) { pixels[i + 2] = 255; pixels[i + 3] = 255; }
        var bitmap = BitmapSource.Create(width, height, 96, 96, PixelFormats.Pbgra32, null, pixels, width * 4);
        var encoder = new PngBitmapEncoder(); encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var memory = new MemoryStream(); encoder.Save(memory); return memory.ToArray();
    }

    public static void SpeedSliderTravel()
    {
        var theme = (ResourceDictionary)Application.LoadComponent(new Uri("/LoopScroller;component/Themes/Controls.xaml", UriKind.Relative));
        var slider = new SpeedSlider { Style = (Style)theme[typeof(SpeedSlider)], Minimum = 1, Maximum = 100 };
        var size = new Size(345, 48);
        slider.Measure(size);
        slider.Arrange(new Rect(size));
        var track = (Track)slider.Template.FindName("PART_Track", slider);

        double ThumbCenter(double speed)
        {
            slider.Value = speed;
            slider.UpdateLayout();
            return track.Thumb.TranslatePoint(new Point(track.Thumb.ActualWidth / 2, 0), track).X;
        }

        double start = ThumbCenter(1), lowEnd = ThumbCenter(10), end = ThumbCenter(100);
        double linearLowTravel = (end - start) * 9 / 99;
        Check(linearLowTravel > 0 && Math.Abs(lowEnd - start - 3 * linearLowTravel) < 0.01,
            "The 1–10 speed segment has three times its linear travel");
        Check(Math.Abs(track.ValueFromPoint(new Point((start + lowEnd) / 2, 24)) - 5.5) < 0.01 &&
            track.ValueFromPoint(new Point(0, 24)) == 1 && track.ValueFromPoint(new Point(size.Width, 24)) == 100,
            "Clicking the track returns actual speeds in both ranges");

        double target = ThumbCenter(15), origin = ThumbCenter(7);
        track.Thumb.RaiseEvent(new DragDeltaEventArgs(target - origin, 0) { RoutedEvent = Thumb.DragDeltaEvent });
        Check(Math.Abs(slider.Value - 15) < 0.01, "Dragging across 10 updates the logical speed continuously");
    }

    public static void FullWidth()
    {
        const int width = 720;
        foreach (var kind in new[] { DocumentKind.Text, DocumentKind.Word })
        foreach (double zoom in new[] { 0.5, 3 })
        {
            var document = new DisplayDocument("wide", kind,
                [new DisplayParagraph([new DisplayRun(new string('字', 120))]),
                 new DisplayParagraph([new DisplayRun(new string('W', 100))])]);
            using var surface = CreateSurface(document, width, zoom);
            surface.Measure(new Size(width, 400));
            surface.Arrange(new Rect(0, 0, width, 400));
            Check(surface.Document!.PageWidth == width && !surface.CanPanHorizontally,
                "Text-only playback wraps at the viewport width");

            var content = (Border)DocumentVisualBuilder.Build(document, width, zoom);
            content.Measure(new Size(width, double.PositiveInfinity));
            content.Arrange(new Rect(0, 0, width, content.DesiredSize.Height));
            foreach (TextBlock text in ((StackPanel)content.Child).Children)
            {
                var lastCharacter = text.ContentEnd.GetCharacterRect(LogicalDirection.Backward);
                Check(!lastCharacter.IsEmpty && lastCharacter.Right <= text.ActualWidth + 0.01,
                    "Long lines wrap inside the text column");
            }
        }
    }

    public static void Docx()
    {
        // Generate a real package; fixtures intentionally include formats missed by the old tests.
        var path = Path.Combine(Path.GetTempPath(), $"loop-regression-{Guid.NewGuid():N}.docx");
        try
        {
            using (var package = WordprocessingDocument.Create(path, DocumentFormat.OpenXml.WordprocessingDocumentType.Document))
            {
                var main = package.AddMainDocumentPart();
                var image = main.AddImagePart(ImagePartType.Png);
                var png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=");
                using (var stream = new MemoryStream(png)) image.FeedData(stream);
                string id = main.GetIdOfPart(image);
                var drawing = $"<w:r><w:drawing><wp:inline><wp:extent cx='952500' cy='952500'/><a:graphic><a:graphicData><a:blip r:embed='{id}'/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>";
                Put(main, $"""
                    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>
                    <w:p><w:pPr><w:pStyle w:val="CustomHeading"/></w:pPr><w:r><w:t>标题</w:t></w:r></w:p>
                    <w:p><w:pPr><w:pStyle w:val="Base"/></w:pPr><w:r><w:rPr><w:b w:val="0"/><w:i w:val="false"/><w:u w:val="none"/></w:rPr><w:t>before</w:t></w:r>{drawing}<w:r><w:t>after</w:t></w:r></w:p>
                    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>one</w:t></w:r></w:p>
                    <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>two</w:t></w:r></w:p>
                    <w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge w:val="restart"/></w:tcPr><w:p>{drawing}<w:r><w:rPr><w:b/></w:rPr><w:t>cell</w:t></w:r></w:p></w:tc></w:tr><w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/><w:vMerge/></w:tcPr><w:p/></w:tc></w:tr></w:tbl>
                    <w:sdt><w:sdtContent><w:p><w:r><w:t>wrapped</w:t></w:r></w:p></w:sdtContent></w:sdt>
                    </w:body></w:document>
                    """);
                Put(main.AddNewPart<StyleDefinitionsPart>(), """
                    <w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Base"><w:rPr><w:b/><w:i/><w:color w:val="AA0000"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="CustomHeading"><w:basedOn w:val="Base"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style></w:styles>
                    """);
                Put(main.AddNewPart<NumberingDefinitionsPart>(), """
                    <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>
                    """);
            }
            var document = new DocxContentLoader().Load(path, CancellationToken.None);
            var paragraphs = document.Blocks.OfType<DisplayParagraph>().ToList();
            Check(paragraphs[0].HeadingLevel == 2 && paragraphs[0].Runs[0].Bold == true, "Inherited heading style");
            Check(paragraphs[1].Runs.Count == 3 && paragraphs[1].Runs[0].Text == "before" && paragraphs[1].Runs[1].Image is not null && paragraphs[1].Runs[2].Text == "after", "Inline image order");
            Check(paragraphs[1].Runs[0].Bold == false && paragraphs[1].Runs[0].Italic == false && paragraphs[1].Runs[0].Underline == false, "Explicit false formatting");
            Check(paragraphs[2].ListMarker == "1." && paragraphs[3].ListMarker == "2.", "Ordered list numbers");
            var cell = document.Blocks.OfType<DisplayTable>().Single().Cells[0][0];
            Check(cell.ColumnSpan == 2 && cell.RowSpan == 2, "Merged cells");
            Check(cell.Blocks.OfType<DisplayParagraph>().Single().Runs[0].Image is not null, "Image inside table");
            Check(paragraphs.Last().Runs[0].Text == "wrapped", "Content controls");
            ImageCache.Prepare(document, CancellationToken.None);
            using var surface = CreateSurface(document, 900);
            surface.Measure(new Size(900, 900)); surface.Arrange(new Rect(0, 0, 900, 900));
            var firstFrame = new RenderTargetBitmap(900, 900, 96, 96, PixelFormats.Pbgra32);
            firstFrame.Render(surface);
            var corner = new byte[4]; firstFrame.CopyPixels(new Int32Rect(0, 0, 1, 1), corner, 4, 0);
            Check(corner[3] == 255 && corner[2] == 248, "The first arranged frame must show the Word page before any scroll event");
            SavePreview(surface, "word-preview.png", 900, 900);
        }
        finally { File.Delete(path); }
    }

    private static void Put(OpenXmlPart part, string xml)
    { using var stream = part.GetStream(FileMode.Create); using var writer = new StreamWriter(stream, new UTF8Encoding(false)); writer.Write(xml); }

    public static void WindowLifecycle() => DispatcherTest.Run(async () =>
    {
        var app = new App { StartDesktopWidget = false, ShutdownMode = ShutdownMode.OnExplicitShutdown };
        app.InitializeComponent();
        var window = new MainWindow(standardWindow: true) { Opacity = 0, ShowActivated = false, ShowInTaskbar = false };
        var textPath = Path.Combine(Path.GetTempPath(), $"loop-window-{Guid.NewGuid():N}.txt");
        var pdfPath = Path.ChangeExtension(textPath, ".pdf");
        try
        {
            File.WriteAllText(textPath, string.Join('\n', Enumerable.Repeat("循环播放和阅读位置", 60)));
            File.WriteAllBytes(pdfPath, PdfTests.Fixture());
            window.Show();
            await window.LoadFileAsync(textPath);
            var surface = Element<LoopSurface>(window, "Surface");
            Check(surface.Document is not null && window.WindowState == WindowState.Normal,
                "Opening a document starts windowed playback");

            Element<Button>(window, "PlayPauseButton").RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            var zoom = Element<Slider>(window, "ZoomSlider");
            zoom.Value = 300;
            await (Task)Call(window, "RebuildLoopAsync")!;
            var text = surface.Document!;
            Check(text.Layout.Zoom == 3 && text.PageWidth == text.Width && !surface.CanPanHorizontally,
                "Zoomed text wraps without horizontal panning");

            var wheel = new MouseWheelEventArgs(Mouse.PrimaryDevice, Environment.TickCount, -120)
                { RoutedEvent = Mouse.PreviewMouseWheelEvent };
            double destination = LoopMath.Normalize(surface.Offset + 120, surface.CycleHeight);
            surface.RaiseEvent(wheel);
            await FinishSeekAsync(surface);
            Check(Math.Abs(surface.Offset - destination) < 0.001, "Wheel advances paused playback");
            var beforeAppend = text.CaptureFileAnchor(surface.Offset);

            await window.AppendFilesAsync([pdfPath]);
            var mixed = surface.Document!;
            var afterAppend = mixed.CaptureFileAnchor(surface.Offset);
            Check(mixed.PageWidth == mixed.Width * 3 && surface.CanPanHorizontally &&
                afterAppend.FileIndex == beforeAppend.FileIndex && afterAppend.BlockIndex == beforeAppend.BlockIndex,
                "Adding a PDF sets the shared width and keeps the current paragraph");

            await window.JumpToFileAsync(1);
            Check(mixed.CaptureFileAnchor(surface.Offset).FileIndex == 1, "Jump selects the PDF");
            double fullHeight = surface.CycleHeight;
            await window.SetPdfPageRangeAsync(1, PdfPageSelection.Parse("2", mixed.PdfPageCount(1)));
            Check(surface.CycleHeight < fullHeight, "Only the selected PDF page plays");
            await window.RemoveFileAsync(1);
            Check(surface.Document!.PageWidth == surface.ActualWidth && !surface.CanPanHorizontally,
                "Removing the PDF restores text-only layout");

            Press(window, Key.F11);
            Check(window.WindowStyle == WindowStyle.None, "F11 enters fullscreen");
            Press(window, Key.F11);
            Check(window.WindowStyle == WindowStyle.SingleBorderWindow, "F11 returns to the standard window");
            await DesktopWidgetTests.WindowAsync(textPath);
        }
        finally
        {
            window.Close();
            app.Shutdown();
            File.Delete(textPath);
            File.Delete(pdfPath);
        }
    });

    private static T Element<T>(MainWindow window, string name) => (T)window.FindName(name);

    private static void Press(MainWindow window, Key key)
    {
        var args = new KeyEventArgs(Keyboard.PrimaryDevice, PresentationSource.FromVisual(window)!, 0, key)
            { RoutedEvent = Keyboard.PreviewKeyDownEvent };
        window.RaiseEvent(args);
    }

    internal static LoopSurface CreateSurface(DisplayDocument document, double width, double zoom = 1, double dpi = 1)
    {
        var surface = new LoopSurface();
        surface.SetDocument(RenderedDocument.CreateAsync(document, width, zoom, new DpiScale(dpi, dpi)).GetAwaiter().GetResult(), 0);
        return surface;
    }

    private static async Task CheckWheelAsync(MainWindow window, bool playing)
    {
        var surface = Element<LoopSurface>(window, "Surface");
        var speedSlider = Element<Slider>(window, "SpeedSlider");
        var zoomSlider = Element<Slider>(window, "ZoomSlider");
        double speed = speedSlider.Value, zoom = zoomSlider.Value;
        string buttonText = (string)Element<Button>(window, "PlayPauseButton").Content;
        var clock = typeof(MainWindow).GetField("_lastRenderingTime", BindingFlags.NonPublic | BindingFlags.Instance)!;
        clock.SetValue(window, TimeSpan.Zero);
        foreach (var delta in new[] { 120, -120, 30, -480, 12000 })
        {
            clock.SetValue(window, TimeSpan.Zero);
            double expected = LoopMath.Normalize(surface.Offset - delta, surface.CycleHeight);
            bool cached = surface.Document!.ViewportChunks(expected, surface.ActualHeight).All(surface.Document.HasChunk);
            var wheel = new MouseWheelEventArgs(Mouse.PrimaryDevice, Environment.TickCount, delta)
                { RoutedEvent = Mouse.PreviewMouseWheelEvent };
            // Exercise the real XAML event route, including wheel input over a slider.
            (delta == -480 ? (UIElement)speedSlider : surface).RaiseEvent(wheel);
            Check(wheel.Handled && Math.Abs(surface.TargetOffset - expected) < 0.0001, "Wheel updates the requested position immediately");
            await FinishSeekAsync(surface);
            // Playing frames can advance after the wheel target is committed while this await yields.
            Check(wheel.Handled && Math.Abs(surface.Offset - (playing ? surface.TargetOffset : expected)) < 0.0001,
                "Displayed content follows the latest wheel/playback target; paused wheel input stays exact");
            Check(speedSlider.Value == speed && zoomSlider.Value == zoom, "Wheel must not change speed or zoom");
            Check((string)Element<Button>(window, "PlayPauseButton").Content == buttonText, "Wheel must preserve play/pause");
            if (cached) Check((TimeSpan?)clock.GetValue(window) == TimeSpan.Zero, "Cached wheel input keeps the animation clock");
        }
        clock.SetValue(window, TimeSpan.Zero);
        double beforeFrame = surface.Offset;
        // WPF creates these internally; construct one to exercise an exact next-frame interval.
        var frameEvent = (RenderingEventArgs)Activator.CreateInstance(typeof(RenderingEventArgs),
            BindingFlags.Instance | BindingFlags.NonPublic, null, [TimeSpan.FromMilliseconds(50)], null)!;
        Call(window, "CompositionTarget_Rendering", window, frameEvent);
        double afterFrame = playing ? LoopMath.Advance(beforeFrame, speed, 0.05, surface.CycleHeight) : beforeFrame;
        Check(Math.Abs(surface.TargetOffset - afterFrame) < 0.0001, "Automatic playback continues from the wheel-adjusted position; paused playback stays paused");
        await FinishSeekAsync(surface);
        Check(Math.Abs(surface.Offset - surface.TargetOffset) < 0.0001, "The latest requested playback frame is displayed");
    }

    private static async Task FinishSeekAsync(LoopSurface surface)
    {
        var completed = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        void Changed() { if (!surface.IsSeeking) completed.TrySetResult(); }
        surface.SeekStateChanged += Changed;
        try { Changed(); await completed.Task.WaitAsync(TimeSpan.FromSeconds(10)); }
        finally { surface.SeekStateChanged -= Changed; }
    }

    private static void SavePreview(FrameworkElement element, string name, int width, int height)
    {
        var bitmap = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        bitmap.Render(element);
        var encoder = new PngBitmapEncoder(); encoder.Frames.Add(BitmapFrame.Create(bitmap));
        var directory = Path.Combine(AppContext.BaseDirectory, "qa"); Directory.CreateDirectory(directory);
        using var stream = File.Create(Path.Combine(directory, name)); encoder.Save(stream);
    }
    private static object? Call(MainWindow window, string name, params object[] args) =>
        typeof(MainWindow).GetMethod(name, BindingFlags.NonPublic | BindingFlags.Instance)!.Invoke(window, args);
}
