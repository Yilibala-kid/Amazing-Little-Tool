using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace LoopScroller.Desktop;

// The desktop widget stays below applications; fullscreen playback uses the normal
// window band and the complete monitor bounds, including the taskbar area.
internal sealed class DesktopWindowLayer : IDisposable
{
    private const int WmWindowPosChanging = 0x0046;
    private const uint SwpNoZOrder = 0x0004;
    private readonly HwndSource _source;
    private bool _fullscreen;

    internal DesktopWindowLayer(Window window)
    {
        nint handle = new WindowInteropHelper(window).EnsureHandle();
        _source = HwndSource.FromHwnd(handle);
        _source.AddHook(WindowProc);
        // Hide from Alt+Tab as well as the taskbar, without disabling keyboard input.
        const int exStyle = -20;
        long style = GetWindowLongPtr(handle, exStyle).ToInt64();
        SetWindowLongPtr(handle, exStyle, new nint((style | 0x80) & ~0x40000));
        SetWindowPos(handle, new nint(1), 0, 0, 0, 0, 0x0010 | 0x0001 | 0x0002);
    }

    internal void SetFullscreen(bool fullscreen)
    {
        if (_fullscreen == fullscreen) return;
        _fullscreen = fullscreen;
        ITaskbarList2? taskbar = null;
        try
        {
            var type = Type.GetTypeFromCLSID(new Guid("56FDF344-FD6D-11D0-958A-006097C9A090"), throwOnError: true)!;
            taskbar = (ITaskbarList2)Activator.CreateInstance(type)!;
            taskbar.HrInit();
            taskbar.MarkFullscreenWindow(_source.Handle, fullscreen);
        }
        catch (COMException) { } // Explorer may be restarting; native sizing still works.
        finally { if (taskbar is not null) Marshal.ReleaseComObject(taskbar); }
        if (!fullscreen) SetWindowPos(_source.Handle, new nint(1), 0, 0, 0, 0, 0x0010 | 0x0001 | 0x0002);
    }

    private nint WindowProc(nint hwnd, int message, nint wParam, nint lParam, ref bool handled)
    {
        if (message == 0x0024 && _fullscreen && lParam != 0) // WM_GETMINMAXINFO
        {
            var monitor = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
            if (GetMonitorInfo(MonitorFromWindow(hwnd, 2), ref monitor))
            {
                var limits = Marshal.PtrToStructure<MinMaxInfo>(lParam);
                limits.MaxPosition = default;
                limits.MaxSize = new NativePoint { X = monitor.Bounds.Right - monitor.Bounds.Left, Y = monitor.Bounds.Bottom - monitor.Bounds.Top };
                limits.MaxTrackSize = limits.MaxSize;
                Marshal.StructureToPtr(limits, lParam, false);
                handled = true;
            }
        }
        if (message == WmWindowPosChanging && !_fullscreen && lParam != 0)
        {
            var position = Marshal.PtrToStructure<WindowPosition>(lParam);
            if ((position.Flags & SwpNoZOrder) == 0)
            {
                position.InsertAfter = new nint(1); // HWND_BOTTOM
                Marshal.StructureToPtr(position, lParam, false);
            }
        }
        return 0;
    }

    public void Dispose()
    {
        SetFullscreen(false);
        _source.RemoveHook(WindowProc);
    }

    [ComImport, Guid("602D4995-B13A-429B-A66E-1935E44F4317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface ITaskbarList2
    {
        void HrInit();
        void AddTab(nint hwnd);
        void DeleteTab(nint hwnd);
        void ActivateTab(nint hwnd);
        void SetActiveAlt(nint hwnd);
        void MarkFullscreenWindow(nint hwnd, [MarshalAs(UnmanagedType.Bool)] bool fullscreen);
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo { public int Size; public NativeRect Bounds, WorkArea; public uint Flags; }
    [StructLayout(LayoutKind.Sequential)]
    private struct MinMaxInfo { public NativePoint Reserved, MaxSize, MaxPosition, MinTrackSize, MaxTrackSize; }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowPosition
    {
        public nint Handle, InsertAfter;
        public int X, Y, Width, Height;
        public uint Flags;
    }

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static extern nint GetWindowLongPtr(nint hwnd, int index);
    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
    private static extern nint SetWindowLongPtr(nint hwnd, int index, nint value);
    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(nint hwnd, nint insertAfter, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")]
    private static extern nint MonitorFromWindow(nint hwnd, uint flags);
    [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetMonitorInfo(nint monitor, ref MonitorInfo info);
}
