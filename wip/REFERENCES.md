# The references view

The second view `viewDotnet2` has to draw, and the first place the `references` table is used at all.

## What was found

`tables.references` is read by nothing -- not by `viewDotnet`, and not by the Inspector the UI documentation plans for it. The
references view is not empty, though: `viewDotnet` draws it from `tables.calls`, because `insertCalls` rolls every call up to assembly
level (`insertFromAssembly` and `insertToAssembly` in `sqlDotnet/insertCalls.ts`), and in this view an assembly is the leaf, so
`getCalls` picks those rows up as the edges.

So old draws the assemblies which **call** each other, and new draws the assemblies which **reference** each other. On the test dataset
the two agree exactly -- eight edges, the same pairs -- because every reference there is also a used one. In general they differ:

- a reference which no call uses is an edge of the new view and not of the old;
- a call resolved through a type forwarder can land in an assembly the caller does not reference, which old would draw and new would
  not.

The product intent is the reference itself -- `VIEW-STATE.md` says the view "draws references rather than calls" -- so the new rule is
the right one, and old's agreement here is a coincidence of the dataset rather than a model to copy.

## Decisions

- **Draw the references.** An edge per row of `tables.references`, between the two assemblies as drawn nodes.
- **No popups, of either kind.** An assembly is the leaf of this view, so an edge has nothing below it to explain, and the hover is not
  wanted. `GraphNodes` has the two popup fields optional, so they are simply absent.
- **One step in the test**, in the default state: which nodes the tree draws and which references become edges. Not a variant of the
  calls scenario, whose steps expand a type into methods and hide a group. It doubles as the comparison: the two folders' `.calls.txt`
  agree on this dataset, so a change to either rule shows up as a diff.

## The shape of it

- `createDbItemTree` takes the leaf type and stops at the assemblies when that is the leaf: `roots` and `mapItems` hold the trunk alone,
  which is the whole tree for this view.
- `getNodes` takes the leaf type too, because `isLeaf` was written as `Method`. Everything else in it is a conversion of items and
  filters nothing, so the tree it is given is the tree it draws.
- `createItemStates` is reused unchanged: the default-expanded-namespace scan sees no namespaces when assemblies have no children.
- `getEdges`, `DbCalls` and `DbArgs` do not apply -- rolling calls up to nodes has no analogue here -- so a small `getReferences` reads
  the two assemblies of each row and draws the ones which are visible at both ends, the rule `getEdges` applies to an edge.
- `createDotnetViewState` branches on the view type for the edges alone, so the two views differ in one thing.

## Open

- `createDbCalls` and `createDbArgs` are still read for this view, which does not use them. Once per view state rather than per render,
  so it is a known cost rather than a problem.
- Nothing draws type-level references -- the model holds assembly to assembly only -- so an edge cannot be explained further even if a
  popup were wanted later.
- `VIEW-STATE.md`'s chapter said the view has neither a popup nor a level below; it now also says where the edges come from, and that the
  tree stops at the assemblies.
