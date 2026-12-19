# Backend

The functional layers within the `backend` package: what each folder does, and how they depend on one another.
What the package shares with the front ends is `INTERFACES.md`.

## Storage

The tables the model lives in, and the stores that hold what changes as you work. Each is a SQLite database
through `sqlio`, and each folder here owns one kind of data.

| folder                                                      | its job                                                    |
| ----------------------------------------------------------- | ---------------------------------------------------------- |
| [`sqlDotnet/`](../../packages/backend/src/sqlDotnet/)       | the model's tables -- assemblies, namespaces, types, members, calls, full names, view states: `openSql`, `schema`, `insertAll` |
| [`sqlCustom/`](../../packages/backend/src/sqlCustom/)       | the custom data source's tables: `openSqlCustom`, `schema` |
| [`sqlCommon/`](../../packages/backend/src/sqlCommon/)       | what the .NET store shares with its view: `config`, `sqlBoolean`, `tableNames` |
| [`sqlAppConfig/`](../../packages/backend/src/sqlAppConfig/) | the settings store: `createSqlAppConfig`, `configCache`   |

`sqlAppConfig` is the odd one out: the front end opens it, and it shares nothing with the others but `sqlio`
and the contracts.

The .NET schema saves **rows, not seconds**. A call is stored once, as the pair of methods it is between, and the
roll-up happens when a view is built -- so the database grows with the number of calls rather than with calls times the
depth of the tree above them, and nothing is paid on the way in for an aggregation the view may not ask for.

The other half of that trade is memory rather than disk: while a view is selected the whole call list is held in memory
(`createDbCalls`, with `createDbArgs` beside it), which is what makes a click cost no query. It is measured in megabytes
per ten thousand nodes, a figure which is the same on any machine and predicts an installation larger than the test data.

## Views

A **view** is the part of the model a user has chosen to look at -- a selected node and what hangs below it --
together with the state recording which of it is expanded or hidden. `viewDotnet` builds one from the item tree,
which is its own: the tree, the nodes, the edges, the popups and the references view are all shaped there.
`viewCustom` builds one through `viewCommon`, which holds the forest and the node-state machinery it is written against.

The .NET view and the .NET store are a pair, and the pieces they share come from `sqlCommon`. The two clusters still
reach into each other as a whole -- a custom view reads the store beside it just as the .NET one does -- which is why
`sql*` and `view*` sit beside each other rather than one above the other.

| folder                                                  | its job                                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [`viewCommon/`](../../packages/backend/src/viewCommon/) | what the custom view is built from: `forest`, `makeNodes`, `makeSetNodeState`, `toNodeId` |
| [`viewDotnet/`](../../packages/backend/src/viewDotnet/) | the .NET view: `createDotnetViewState`, `createDbItemTree`, `getNodes`, `getEdges`, `getNodePopups` |
| [`viewCustom/`](../../packages/backend/src/viewCustom/) | the custom view: `createCustomViewState`                                                 |

## Presentation

A selected view becomes an **image** and a set of **nodes**. `presenter` does the conversion, and it is a
**facade**: it is handed a `SelectedView` -- dependency injection, the constructor being someone else's job --
and works through it without knowing whether it came from the .NET model or a custom one: the same events,
handled the same way, for either. `image` draws, which is the only thing that reaches GraphViz.

Neither knows what the interface does with the result, and `image` is a leaf: nothing but `presenter` reaches
it. It is also the one folder with a README of its own.

| folder                                                | its job                                                                                 |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [`presenter/`](../../packages/backend/src/presenter/) | a selected view becomes an image and a set of nodes: `createPresenter`                  |
| [`image/`](../../packages/backend/src/image/)         | drawing: `toDotFormat`, `renderImage`, `insertSvgMap`, `viz-js` -- and it has its own README |

## Orchestration

