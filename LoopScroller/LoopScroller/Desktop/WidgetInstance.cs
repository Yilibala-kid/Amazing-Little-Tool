using System.Diagnostics;
using System.IO.Pipes;
using System.Text.Json;

namespace LoopScroller.Desktop;

internal sealed class WidgetInstance : IDisposable
{
    private readonly string _pipeName;
    private readonly Mutex _mutex;
    private readonly CancellationTokenSource _stop = new();
    internal bool IsFirst { get; }

    internal WidgetInstance(string instanceName = "LoopScroller.Widget")
    {
        _pipeName = $"{instanceName}.{Process.GetCurrentProcess().SessionId}";
        _mutex = new Mutex(true, @"Local\" + _pipeName, out bool created);
        IsFirst = created;
    }

    internal async Task ForwardAsync(string[] args)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        using var pipe = new NamedPipeClientStream(".", _pipeName, PipeDirection.Out, PipeOptions.Asynchronous);
        await pipe.ConnectAsync(timeout.Token);
        using var writer = new StreamWriter(pipe) { AutoFlush = true };
        await writer.WriteLineAsync(JsonSerializer.Serialize(args).AsMemory(), timeout.Token);
    }

    internal async Task ListenAsync(Action<string[]> received)
    {
        // This loop starts on the UI dispatcher; its callbacks stay on that dispatcher.
        var token = _stop.Token;
        while (!token.IsCancellationRequested)
        {
            try
            {
                using var pipe = new NamedPipeServerStream(_pipeName, PipeDirection.In, 1,
                    PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                await pipe.WaitForConnectionAsync(token);
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
                timeout.CancelAfter(TimeSpan.FromSeconds(5));
                using var reader = new StreamReader(pipe);
                string? message = await reader.ReadLineAsync(timeout.Token);
                if (message is { Length: < 65536 } && JsonSerializer.Deserialize<string[]>(message) is { } args)
                    received(args);
            }
            catch (Exception ex) when (ex is OperationCanceledException or IOException or JsonException) { }
        }
    }

    public void Dispose()
    {
        _stop.Cancel();
        _stop.Dispose();
        if (IsFirst) _mutex.ReleaseMutex();
        _mutex.Dispose();
    }
}
