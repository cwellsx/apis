using System;

namespace Core
{
    static class Logger
    {
        // write to stderr not stdout because ElectronCgi.DotNet uses stdout for its I/O
        internal static void LogProgress(string message) => Console.Error.WriteLine(message);
        internal static void LogWarning(string message) => LogProgress($"WARNING: {message}");
        internal static void LogError(Exception ex) => Console.Error.WriteLine(ex.ToString());
    }
}