[`open/`](../../packages/backend/src/open/) holds the entry point, `openDataSource.ts`: it opens a store, has
the model built if it is not built already, constructs the selected view -- the one place that knows whether the
source is a .NET model or a custom one -- and hands it to `presenter` for the first view. It is called as
`openDataSource(dataSource, showProgress)` and branches to [`openDotnet/`](../../packages/backend/src/openDotnet/)
or [`openCustom/`](../../packages/backend/src/openCustom/), which hold the files that know about one kind of
store each. This is the only part of the backend that reaches into two clusters, which is why it sits above
them rather than in either.

It has one companion, [`dotnetFetch/`](../../packages/backend/src/dotnetFetch/), which is small enough to have
lived inside `openDataSource` and too significant to: it is the only place the .NET process is started, and it
does one thing with it -- runs `Core.exe` over a directory, has it write the model to a file, and passes on the
lines it prints while it works.
`getWhen` never starts the process at all: it dates the directory by the newest assembly in it, which is what the
cache is compared against, and it reads those file times itself -- a timestamp is a fact about the file system,
not about what reflection finds.

What it returns carries the store as well as the views: `OpenDataSource` has a `close`, which the selected view
implements as the schema's `done` and `close` -- the WAL flush and the handle. The app calls it when it replaces a
window's source and when the window goes, because a store left to the finalizer of a native handle keeps its page cache,
its WAL and its exclusive lock; a failure after the store is open is released inside `openDataSource` itself, which is
the only place that can still reach it.

## Support

Four folders support the others rather than forming a layer of their own, and have no dependencies of their
own: [`hello/`](../../packages/backend/src/hello/) is a probe, [`id/`](../../packages/backend/src/id/) is the
ids the custom source and the view state are written against, [`types/`](../../packages/backend/src/types/) holds types internal to the
backend, and [`utils/`](../../packages/backend/src/utils/) holds general helpers. Several of the folders above
use them, which is why they are left out of the diagram.

`id` deserves more than a word: it holds its branded types and the factories that make them, which is what stops an
assembly id being passed where a method id is wanted. The .NET model's own brands are in `sqlDotnet/idTypes`, beside
the metadata tokens they name.
`utils` is the general one, holding `assert`, `getOrThrow`, paths, fs and logging.

## How they depend on one another

- Data source selects the database.
- View state methods encapsulate the opened database tables.
- Presenter is constructed using an abstract view state.
- Presenter API is returned to the front end for I/O.

### Orchestration

```mermaid
flowchart TB
    frontEnd(["front end"])
    sqlAppConfig["sqlAppConfig"]

    subgraph orchestrator["orchestrator"]
        openEntry["open"]
        openDotnet["openDotnet"]
        openCustom["openCustom"]
        dotnetFetch["dotnetFetch"]
    end

    subgraph sql["sql*"]
        sqlDotnet["sqlDotnet"]
        sqlCustom["sqlCustom"]
        sqlCommon["sqlCommon"]
    end

    subgraph views["view*"]
        viewCommon["viewCommon"]
        viewDotnet["viewDotnet"]
        viewCustom["viewCustom"]
    end

    presenter["presenter"]

    frontEnd --> orchestrator
    orchestrator --> sql
    orchestrator --> views
    orchestrator --> presenter
    views --> sql
    frontEnd --> sqlAppConfig
```

### Run-time

```mermaid
flowchart TB
    frontEnd(["front end"])
    sqlAppConfig["sqlAppConfig"]

    subgraph sql["sql*"]
        sqlDotnet["sqlDotnet"]
        sqlCustom["sqlCustom"]
        sqlCommon["sqlCommon"]
    end

    subgraph views["view*"]
        viewCommon["viewCommon"]
        viewDotnet["viewDotnet"]
        viewCustom["viewCustom"]
    end

    presenter["presenter"]
    image["image"]

    frontEnd --> presenter
    presenter --> views
    presenter --> image
    views --> sql
    frontEnd --> sqlAppConfig
```

## What this picture leaves out

The barrels -- `index.ts` and the `contracts-*.ts` files beside it -- sit in `packages/backend/src` but are not
folders and not part of this structure. They are how the front ends reach in, which is `INTERFACES.md`. This
document is about the structure _inside_ the package.


