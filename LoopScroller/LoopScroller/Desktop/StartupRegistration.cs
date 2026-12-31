using Microsoft.Win32;

namespace LoopScroller.Desktop;

// The preference is separate from the Run entry so disabling startup survives future launches.
internal sealed class StartupRegistration(RegistryKey root, string executablePath)
{
    private const string SettingsPath = @"Software\LoopScroller";
    private const string RunPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string ValueName = "LoopScroller";

    internal string Command => $"\"{Path.GetFullPath(executablePath)}\" --startup";

    internal bool Initialize()
    {
        using var settings = root.CreateSubKey(SettingsPath, writable: true);
        var preference = settings.GetValue("StartWithWindows") as int?;
        using var run = root.OpenSubKey(RunPath);
        bool registered = run?.GetValue(ValueName) is string;
        // Respect a removed Run entry; repair the executable path only while startup is enabled.
        bool enabled = preference is null || (preference == 1 && registered);
        SetEnabled(enabled);
        return enabled;
    }

    internal void SetEnabled(bool enabled)
    {
        using var run = root.CreateSubKey(RunPath, writable: true);
        if (enabled) run.SetValue(ValueName, Command, RegistryValueKind.String);
        else run.DeleteValue(ValueName, throwOnMissingValue: false);
        using var settings = root.CreateSubKey(SettingsPath, writable: true);
        settings.SetValue("StartWithWindows", enabled ? 1 : 0, RegistryValueKind.DWord);
    }
}
