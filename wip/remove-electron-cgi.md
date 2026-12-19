# Core.exe without electron-cgi

`electron-cgi` goes: it is unmaintained, `SECURITY-AUDIT.md` already flags it, and what it does for us is one
message in each direction over a process it launches itself.
`Core.exe` becomes a one-shot process which is told what to do on the command line.

## Decisions

- **The model is a file**, named with `--out`. Not stdout.
- **The log is stdout, and the log is the progress report.** There is no second kind of message: `Logger.LogProgress(assemblyName)`
  in `App.LoadAssemblies` already says which assembly has begun, so progress needs no new C# at all -- it needs stdout.
- **stderr is for exceptions.** `electron-cgi` owned stdout, which is the only reason `Logger` was written to stderr;
  with it gone the conventional shape is available, and the log moves to stdout where a log belongs.
- **`Logger` gets `LogProgress`, `LogWarning` and `LogError`**, each a `WriteLine` to its own stream, a warning being a
  kind of progress. `Logger.Write` goes, so no message is ever half a line.
- **A load is cancelled when its caller goes.** A model half-built for a window which has closed is worth nothing, and the
  process holding it is worth stopping.

The model is a file rather than stdout because:

1. It is the cache already.
   `createSqlDotnet` writes what `Core.exe` returns into `<dataSource>.json` in appData, and reads that file on the next
   open of the same folder.
   Returning the model through the pipe means it is written twice, and today it is parsed and prettified in between:
   `getAllFromCoreExe` parses the string, `onType` re-stringifies it with `JSON.stringify(all, null, " ")`, then writes
   it.
   For Core's own model that is 29 MB parsed, 29 MB stringified and 29 MB written, to produce a file `Core.exe` could
   have written first time.
2. There is no ceiling. `output.now/All.json` is 28.8 MB and `All2.json` 17.9 MB, and that is Core alone; an application
   worth mapping is bigger.
   A file has no buffer discipline to get right; a pipe means Node either holds the whole model in memory or pipes it to
   disk, which is the file with an extra hop.
3. stdout is the log, and the log is what the window shows while the work goes on, so it has to arrive a line at a time
   and stay readable.
   A 29 MB document on the same stream would have to be framed around the log or the log around it, and the lines the
   window wants would be sitting behind a document it does not read.
4. Failure says what it is. Node asks for `<json>.partial` and renames it on exit 0, so a killed process leaves no
   half-model in the cache; the exit code is the answer to "did it finish", where a pipe makes that a parse error.

What it costs: `Core.exe <dir> --out core.json` instead of `Core.exe <dir> > core.json`.
The debug path below writes `output.now/`, so there is still a way to see what one run produced.

This does not change what `Core.exe` does in memory: `ToJson` builds the string it builds today.
`JsonSerializer.SerializeAsync` over a stream is possible later if the model outgrows one string.

## The interface

```
Core.exe <directory> --out <filename>   what the app uses: reflect the directory, write the model to <filename>
Core.exe <directory>                    debug: write JSON and YAML to output.now
Core.exe --self                         debug: the same, with AppContext.BaseDirectory as the directory
```

`--out` is what chooses the mode: with it the run produces the one JSON file the app reads and nothing else, and without
it the run produces the `output.now` set for looking at.
`--self` is today's `--selfload`; today's `--selftest` goes with it, since it loads three directories, one of which
exists only on your machine.
Parsing is a directory or `--self`, plus an optional `--out <filename>`.

The exit code is the answer to whether the file is complete: 0 means it is, and anything else means it is not, with the
exception on stderr.
`Main` today catches the exception, writes it with `Console.WriteLine` and exits 0, which has to become
`Logger.LogError(ex)` and a non-zero code: a failure must not look like success, and the log must not be the stream an
exception arrives on.

## Logging

`Logger` as it now stands, with the one line which step 3 moves:

```csharp
internal static void LogProgress(string message) => Console.Error.WriteLine(message);   // -> Console.Out in step 3
internal static void LogWarning(string message) => LogProgress($"WARNING: {message}");  // rides on LogProgress
internal static void LogError(Exception ex) => Console.Error.WriteLine(ex.ToString());   // stays on stderr
```

Today all of it goes to stderr, because `electron-cgi` owned stdout -- which is what the comment in `Logger.cs` says.
`LogProgress` therefore writes to stderr until `electron-cgi` is gone, and step 3 flips that one line, so the call sites
are named once and the stream moves underneath them.

That is the whole of the progress report: `LogProgress(assemblyName)` in `App.LoadAssemblies` is a line per assembly as
it begins, and `Console.Out` flushes per line, so the line arrives while the decompiler is still going.
The lines around it are the log the window then shows too: `Core starting`, `Resolving System references...`, `done.`,
and the missing-assembly warning, which until now was only in the log file.

