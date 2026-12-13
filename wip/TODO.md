# To do -- the dual-run comparison

The handoff note for running `viewDotnet` and `viewDotnet2` side by side: what the comparison has settled, and what is
left.
[`REIMPLEMENTATION.md`](./REIMPLEMENTATION.md) stays the high-level note.
Delete this when the open list is empty.

How the comparison runs:

- `npm run test-dotnet-view -w backend-test` drives one scenario through both implementations, by label and type.
- The old run writes `packages/backend-test/generated.dotnet/viewState`, the new one `.../viewState2`, with the same
  filenames, so the two folders can be compared in WinMerge.
- Flags in `packages/backend-test/test/dotnet.view.ts` decide what each run writes: `withPopups` is on for both, and
  `withSnapshots`, `withImages` and `withCallTokens` are on for the old run only.

## Closed

- **Type arguments** -- the one difference the comparison found in the edges. Old attributes a call to the types the
  called generic method was instantiated with, which the new pipeline could not do; fixed by `createDbArgs`, which
  materialises those as `DbArgs`, and by `getEdges`, which consumes them on the same terms as calls.
  The rule is documented for end users in [`TYPE-ARGUMENTS.md`](./TYPE-ARGUMENTS.md).
- **Types with no namespace** -- expected to give edges the old roll-up could not reach, because both passes which build
  it filter on the type having one. No step produced one, so the two rules agree wherever the scenario looks.
  Closed as not observed rather than as impossible.
- **The `mixed` flag** -- expected to disagree once part of a subtree was hidden or revealed. `calls-4` and `calls-5`,
  which do exactly that, are identical, so the two computations agree on every node drawn.
- **Default-expanded namespaces** -- a real gap: the clustered variant opened `Core` onto a single closed node, where old
  opens the namespace in it. Fixed in `createItemStates`, where a namespace alone in the first layer of its assembly is
  now expanded by default, with the item tree as the source of truth. It is deliberately more than the old view in one
  respect -- the rule also applies when namespaces are not clustered -- and no step exercises that difference.
  The plan note is deleted.
- **Popups** -- the last feature gap: `GraphNodes.edgePopups` and `nodePopups` are optional, so the switch would quietly
  have lost every hover popup. Implemented in `viewDotnet2/getPopups.ts` as a projection of the tree and of the bundles
  `getEdges` collects as it draws: an edge popup is the child pairs one level below its two nodes, a node popup is its
  item's visible children and the drawn edges which touch it. `calls-6.nodePopups.txt` and `calls-6.edgePopups.txt` are
  identical between the two implementations, in both variants.
  The sample is one edge and four nodes, so it does not exercise a row which names a group, an assembly or a type argument
  -- see the first item below.

## Open

- **Widen the popup sample.** The scenario asks for popups at one step only (`dotnet.view.ts`, `expand Program node`):
  one edge between two collapsed namespaces and four nodes. Asking for a group (`.NET Framework`), an assembly, and an
  edge whose rows are assemblies would cover the other label kinds and the leaf case; it rewrites the two pinned popup
  snapshots, which is why it is a step of its own.
- **The render check.** With `withImages` false for the new run, nothing has yet proved that graphviz, the image map and
  the front end accept `|` in a node id. Turn images on for one step of `viewDotnet2` (`calls-0`) and look at the `.svg`.
- **The two versioned snapshots** lost their token lines when `withCallTokens` was turned off for the old run, and are
  still modified in the working tree: restore them (`git checkout -- packages/backend-test/snapshots`), and stop
  `copySnapshot` copying a file whose content depends on a comparison flag -- the old run should write its own `.calls.txt`
  with tokens, since the pinned oracle is the only record of the old node id format.
- **The references view** -- not covered by the comparison at all: the scenario runs `viewTypes: ["calls"]`, and the new
  `getNodes`/`getEdges` have a method leaf written in. Deferred: the switch can be calls-only, provided that is stated.
- **The type arguments option** -- documented as a setting but not implemented as one: the edges are drawn
  unconditionally, and `includeDeclaringTypeArguments` in `createDbArgs.ts` is still the temporary narrowing which matches
  the old view. Wiring the option is what retires that const.

## Node id text: keep `assemblyId|token`

The old implementation packed a node into one 64-bit number, which is why it carried `Id.AnyBigId`, `safeIntegers` and
19-digit texts like `4611686023812874241`. The new one is two decimal numbers joined by `|` (`sqlDotnet2/idText.ts:13`),
and the rest of the code already expects that shape: `edgeIds.ts:4-10` says a node id may contain `|` and that an edge id
is two of them joined by `||`; the renderer emits graphviz ids quoted (`toDotFormat.ts:62-69`), including cluster names
of `cluster_${id}`; and no front end selects an element by node id.

Neither text is readable, because the assembly part is a synthetic BoxedId: `4611686023812874241` hides which half is
which, while `0|4611686023812874241` at least shows the boundary.
So keep the separator rather than reintroducing packing: the packed form needs bigint to stay exact, hides the two parts
from anyone reading a log or an image, and makes the shape depend on a bit layout which is internal.
If the text should ever _be_ readable, the change is to the assembly's **name** -- `Core|4611686023812874258` -- which is
the direction [`REIMPLEMENTATION.md`](./REIMPLEMENTATION.md)'s addition 3 argues for anyway, and a product decision rather
than a parity fix.

## Classifying a new difference

Three questions, in this order, and the answer says where to look:

1. **Old-only or new-only?** A line the old file has and the new one lacks is a rule the old has and the new lacks. A
   line the new file has and the old lacks means the new resolver is finer than the old roll-up.
2. **Is it in `.nodes.txt` or only in `.calls.txt`?** Only calls means `getEdges` and its `findNode`. Nodes means the
   state model (`createItemStates`) or the tree (`createDbItemTree`) -- and then everything downstream moves too.
3. **Is the server node reachable from the callee's declaring chain?** If it is not -- no called method is declared in
   the node the edge points at -- it is an attribution rule, and not a resolution bug at all.

Two traps worth remembering, both of which cost time already:

- `getEndpointName` (`test/utils/printVisibleCalls.ts:13`) prints a namespace and a type with the same dotted name
  identically, and an assembly, a group and a global type all print as their bare label. Read the node type from the
  `.nodes.txt` before reasoning about a name.
- A new file which is a strict subset of the old is a much stronger signal than a line count: no added lines means
  nothing moved, so only whole edges are missing.
