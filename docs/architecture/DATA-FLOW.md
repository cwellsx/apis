# Data flow

Where the data comes from, where it goes, and how it is used. The two flows are the whole of it; everything
else in this documentation describes one stage of one of them. What the data *is* is `DATA-MODEL.md`.

## Where the data comes from

```
assemblies folder
  -> backend-dotnet (Core.exe): System.Reflection + ICSharpCode.Decompiler
  -> JSON (Reflected / All)
  -> dotnetFetch (TypeScript <-> .NET bridge)
  -> sqlDotnet (openSql, insertAll) -> SQLite
```

`Core.exe` reflects over a build or installation folder and decompiles what it finds, emitting JSON. How it
does that is its own business, described in `PACKAGES.md`; what matters here is the shape of what it emits and
what the backend does with it.

[`dotnetFetch`](../../packages/backend/src/dotnetFetch/) is the boundary: it starts `Core.exe` with the directory
to process and a file to write, and passes on the lines the process prints while it works.
Its other export, `getWhen`, dates the directory by the newest assembly in it for the cache to compare against,
and reads those file times locally: a timestamp is a fact about the file system, not about what reflection
finds.

## Where it's stored

Into **SQLite**, through [`sqlio`](../../packages/sqlio/src/): the model in
[`sqlDotnet`](../../packages/backend/src/sqlDotnet/), the pieces it shares with its view in
[`sqlCommon`](../../packages/backend/src/sqlCommon/), a custom data source in
[`sqlCustom`](../../packages/backend/src/sqlCustom/), and the settings in
[`sqlAppConfig`](../../packages/backend/src/sqlAppConfig/). One file per data source, named after a hash of
what was loaded -- so a second run over the same assemblies reuses the tables instead of rebuilding them.

**The model is written once**, and only read afterwards. The exception is the view state: which nodes are
hidden or expanded, and the options of the selected view, are written to their tables as you work -- in the
same database, which is why both survive a restart.

## Where the aggregation happens

Nothing is precalculated: the model is stored as `Core.exe` emitted it, with a call recorded once between the two
methods it is between, and the tree stored as the parent link each item carries.

The aggregation happens when a view is built, in memory -- a call is rolled up to the nearest node drawn above each of
its endpoints, so an edge is a bundle of calls rather than a row. That is why the backend walks relationships instead
of reading them, and `DATA-MODEL.md` describes what it walks.

## How it's used

```
selected view (dotnet / custom)
  -> viewState (forest of nodes + node state)
  -> presenter (createPresenter -> imageData)
  -> image (toDotFormat -> GraphViz via @viz-js/viz)
  -> SVG (with hit areas merged from the cmapx image map)
  -> IPC -> RendererApi.show -> Electron window or VS Code webview
```

UI events -- expand, collapse, filter, menu, options -- flow back through `PresenterApi`. Each is applied where
it belongs, to node state or to the view's options, both of which are stored in SQLite; the views are then
re-rendered and sent again. A batch of events may also ask for the menu items or the options as extra views,
which is how the options panel learns what was stored. One event answers without the re-render: a click on a
leaf asks for the node's details, and the presenter returns the new `details` view on its own.