The call sites are settled as the maintainer wrote them: `LogProgress` for the log, `LogWarning` for what is odd but not
fatal -- the missing assemblies, a full-name mismatch, an unexpected method -- and `LogError` for exceptions, which only
`Main` writes. `returning json` goes with the handler in step 3.
`Logger.Write("Resolving System references... ")` is the reason `Write` goes: it is a partial line completed by the
`Log("done.")` after it, so it becomes `LogProgress("Resolving System references...")` and a `done.` line of its own.
`OwnedResolver` writes an empty line to separate a dump, which `LogProgress("")` still does; the window skips a blank
line rather than blanking the message it is showing.

## TypeScript

`dotnetFetch` keeps its name, its folder and both exports; it gains the process.

- `runDotnet.ts` -- `spawn(getCoreExePath(), args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })`, with
  `readline` over stdout, whose every non-blank line is passed to `onProgress` and to the app's `log`; stderr drained to
  the log and kept as a tail for the rejection; and `close` resolving on 0 or rejecting with that tail.
  No `shell`, so a path with spaces is passed as it is. A module-level set of the children still running is killed on
  `process.on("exit")`, so a run does not outlive the app.
- `getJson(directory, filename, onProgress)` -- runs `[directory, "--out", <filename>.partial]`, renames it when the child
  exits 0, deletes it when it does not, and returns nothing: the caller reads the file, as it already does for a fresh
  cache.
- `getWhen` -- unchanged, local since the last step.
- `dotnetConnection.ts` goes, with the dependency.

Which stream the progress arrives on changes mid-way, because the flip cannot happen while `electron-cgi` is still there:
steps 1 and 2 read stderr, and step 3 moves both ends to stdout together, which is where `LogProgress` writes after it.
Nothing else depends on the order, since the model is a file from step 2 onwards.

`createSqlDotnet` then has one path instead of two: get `when`, run `Core.exe` if the cache is missing or older, then
read `jsonFilename` with `readJsonT`.
The `isAll` assertion failing means the file is deleted rather than left to fail every open after it.

## The line in the window

`showProgress` is handed to `openDataSource` and redraws a text view, so the line is a callback built where the title is
known and then passed down: `openDataSource` threads `onProgress` through `getSelectedView`, `openFromDotnet`,
`createSqlDotnet`, `getJson` and `runDotnet`.
Each call to `showProgress` replaces what the window shows, so what it is handed each time is the whole message: the
callback appends the line to it and passes all of it, which is what the window needs to read as a log -- `Loading...`, then
one assembly after another, then `written: ...`.
The whole log is sent again per line, which is nothing beside a decompile until a directory holds hundreds of assemblies;
capping the message is the one-line change if that ever shows.
`runDotnet` skips a blank line, so the separator `OwnedResolver` writes into a dump does not blank the message.

## Lifetime, and why there is no cancel

There is no cancel gesture to hang cancellation on.
An open starts from the File menu, and the only ways to interrupt it are to close the window -- which quits the app on
Windows, so the process is going anyway -- or to start another open, which supersedes the first rather than cancelling
anything.
So the only lifetime handling is the kill on `process.on("exit")`: a child process outlives its parent on Windows unless
something kills it, and that is the one case which is plainly wrong.

Known and not fixed: two opens of the same directory which overlap write the same `<cache>.json.partial`, so the later run
can corrupt the earlier one's cache, and both contend for the database lock.
The cure, if it is ever wanted, is a set of runs keyed by output filename in `runDotnet`, killing the earlier one -- a few
lines, no signature changes.

## Tests

- `dotnet.slow.ts` is the only caller of `getJson` outside the app, and it passes a filename now.
- `dotnet.load.ts` opens `coreJson`, which never launches `Core.exe`, so it is unaffected apart from the `showProgress`
  arguments if the signatures grow.
- Nothing automated covers the spawn itself: it is `npm start` and a hand-check, unless we add a test which runs
  `Core.exe <dir> --out <file>` over a small folder and asserts the file is a model.

## Docs

`DATA-FLOW.md` and `INTERFACES.md` describe the edge as a conversation over `electron-cgi`, and `BACKEND.md` describes
`dotnetFetch` by its message; all three change.
`SECURITY-AUDIT.md` keeps a row for the package and is the maintainer's to change.

## Steps

