# Documentation which describes the replaced implementation

Pass one of two: every file under `docs/` was read and is noted here with either what to change or that nothing needs to change.
Pass two applies it to the documents; this file is then deleted.
`docs/MORE/` does not exist -- the archive is at the repository root -- and the files at the root (`README.md`, `ROADMAP.md`,
`AGENTS.md`, `TODO.md`) are the maintainer's and out of scope.

Three kinds of item, and only the first is the task:

- **wrong now** -- the document describes `sqlDotnet`/`viewDotnet` as the pipeline, or a mechanism which no longer exists at all.
- **right but short-lived** -- correct about `sqlDotnet2`/`viewDotnet2`, which M6 renames. Noted so the cost of a second edit is
  chosen rather than paid by accident.
- **defect found on the way**, unrelated to the rewrite.

## The one sentence most of these are a version of

The replaced pipeline aggregated at insert time: `insertCalls` wrote a `calls` row at every level, and `ancestors` and `parents` recorded
the tree so a query could read a level down.
The new one stores what `Core.exe` emitted and projects it in memory when a view is built -- `createDbItemTree` shapes the tree,
`getEdges` rolls a call up by walking parent links, `getNodePopups` reads the bundle it collected.
Almost every "wrong now" item below is that difference seen from a different document.

## architecture/BACKEND.md -- wrong now, and the most affected

- The storage table lists `sqlDotnet/` as the model's tables and has no `sqlDotnet2/`; `sqlCommon/` is described as what the stores
  share, which is now true only of the custom store.
- The views table lists `viewDotnet/` as the .NET view and has no `viewDotnet2/`.
- `viewCommon/` is described as "what the views share", which the new .NET view does not use at all: its tree and state are
  `createDbItemTree` and `createItemStates`.
- "The two are symmetric: `viewDotnet` reads `sqlDotnet` and `viewCustom` reads `sqlCustom`, and both read `sqlCommon`" -- the symmetry
  has gone, the .NET view reading its own pair of folders.
- Both mermaid diagrams name `sqlDotnet` and `viewDotnet`. They need the live folders, and M6 changes the labels once more.
- The rest -- presenter, image, orchestration, `dotnetFetch`, the support folders, the four dependency bullets -- is still true.
- One sentence worth **adding** where the design is described, because the note which argues it (`wip/M6-DELETION.md`, step 2) is going:
  the design saves **rows, not seconds**. The old schema materialised a `calls` row at every level, plus `ancestors` and `parents`, so
  its size grew with calls times depth; the new one stores a row per method-level call and rolls up in memory. That is the claim to
  make, and the load time is not worth quoting -- it is dominated by `Core.exe`, and `logApi` writes a file per API call named with its
  millisecond timestamp if the figure is ever wanted.
- Memory is the other half of that, and it is where the design trades one cost for another: the view state keeps the whole call list in
  memory while the view is selected (`createDbCalls`, with `createDbArgs` beside it), where the old one queried per render, twice per
  click. Again no figure, but the way to look is worth one line -- `process.memoryUsage()` in the main process after `global.gc()`, before
  and after opening a source, and two heap snapshots compared in the inspector to see which array holds it. The one number which would
  stay valid is MB per 10k nodes: the same on any machine, and it predicts the real installation.

## architecture/DATA-MODEL.md -- wrong now: the aggregation chapter is history

- "Aggregation ... the aggregation is precalculated when the data is inserted into SQL" -- no: the model is stored as `Core.exe`
  emitted it, with method-level calls, and the roll-up happens when a view is built.
- The `ancestors` section -- the table is not in the new schema. Its two jobs are the item tree's parent links and `createItemStates`,
  which clears a subtree by walking items.
- The `parents` section -- likewise gone, and with it `getEdgeLabels`.
- "Calls: `insertCalls` then rolls each side up through type, namespace and assembly" -- that table is gone. What survives is
  `createDbArgs`, which materialises "a call is also a use of this type" in memory, and is what `ui/TYPE-ARGUMENTS.md` is about.
- "Those ids are branded types ... in `packages/backend/src/id`" -- the brands the live path uses are in `sqlDotnet2/idTypes.ts`, and a
  node id text is `assemblyId|id`, not a packed number. `src/id` now serves the legacy path and the view ids, so verify before
  rewriting rather than assuming the sentence only needs a new path.
- Stray `&` before "Used in `insertParents.ts`", which goes with the section anyway.
- The rest -- metadata tokens, compiler-generated types, Microsoft assemblies, custom data -- is still true.

## architecture/DATA-FLOW.md -- wrong now, three places

- The ASCII diagram's last arrow, `sqlDotnet (createTables, insertAll) -> SQLite`, names the replaced store.
- "the model in `sqlDotnet` ... the schema the databases share in `sqlCommon`" -- the .NET store and `sqlCommon2`.
- "## Preprocessing on storage -- Two aggregations happen as the model is inserted" -- they no longer do. The chapter belongs to the
  render flow now, or moves to `DATA-MODEL.md`, which is where the reader is sent for what the data is.
- The rest -- `dotnetFetch`, one database per data source, the model written once with view state as the exception, the render round
  trip -- is still true.

## architecture/VIEW-STATE.md -- wrong now, and the largest single rewrite

- "the forest contains every node the view knows about, each marked visible or not" -- the new tree holds only what is expanded: a
  closed node carries no children and nothing below it is built.
- "A call is an edge when both of its endpoints are leaves, or when both are hidden inside nodes that are" -- the second half is the old
  `remapCalls`. The new view walks parent links up to the nearest drawn node instead.
