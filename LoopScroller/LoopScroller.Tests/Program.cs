using LoopScroller.Loaders;
using LoopScroller.Scrolling;

if (args.Contains("--ppt-office"))
{
    using var watchdog = new Timer(_ => Environment.Exit(2), null, 300000, Timeout.Infinite);
    RunSta(() => PptTests.OfficeIntegration(args.Length > 1 ? args[1] : null));
    return 0;
}

if (args.Length == 2 && args[0] == "--document")
{
    using var watchdog = new Timer(_ => { Console.Error.WriteLine("FAIL: document test exceeded 90 seconds"); Environment.Exit(2); }, null, 90000, Timeout.Infinite);
    RunSta(() => RenderingTests.RealDocument(args[1]));
    RunSta(() => RegressionTests.RealDocumentWindow(args[1]));
    return 0;
}

if (args.Contains("--benchmark"))
{
    RunSta(PlaybackBenchmark.Run);
    return 0;
}

if (args.Contains("--soak"))
{
    int option = Array.IndexOf(args, "--soak-seconds");
    int seconds = option >= 0 && option + 1 < args.Length ? Math.Clamp(int.Parse(args[option + 1]), 10, 600) : 180;
    using var watchdog = new Timer(_ => { Console.Error.WriteLine("FAIL: stability test timed out"); Environment.Exit(2); }, null, (seconds + 120) * 1000, Timeout.Infinite);
    RunSta(() => StabilityTests.Run(seconds));
    return 0;
}

using var suiteWatchdog = new Timer(_ => { Console.Error.WriteLine("FAIL: suite exceeded 180 seconds"); Environment.Exit(2); }, null, 180000, Timeout.Infinite);
var tests = new (string Name, Action Run)[]
{
    ("TXT 常用编码", RegressionTests.Encodings),
    ("格式加载器分派", TestLoaderFactory),
    ("PPT 转换与缺少 Office 提示", () => RunSta(PptTests.ConversionContract)),
    ("循环位置回绕", TestLoopMath),
    ("低速滑条行程、定位和拖动", () => RunSta(RegressionTests.SpeedSliderTravel)),
    ("播放列表拖放位置", PlaylistTests.DragMath),
    ("DOCX 图文和表格", () => RunSta(RegressionTests.Docx)),
    ("TXT/Word 按视口宽度换行", () => RunSta(RegressionTests.FullWidth)),
    ("图片、PDF 和文字混排与衔接", () => RunSta(RenderingTests.FileSequence)),
    ("PDF 页面渲染与循环", () => RunSta(PdfTests.RenderAndLoop)),
    ("PDF 页范围解析", PdfPageSelectionTests.Ranges),
    ("PDF 所选页渲染", () => RunSta(PdfPageSelectionTests.Rendering)),
    ("窗口播放、缩放、全屏和文件切换", () => RunSta(RegressionTests.WindowLifecycle))
};

var selectedTests = tests.Where(test => (!args.Contains("--pdf") || test.Name.StartsWith("PDF ")) &&
    (!args.Contains("--window") || test.Name.StartsWith("窗口"))).ToArray();
var failures = new List<string>();
foreach (var test in selectedTests)
{
    try
    {
        test.Run();
        Console.WriteLine($"PASS  {test.Name}");
    }
    catch (Exception exception)
    {
        failures.Add($"{test.Name}: {exception.Message}");
        Console.WriteLine($"FAIL  {test.Name}: {exception}");
    }
}

int testCount = selectedTests.Length;
Console.WriteLine($"\n{testCount - failures.Count}/{testCount} tests passed.");
return failures.Count == 0 ? 0 : 1;

static void TestLoaderFactory()
{
    var cases = new (string Path, Type Loader)[]
    {
        ("picture.PNG", typeof(ImageContentLoader)),
        ("notes.txt", typeof(TextContentLoader)),
        ("letter.docx", typeof(DocxContentLoader)),
        ("book.pdf", typeof(PdfContentLoader)),
        ("slides.pptx", typeof(PptContentLoader))
    };
    foreach (var (path, loader) in cases)
        AssertEqual(loader, ContentLoaderFactory.GetLoader(path).GetType());
    AssertThrows<NotSupportedException>(() => ContentLoaderFactory.GetLoader("letter.doc"));
}

static void TestLoopMath()
{
    AssertEqual(25d, LoopMath.Advance(95, 30, 1, 100));
    AssertEqual(90d, LoopMath.Normalize(-10, 100));
    AssertEqual(0d, LoopMath.Advance(10, 20, 1, 0));
}

static void RunSta(Action action)
{
    Exception? captured = null;
    var thread = new Thread(() =>
    {
        try
        {
            action();
        }
        catch (Exception exception)
        {
            captured = exception;
        }
        finally
        {
            // Release each test thread's WPF native windows on their owning thread.
            var dispatcher = System.Windows.Threading.Dispatcher.FromThread(Thread.CurrentThread);
            if (dispatcher is not null && !dispatcher.HasShutdownStarted) dispatcher.InvokeShutdown();
        }
    });
    thread.SetApartmentState(ApartmentState.STA);
    thread.Start();
    thread.Join();
    if (captured is not null) throw captured;
}

static void AssertEqual<T>(T expected, T actual)
{
    if (!EqualityComparer<T>.Default.Equals(expected, actual))
    {
        throw new InvalidOperationException($"Expected '{expected}', actual '{actual}'.");
    }
}

static void AssertThrows<TException>(Action action) where TException : Exception
{
    try
    {
        action();
    }
    catch (TException)
    {
        return;
    }

    throw new InvalidOperationException($"Expected {typeof(TException).Name}.");
}