1. C#: `Logger` becomes `LogProgress`, `LogWarning` and `LogError`, with `LogProgress` still writing stderr because
   `electron-cgi` owns stdout until it goes. **Done**: the maintainer renamed `Logger.cs` and the 19 call sites, the rest
   of this step is the command line in `Program.cs` -- `int Main` with the exit code, the three forms below, `--out`
   writing `ToJson(prettyPrint: true)`, and `--selfload`/`--selftest` gone with `launchSettings.json` moved to `--self`.
   Checked by hand against `Custom.Test/bin/Release/net8.0`: `--out` exits 0 with a model naming `Custom.Test` and
   `Custom`; the debug form exits 0 with the eight `output.now` files; a missing directory exits 1, writes no file, and
   puts `Input directory or file not found` on stderr; `--self --self` exits 1 with `Expected one directory`.
   `--self` is parsed and resolved but was not run to completion, since its directory is Core's own build output.
   The view test sampled `TestLoad`, which step 1 deleted: `dotnet.view.ts` now samples `Run` -> `WriteJsonToFiles`,
   which is the same call the old sample was, from a method which is still one of `Program`'s and so still visible at the
   step that expands it. The ten `calls-6.*` and `calls-clustered-6.*` pins are the ones which re-pin, since `SelfLoad`,
   `SelfTest`, `TestLoad` and `HandleArgument` left the model and `HandleArguments` and `Run` arrived.
   `Program` is now three methods: `Main` returns the exit code, `HandleArguments` parses and returns the directory and the
   file to write, and `Run` loads, writes one or the other, and logs where it wrote.
2. TypeScript: `runDotnet.ts` reading both streams as the log, `getJson` writing the file through `.partial` and a rename,
   `createSqlDotnet` reading it. **Done**: `getJson(directory, filename)` returns nothing, `dotnetConnection.ts` is now
   unreferenced and goes in step 3, `createSqlDotnet` has one path for both the fresh and the cached model, a cache which
   fails `isAll` is deleted rather than kept, and `dotnet.slow.ts` passes a filename -- `fileCorePrettyJson` went with the
   old pretty-writing, since `--out` writes indented JSON itself.
   Because `runDotnet` reads both streams, step 3 is then a C# change only: the log moves from stderr to stdout and
   nothing here needs to know. Verified: `type-check` green for `apis`, `backend-test` and `electron-app-test`, `eslint`
   and `prettier` clean, and the rename semantics `getJson` rests on checked with node (a target which exists is replaced
   and no `.partial` is left). Not run: `test-dotnet-slow`, which is the maintainer's.
3. Remove electron-cgi and flip `LogProgress` to stdout in the same step, because a stream which moves between two commits
   is a log which is missing in one of them. **Done**: `Listen` and its `json` handler gone, so no arguments is now an
   error rather than the server; `LogProgress` and `LogWarning` on `Console.Out` with `LogError` alone on `Console.Error`;
   the NuGet reference out of `Core.csproj`, and `Core/packages.lock.json` with it; `dotnetConnection.ts` deleted;
   `electron-cgi` uninstalled from `electron-app`, taking its `uuid` with it; and the three documents which described the
   bridge rewritten.
   Verified: `build-dotnet` clean, and by hand with the streams captured apart -- a successful `--out` run writes five
   lines to stdout and none to stderr, a missing directory writes none to stdout and the exception to stderr, and
   `ElectronCgi.DotNet.dll` is no longer in the output folder. `type-check` green for all three packages, `eslint` clean,
   and no mention of the package is left in `docs` or the root documents but `SECURITY-AUDIT.md`, which is the
   maintainer's.
   The model changes with it -- `ElectronCgi.DotNet` leaves the reference set and the loaded assemblies -- so the pins
   move again here, `references-0.*` for the first time. Re-pinning once after this step rather than twice saves a review;
   the view test fails until it is done either way.
   The view test's own steps lost a subject with it as well: `Microsoft` was never a group of its own, only a family of
   `Microsoft.Extensions` assemblies which electron-cgi was the sole client of, so the step which collapsed it now collapses
   `System.Text` -- another group of platform assemblies, drawn by the step before it, and holding `System.Text.Json`,
   which `Core` calls.
4. Cancellation: dropped, with the reasoning under "Lifetime, and why there is no cancel". The kill on `process.on("exit")`
   came with step 5 instead, since it is the one case which matters.
5. The line in the window. **Done**: `onProgress` from `openDataSource` down through `getSelectedView`, `openFromDotnet`,
   `createSqlDotnet` and `getJson` to `runDotnet`, which passes stdout's non-blank lines to it; the title stays
   `Loading <path>` and the message accumulates, since each `showProgress` replaces what is in the window. `dotnet.slow.ts`
   passes `console.log`, which is the only place the plumbing can be seen without launching the app. `type-check` green
   for all three packages, `eslint` and `prettier` clean.

## Left for the maintainer

1. Re-pin the ten `calls-6.*` and `calls-clustered-6.*` snapshots: run `test-dotnet-slow` first, because `dotnet.view` reads
   `core.json` as it stands and only `test-dotnet-slow` regenerates it from the current build; then delete the pins and run
   `test-dotnet-view`.
2. `SECURITY-AUDIT.md` still lists `electron-cgi` in its table and its evaluations; root documents are the maintainer's.
3. `vscode-ext` bundles the same backend source and should be built once with `webpack`; it never started `Core.exe`, so
   nothing there behaves differently.
