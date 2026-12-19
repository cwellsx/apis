using System;

namespace Core
{
    static class Logger
    {
        // What the process says while it works -- progress and warnings -- is stdout, and an exception, which is the one
        // thing a caller looks for separately, is stderr
        internal static void LogProgress(string message) => Console.Out.WriteLine(message);
        internal static void LogWarning(string message) => LogProgress($"WARNING: {message}");
        internal static void LogError(Exception ex) => Console.Error.WriteLine(ex.ToString());
    }
}