- The clustering chapter, "A cluster's calls are the calls of the node it is clustered into. `remapCalls` rewrites each endpoint" --
  there is no remap: a cluster is an item, so the roll-up finds it without help.
- Node state, "That includes the nodes clustered into it, which are below it in the view but not in the ancestors table" -- the reason
  went with the table; the clearing is a walk of the item's children.
- The popup chapter is the whole old mechanism: `getEdgeLabels`, the `parents` table, `ParentKind`, and three hand-written queries. The
  new popup is a projection -- `getEdges` collects each edge's child pairs as it draws it, `getNodePopups` reads an item's children and
  the edges touching it, and `createItemLabels` names a row in full from `fullNames`.
- Two rules worth adding while it is being rewritten: a namespace alone in the first layer of its assembly is expanded by default, so a
  row names what it reveals rather than the namespace; and a row which is the edge's own two nodes is dropped, which is the rule the
  old view stated over the leaf type.
- The default-expanded rule should also say it applies **whether or not** namespaces are clustered, which is deliberately more than the
  old view, and that no test step exercises the difference.
- The references chapter is already current: it was rewritten with that view.

## architecture/SNAPSHOTS.md -- two corrections, one of them short-lived

- The file table should gain the references step's `.nodes.txt` and `.calls.txt`, and a note that the calls view currently writes into
  two folders, one per implementation.
- "the record of what that test case's output should look like, which the tests compare against" -- the tests do not compare: the run
  copies over the record, and what compares is `git diff` on the tracked file. Softening the sentence now and making it true in M6's
  step 4 is cheaper than making it true twice.
- `.calls.txt`, "each call's endpoint names, with the token pair below" -- true of the legacy run only, since the new one is printed
  without tokens (`withCallTokens`).
- The same row should say that two endpoints of different kinds can print the same name: `getEndpointName` prints a namespace and a type
  with the same dotted name identically, and an assembly, a group and a global type all as their bare label. Whoever reads one of these
  files needs that, and it outlives the dual-run.

## architecture/CONSTRAINTS.md -- one sentence

- "Popup data is preloaded with every render rather than fetched on demand, so the cost of both the queries and the payload grows with
  the number of visible edges" -- there are no per-render queries any more. The cost is the in-memory projection and the payload, and
  the assumption the sentence supports is unchanged.

## architecture/DOCUMENTATION.md -- one example, short-lived

- "`viewDotnet -> sqlDotnet` says which view reads which store" is the illustration of linking to a node rather than a cluster. The
  point survives; the names change at M6, so update them there rather than here.

## architecture/README.md -- one summary line

- Its entry for `DATA-FLOW.md` says "the aggregations on the way in, and what the roll-up guarantees". The aggregation no longer happens
  on the way in, so the line has to follow whatever `DATA-FLOW.md` does with that chapter.
- No document is added or removed by this work, so nothing else in the index changes.

## ui/GESTURES.md -- wrong now

- "Hover a **leaf** -- a method, or an assembly in the references view": the references view has no popups, so that clause goes and a
  leaf popup is a calls-view gesture.
- The two node-popup rows are marked **planned**, but the backend builds node popups. By this page's own definition that is **partial**:
  implemented in the backend, not reachable in the front end.

## ui/README.md -- wrong now, two sentences

- "A **closed** node carries no children -- `makeNodes` skips the children of a closed parent" -- `makeNodes` is `viewCommon`'s and now
  belongs to the custom and legacy views; the .NET view's equivalent is `getNodes`.
- "Popup data for closed nodes therefore comes from SQL, not from the tree" -- it comes from the item tree, in memory, and not from SQL.

## ui/TYPE-ARGUMENTS.md -- a decision rather than an edit

- It describes a setting which does not exist: `DotnetOptions` has `clusterNamespaces` and `clusterTypes` and nothing else, the argument
  edges are drawn unconditionally, and `createDbArgs.ts`'s `includeDeclaringTypeArguments = false` is the narrowing which matches the
  old view. Either wire the option, which retires that constant, or say in the document that it is planned.

## ui/INSPECTOR.md -- no change

- It describes deferred data, and every table it names -- `references`, `fullNames`, `calls`, `decompiled` -- exists in the new schema.
  The only thing worth adding is that `references` is now read by the graph as well as by the inspector that is waiting for it.

## Nothing to change

`architecture/INTERFACES.md`, `architecture/PACKAGES.md`, `architecture/TESTING.md`, `architecture/ELECTRON-APP.md`,
`architecture/ELECTRON-APP-BUILD.md`, `architecture/AUDIT.md`, `architecture/WHAT-NEXT.md`, `ui/NODES.md`.
Each was read in full; none names the replaced pipeline, and what they describe -- the contracts, the packages, the scripts, the build,
the policies, the front-end tree libraries -- did not change.

## Defects found on the way

- `ui/README.md` links `../MORE/` and `ui/INSPECTOR.md` links `../MORE/DETAILS.md`. `MORE/` is at the repository root, so both want
  `../../MORE/...`.
- `DATA-MODEL.md` has a stray `&` before "Used in `insertParents.ts`", which the rewrite of that section removes.

## How I would sequence it

- Apply the "wrong now" items **before** M6, or the rename rewrites half of these lines a second time.
- Where a sentence can avoid naming a folder, let it: `BACKEND.md`'s two tables are the only place a folder name cannot be avoided, and
  they are also the lines M6 will touch again.
- `SNAPSHOTS.md`'s claim about the tests comparing is the one item M6 fixes properly, in its step 4. Softening it now and making it true
  there is one edit each, rather than the same edit twice.
- `ui/TYPE-ARGUMENTS.md` is not a documentation fix at all if the option is wired, so decide that first and then write the file once.
