using System;
using System.IO;

using ElectronCgi.DotNet;

using Core.Output;
using Core.Serializer;
using Core.Application;
using Core.FullNames;

namespace Core
{
    class Program
    {
        // The exit code is the answer to whether the file is complete, which is what the model being a file makes it: 0 is
        // a file written in full, and anything else is a failure whose exception is on stderr
        static int Main(string[] args)
        {
            Test.SelfTest.Run();

            if (args.Length == 0)
            {
                // no arguments: the server, which electron-cgi speaks to
                Logger.LogProgress("Core starting");
                Listen();
                return 0;
            }

            try
            {
                var (directory, outFilename) = HandleArguments(args);
                Run(directory, outFilename);
                return 0;
            }
            catch (Exception e)
            {
                Logger.LogError(e);
                return 1;
            }
        }

        // The two things a run needs, from the command line: a directory to process -- or `--self` for the directory
        // Core.exe is in -- and the file to write, if the caller named one
        static (string directory, string? outFilename) HandleArguments(string[] args)
        {
            string? directory = null;
            string? outFilename = null;

            void SetDirectory(string value)
            {
                if (directory != null) throw new ArgumentException($"Expected one directory, found `{directory}` and `{value}`");
                directory = value;
            }

            for (var i = 0; i < args.Length; i++)
            {
                var argument = args[i];
                switch (argument)
                {
                    case "--self":
                        SetDirectory(AppContext.BaseDirectory);
                        break;
                    case "--out":
                        if (++i == args.Length) throw new ArgumentException("--out is followed by the filename to write");
                        outFilename = args[i];
                        break;
                    default:
                        if (argument.StartsWith('-')) throw new ArgumentException($"Unknown option: `{argument}`");
                        SetDirectory(argument);
                        break;
                }
            }

            if (directory == null) throw new ArgumentException("Expected a directory to process, or `--self`");

            return (directory, outFilename);
        }

        // The model of the directory, written either to the file the caller named -- the one JSON the app reads -- or as
        // the output.now set, which is there to be looked at rather than read by the app
        static void Run(string directory, string? outFilename)
        {
            var all = App.LoadAssemblies(directory);

            if (outFilename == null) WriteJsonToFiles(all);
            else File.WriteAllText(outFilename, all.ToJson(true));

            Logger.LogProgress($"written: {outFilename ?? outputDirectory}");
        }

        static void Listen()
        {
            var connection = new ConnectionBuilder()
                .WithLogging()
                .Build();

            connection.On<string, string>("json", directory =>
            {
                var all = App.LoadAssemblies(directory);
                Logger.LogProgress("returning json");
                return all.ToJson(false);
            });

            connection.Listen();
        }

        const string outputDirectory = @"output.now";

        static void FileWrite(string filename, string content) => File.WriteAllText(Path.Combine(outputDirectory, filename), content);

        static void WriteJsonToFiles(All all)
        {
            var allNames = new AllNames(all);

            Directory.CreateDirectory(outputDirectory);

            FileWrite("All.yaml", all.ToYaml(null, false));
            FileWrite("Assemblies.yaml", all.Assemblies.ToYaml(allNames, true));
            FileWrite("Methods.yaml", all.AssemblyMethods.ToYaml(allNames, true));
            FileWrite("Microsoft.yaml", all.MicrosoftAssemblies.ToYaml(allNames, true));

            FileWrite("All.json", all.ToJson(true));
            FileWrite("FoundCalls.json", all.AssemblyMethods.ToJson(true));

            FileWrite("All2.json", all.ToJson(false));
            FileWrite("FoundCalls2.json", all.AssemblyMethods.ToJson(false));
        }
    }
}
