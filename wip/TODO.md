# To do -- the dual-run comparison

The working list for running `viewDotnet` and `viewDotnet2` side by side, and the count of differences that are not
bugs.
[`REIMPLEMENTATION.md`](./REIMPLEMENTATION.md) stays the high-level note; this one is the checklist, and it is the
`wip/` note to read first when the comparison is resumed.
Delete it when the two implementations agree, or when every difference below has been decided and written down in the
place it belongs.

How the comparison runs, for reference:

- `npm run test-dotnet-view -w backend-test` drives one scenario through both implementations, by label and type, so
  the same steps apply to each.
- The old run writes `packages/backend-test/generated.dotnet/viewState`, the new one `.../viewState2`, with the same
  filenames, so the two folders can be compared in WinMerge.
- Flags in `packages/backend-test/test/dotnet.view.ts` decide what the new run writes: `withSnapshots`, `withImages`
  and `withCallTokens` are on for the old run only -- snapshots and the example files stay versioned, images cost a
  graphviz run each, and the token lines are not comparable (category 5).

## The six expected differences

Each is a difference that is not a defect in either implementation, or a gap in the comparison rather than in the code.
`Status` says whether it has actually been seen: three of the six have not, and if a later step produces nothing for
one of them, delete it rather than keep it as folklore.

### 1. Type arguments

The old schema materialises a row for every combination of caller level and callee level, and also attributes a call to
**each type the called generic method was instantiated with** (`packages/backend/src/sqlDotnet/insertCalls.ts:87-119`).
The new pipeline resolves only the callee's declaring chain, and `createDbCalls` drops `toSpecId`, so those edges
cannot exist.

- Status: **observed**, and confirmed against the database. At `calls-1` (non-clustered) the new file is a strict subset
  of the old: four edges missing and none added -- `Core -> Core.Output.Ids`, `Core.Application -> Mono.Cecil`,
  `Core.Id -> Core.Id.Methods`, `Core.Id.Comparers -> Core.Output.Ids`.
- Dealt with: documented for end users in [`TYPE-ARGUMENTS.md`](./TYPE-ARGUMENTS.md), which names the option that
  reproduces them.
- **Decided**: the option is deliberately wider than the old rule -- the arguments of the whole instantiation, the
  method's and its declaring type's -- so once it is implemented this category runs both ways. Old's four come back, and
  new-only edges appear wherever a constructed type carries the argument, which the old pass never read.
  Ordinary parameter types are out of scope on purpose, for the reasons in the option note.
- Consequence for the comparison: after the option lands, this category's expected diff is a few new-only lines, not
  zero. Record them once when it does; a line in the other direction at that point is a different cause.
- Parity on the way there: the old rule is narrower by exactly one hop, the declaring type's arguments, and it follows
  nested constructed types recursively. So the temporary narrowing is "skip the declaring type's arguments", never
  "skip generic types" -- the latter also drops the recursion and loses edges the old run has. The const, and the
  condition for deleting it, are in `createDbArgs.ts`.
- Progress: `createDbArgs` (`packages/backend/src/viewDotnet2/createDbArgs.ts`) materialises the arguments into `DbArgs`,
  beside `createDbCalls`' `DbCalls`, with `includeDeclaringTypeArguments` false. Nothing reads `DbArgs` yet.

### 2. Types with no namespace -- usually new-only edges

The old roll-up reaches the namespace level only through `typeNames.namespaceId`, and both passes that build it filter
on it being present (`insertCalls.ts:50` and `:140`). A nested type, and a type in the global namespace, therefore has
no namespace-level row -- while the new resolver walks the item tree and stops at whatever node is above the type.
Expect edges the new implementation draws and the old does not, wherever such a type is the endpoint and its container
is the drawn node.

- Status: **not observed** at `calls-0` or `calls-1`; both steps draw no types yet. Look from `calls-2` onwards, where
  namespaces are expanded and types appear.

### 3. The `mixed` flag

The old rule marks a node when it differs from its **parent**; the new one marks it when any child differs from it,
recursively (`packages/backend/src/viewDotnet2/getNodes.ts:52`), which is a subtree that is not all of one visibility.
Where the two disagree, one of them was wrong, so this category is "settle which is right" rather than "accept".

- Status: **not observed**: `calls-0.nodes.txt` and `calls-1.nodes.txt` are identical.
- Where it will show: the first step that hides or reveals part of a subtree, i.e. `calls-4` (hide `System.Collections`)
  and `calls-5` (reveal the `Core` namespace).
- Read the flag from `printForest`: `x` visible, `-` mixed, `.` hidden in all its ancestors.

### 4. A namespace alone in the first layer, in the clustered variant only

