# Snapshots

What the tests generate, where it goes, what each file is, and the one piece that is committed rather than
discarded.

## How to use

### Snapshots

The `snapshots` folder holds a version-controlled copy of the generated data from certain test steps -- the record of what those steps' output should look like, which the run compares against and fails on.
Pay attention if it shows up as a diff after you make a code change: the change either altered the output deliberately, in which case the pinned file is re-pinned and committed with it, or altered it when it should not have.
Re-pinning is done by deleting the pinned file: the next run finds it missing, writes it, and logs `pinned <filename>`.

### Generated

To keep an archive of a run, rename the folder, e.g. `generated.dotnet.20261121`, and Windiff can compare it
against the current run.

## Generated folders

Tests work with three folders under `packages/backend-test`: two `generated*` folders, gitignored -- visible in
the workspace, never in the repository -- and `snapshots`, which is version controlled. The generated paths are
chosen in `test/utils/paths.ts`, which is the only place to change them.

### `generated.dotnet`

The .NET test output -- the reflection data, the databases built from it, and the per-step sets of the calls
view (described under [Generated files](#generated-files)). Inside it, `db.jsonl` holds the JSONL files the
tests write and `loaded` the load test's printed lists.

### `generated.custom.*`

The custom-test output, one folder per test input: the suffix is the name of whatever input sits in the custom
input folder (`packages/backend-test/custom`), which is not version-controlled.

### `snapshots`

The folder is checked for whichever steps ask for it: the popup step of the calls view (`printViewState({ edges, nodes })`) in both variants of the cluster option, and the references view's initial state.
A step's `*.nodes.txt` (the tree) and `*.calls.txt` (the visible calls) are pinned, and so are the `*.edgePopups.txt` and `*.nodePopups.txt` it asked for (the rendered popups), but not its `.json`, `.map`, `.dot` or `.svg`.
The run writes its own copy of each of those into `generated.dotnet/viewState`, and the comparison is per file, so a failure names the file and the first line which differs.
The calls text holds the tokens as well as the names -- the pair of node ids on the line below each call -- so a change in how an id is written changes every pinned `.calls.txt`, which is what made the last re-pin a large diff.
Using the folder is described under [How to use](#how-to-use).

A gap in the popup sample: no request reaches a row whose label is an assembly, which needs a group collapsed, and a group which holds BCL assemblies is hidden, so it can be no popup node at all.
Widening the sample is one more step in the scenario, and it re-pins the files.

## Generated files

`test-dotnet-view` writes one set of files per step of the calls view -- `calls-0`, `calls-1`, ... -- and a second
set from the run with `clusterNamespaces` on -- `calls-clustered-0`, ... -- so that either variant can be compared
with the other, and with a previous run. Each set holds the same six files, and the case which is snapshotted also
holds the popup text files the snapshot asked for:

| File          | Contents                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------- |
| `.nodes.txt`  | the node tree, as `printForest` prints it -- the model's structure                           |
| `.calls.txt`  | the visible calls -- each call's endpoint names, with the token pair below, sorted by name   |
| `.json`       | `imageData`: the roots and the edges                                                        |
| `.map`        | the SVG hit areas                                                                           |
| `.dot`        | what the model is turned into before GraphViz lays it out                                   |
| `.svg`        | the laid out graph                                                                          |
| `.edgePopups.txt` | the requested edge popups -- each edge's two nodes, then one row per call bundled into it   |
| `.nodePopups.txt` | the requested node popups -- each node, then its children and its calls                     |

The references step writes two of those and no more, `.nodes.txt` and `.calls.txt`: its view is a set of assemblies and the references between them, so it has no cluster variant, and it is not turned into an image.

Two endpoints of different kinds can print the same name: `getEndpointName` prints a namespace and a type with the same dotted name identically, and an assembly, a group and a global type as their bare label. A name alone is therefore not enough to read a `.calls.txt` by, which is what the token pair below it is for.

The output is not versioned, deliberately. `.dot`, `.svg` and `.map` change whenever GraphViz moves a box, so
committing them would mean a diff nobody can review, and one that every regeneration rewrites. To see what a
change did, keep a copy of a `generated` folder from a run you trust and compare a later run with it -- WinMerge
on the two folders -- rather than with git.

## UI example

The exception is `docs/ui/example-calls.*`: the first snapshot of the calls view, which the test copies into the
repository because the UI documentation refers to it. It is a snapshot rather than a promise -- see
[`../ui/README.md`](../ui/README.md).

Not covered yet: the copied example is the initial state, which is a simple tree. A sequence of node state
updates which produced a complicated one would be better coverage.