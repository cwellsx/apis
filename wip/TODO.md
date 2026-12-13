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
- **Types with no namespace** -- one does exist: `Consts` is a type of the `Mono.Cecil` assembly with no namespace, so it
  is a child of the assembly itself. It changed nothing in the nodes or the calls, and shows up only in a popup -- see
  the first of the kept differences below.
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
  item's visible children and the drawn edges which touch it. An edge which is itself one call between two leaves has no
  rows, which is old's rule stated over the children rather than over the leaf type.
  The sample is three edges and seven nodes, named from assemblies which survive the .NET bridge rework, and with it the two
  implementations print the same popups but for the line below.
- **The render check** -- `withImages` was turned on for a step of `viewDotnet2`, and the images it wrote exist and match
  the old implementation's but for the format of the id: graphviz, the image map and the front end all accept `|` in a
  node id.
- **The pinned snapshots** are restored, with `withCallTokens` back on for the old run, so the oracle keeps its token lines
  and only the new run goes without them.

## Differences which are kept

One difference so far, found by widening the popup sample. The pinned popup snapshots are the old implementation's, so the
comparison shows it until the switch.

- **A type with no namespace, as a child.** `Consts` has no namespace and so is a child of the `Mono.Cecil` assembly, and
  the new popup lists it among the children of that closed assembly. Old's does not, because the children it gathers for a
  closed assembly are only namespaces -- though old would draw the type once the assembly was expanded, so the popup
  contradicts old's own graph.

The other line that sample showed -- a row naming `Mono` where old names `Mono.Cecil` -- is gone rather than kept:
`findNode` steps over a namespace which is expanded by default, because the view never shows such a namespace as a closed
box, so the row names what it reveals. That is old's answer, reached from the tree rather than from the `parents` table.

## Open

- **A row which names an assembly, and popups for the BCL groups.** No request reaches a row whose label is an assembly:
  that needs a group to be the end of an edge, which needs one collapsed, which would mean a step collapsing `Core`. And
  the BCL groups (`.NET Framework`, `Microsoft`, `System`) cannot be popup nodes at all -- they are hidden, and only a
  visible or mixed node has a popup.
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