The old view expands such a namespace by default (`packages/backend/src/viewDotnet/createDotnetViewState.ts:38` via
`defaultExpandedNamespaces`), so an assembly opens onto what is inside it rather than onto a single closed node.
`createItemStates` has no equivalent, so the clustered tree differs at the top and everything below it shifts.

- Status: **not compared yet**: only the non-clustered steps have been compared. The first look is
  `calls-clustered-0.nodes.txt`.
- This is the one expected difference that is likely a genuine omission rather than a choice; if it is, fix
  `createItemStates` and the category disappears.

### 5. Call token lines -- not comparable, by construction

A node id is `assemblyId|token` in the new implementation and a bare token in the old, because a metadata token is
unique only within its assembly. Every `(client server)` line under a call in `.calls.txt` therefore differs, which
says nothing about the model.

- Status: **settled by construction**: `printVisibleCalls` takes `includeTokens`, and it is off for both runs now.
- Consequence to undo: `printSnapshot` copies the comparison file, so turning tokens off for the old run also stripped
  them out of the two versioned snapshots (`snapshots/calls-6.calls.txt`, `snapshots/calls-clustered-6.calls.txt`).
  The pinned oracle should stay token-carrying -- the ids in it are the only record of the old node id format -- so have
  `printSnapshot` write its own `.calls.txt` with `includeTokens = true` rather than copy a file whose content depends
  on a comparison flag, and restore the two files (`git checkout -- packages/backend-test/snapshots`).
- Remaining check: the new run writes no images (`withImages: false` for `viewDotnet2`), so nothing yet proves that
  graphviz accepts `|` in a node id. Render `calls-0` once for the new implementation before the switch.

### 6. The `references` view -- coverage gap, not a difference

`dotnet.view.ts` still runs `viewTypes: ["calls"]` for both implementations, and the old view picks its leaf type per
view (`createDotnetViewState.ts:87-94`: a method for calls, an assembly for references). The new `getNodes`/`getEdges`
have a method leaf written in (`getNodes.ts:15`) and `DbCalls` is keyed by method ids, so the second view has no new
implementation to compare.

- Status: **not covered**: nothing about the references view has been tested in the reimplementation.
- Either implement it before the switch or state that the switch is calls-only.

## Classifying a new difference

Three questions, in this order, and the answer says where to look:

1. **Old-only or new-only?** A line the old file has and the new one lacks is a rule the old has and the new lacks:
   category 1 or 2, or the default expansion of category 4. A line the new file has and the old lacks means the new
   resolver is finer than the old roll-up: category 2 or 3.
2. **Is it in `.nodes.txt` or only in `.calls.txt`?** Only calls means `getEdges` and its `findNode`
   (`packages/backend/src/viewDotnet2/getEdges.ts`). Nodes means the state model (`createItemStates`) or the tree
   (`createDbItemTree`) -- and then everything downstream is affected too.
3. **Is the server node reachable from the callee's declaring chain?** If it is not -- no called method is declared in
   the node the edge points at -- it is an attribution rule, i.e. a type argument, and not a resolution bug at all.

Two traps worth remembering, both of which cost time already:

- `getEndpointName` (`test/utils/printVisibleCalls.ts:13`) prints a namespace and a type with the same dotted name
  identically, and an assembly, a group and a global type all print as their bare label. Read the node type from the
  `.nodes.txt` before reasoning about a name.
- The new file being a strict subset is a much stronger signal than a line count: no added lines means nothing moved,
  so the resolver agrees and only whole edges are missing.

## Done so far

- `calls-0` (nothing expanded), non-clustered: **identical**, both `.nodes.txt` and `.calls.txt`.
- `calls-1` (`Core` expanded), non-clustered: `.nodes.txt` identical; `.calls.txt` identical but for the four
  category 1 edges -- 73 of 77 edges agree, which is good evidence for `findNode`'s resolution.
- Token lines compared no longer (category 5).

## Next

- Compare `calls-2` to `calls-6`, non-clustered, looking for categories 2 and 3.
- Compare the clustered variant from `calls-clustered-0` on, looking for category 4 first.
- Decide the type arguments option: implement it, or record that the edges are deliberately not drawn.
- Consume `DbArgs` in `getEdges`, on the terms `DbCalls` is consumed by: the same assembly filters, the same `addEdge`,
  behind the option. Then compare `calls-1` again -- the four lines should come back and nothing else should change.
- Implement a provenance dump before doing more of this by hand: for each drawn edge, the old `calls` rows behind it
  and their level pair, which names the pass that created the row. The old row is self-describing -- `insertCalls.ts`
  creates one level pair per pass -- so it turns "why this line?" into a lookup instead of an investigation.
- Render one image from the new implementation (category 5) before the switch.
