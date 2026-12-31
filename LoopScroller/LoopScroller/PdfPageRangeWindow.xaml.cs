using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Interop;
using System.Runtime.InteropServices;
using LoopScroller.Models;

namespace LoopScroller;

public partial class PdfPageRangeWindow : Window
{
    protected override void OnSourceInitialized(EventArgs e)
    {
        base.OnSourceInitialized(e);
        int dark = 1;
        _ = DwmSetWindowAttribute(new WindowInteropHelper(this).Handle, 20, ref dark, sizeof(int));
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(nint hwnd, int attribute, ref int value, int size);

    private readonly int _totalPages;
    private bool _ready;
    public PdfPageSelection? Selection { get; private set; }

    public PdfPageRangeWindow(string title, int totalPages, PdfPageSelection? selection)
    {
        _totalPages = totalPages;
        InitializeComponent();
        FileTitleText.Text = title;
        FileTitleText.ToolTip = title;
        TotalPagesText.Text = $"共 {totalPages} 页";
        PageRangeInput.Text = selection?.RangeText ?? string.Empty;
        AllPagesRadio.IsChecked = selection is null;
        SelectedPagesRadio.IsChecked = selection is not null;
        _ready = true;
        ValidateInput();
    }

    private void RangeModeChanged(object sender, RoutedEventArgs e) => ValidateInput();
    private void PageRangeTextChanged(object sender, TextChangedEventArgs e) => ValidateInput();

    private bool ValidateInput()
    {
        if (!_ready) return false;
        try
        {
            Selection = AllPagesRadio.IsChecked == true ? null : PdfPageSelection.Parse(PageRangeInput.Text, _totalPages);
            SelectionStatusText.Text = Selection is { } selected
                ? $"已选择 {selected.Count} 页 · 按原文件顺序播放" : $"播放全部 {_totalPages} 页";
            SelectionStatusText.Foreground = (Brush)FindResource("MutedForegroundBrush");
            ApplyRangeButton.IsEnabled = true;
            return true;
        }
        catch (FormatException exception)
        {
            SelectionStatusText.Text = exception.Message;
            SelectionStatusText.Foreground = (Brush)FindResource("ErrorBrush");
            ApplyRangeButton.IsEnabled = false;
            return false;
        }
    }

    private void ApplyRange_Click(object sender, RoutedEventArgs e)
    {
        if (ValidateInput()) DialogResult = true;
    }
}
