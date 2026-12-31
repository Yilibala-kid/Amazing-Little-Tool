using System.Globalization;
using System.Text;

namespace LoopScroller.Models;

// Human page numbers are one-based; native PDF page indices are zero-based.
public sealed class PdfPageSelection
{
    private readonly int[] _indices;
    public IReadOnlyList<int> PageIndices { get; }
    public string RangeText { get; }
    public int Count => _indices.Length;

    private PdfPageSelection(int[] indices)
    {
        _indices = indices;
        PageIndices = Array.AsReadOnly(indices);
        var ranges = new List<string>();
        for (int index = 0; index < indices.Length; index++)
        {
            int start = indices[index] + 1, end = start;
            while (index + 1 < indices.Length && indices[index + 1] == end) end = indices[++index] + 1;
            ranges.Add(start == end ? start.ToString(CultureInfo.InvariantCulture) : $"{start}-{end}");
        }
        RangeText = string.Join(", ", ranges);
    }

    public int IndexOfPage(int originalPageIndex) => Array.BinarySearch(_indices, originalPageIndex);

    public static PdfPageSelection Parse(string text, int totalPages)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(totalPages, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(totalPages, 5000);
        if (string.IsNullOrWhiteSpace(text)) throw new FormatException("请输入页码，例如 1-3, 6, 9-12。");
        if (text.Length > 50_000) throw new FormatException("页码输入过长，请简化范围。");
        try { text = text.Normalize(NormalizationForm.FormKC); }
        catch (ArgumentException exception) { throw new FormatException("页码包含无法识别的字符。", exception); }
        text = text.Replace('、', ',').Replace('–', '-').Replace('—', '-').Replace('−', '-');
        var pages = new bool[totalPages];
        foreach (string part in text.Split(',', StringSplitOptions.TrimEntries))
        {
            var ends = part.Split('-', StringSplitOptions.TrimEntries);
            if (ends.Length is < 1 or > 2 || !int.TryParse(ends[0], NumberStyles.None, CultureInfo.InvariantCulture, out int start) ||
                (ends.Length == 2 && !int.TryParse(ends[1], NumberStyles.None, CultureInfo.InvariantCulture, out _)))
                throw new FormatException("页码格式不正确，请使用 1-3, 6, 9-12 这样的格式。");
            int end = ends.Length == 2 ? int.Parse(ends[1], CultureInfo.InvariantCulture) : start;
            if (start < 1 || end < 1 || start > totalPages || end > totalPages)
                throw new FormatException($"这个 PDF 共 {totalPages} 页，请输入 1 到 {totalPages} 之间的页码。");
            if (end < start) throw new FormatException("页码范围的起始页不能大于结束页。");
            Array.Fill(pages, true, start - 1, end - start + 1);
        }
        return new PdfPageSelection(Enumerable.Range(0, totalPages).Where(page => pages[page]).ToArray());
    }
}
