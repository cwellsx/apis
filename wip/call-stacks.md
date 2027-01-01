# Callers -- the ancestor graph above a method, as a view

Status: draft, fourth review round. Nothing is implemented yet.

Revision 4 rebuilds the plan around the review point that the callers graph
should be a **view**: a row in the `views` table with its own view id and view
state, whose initial picture is the ancestor closure. The previous plans'
bespoke `CallersView` contract, its nodes/edges payload, its second graph pane,
and its node-click "browse upward" navigation are all gone -- and with them
the review's remark that the browse sentence was never asked for. A callers
view is created and selected exactly as "Assembly References" is, the centre
shows its graph, the left tree shows its checkboxes, and the existing
`getNodes`/`getEdges`/`renderImage`/`Graph.tsx`/`Nodes.tsx` all work unchanged.
The only new shape is the default visibility the view opens with (three rules,
below), and the only new contract is the `details` event.

Goal: from a method's details, open the ancestor graph of that method --
every method which calls it, transitively, each once -- as a view. Scope stops
at that view being selectable and browseable; the compiler-generated-method
filter that will remove `<Main>`-shaped rows is the user's own later task, and
showing the ancestor graph and the main graph side by side is a later stage.

## Yes, it is DbCallers

`DbCallers` (`packages/backend/src/viewDotnet/dbTypes.ts:58`, the unstaged
addition) is exactly the datum this needs, and its direction is already the
right one: keyed by the callee and valued by its callers --

```ts
export type DbCaller = { intra?: Id.MethodDefId[]; inter?: [Id.AssemblyId, Id.MethodDefId][] };
export type DbCallers = Map<Id.AssemblyId, Map<Id.MethodDefId, DbCaller>>;
```

`dbCallers.get(calleeAssembly).get(calleeMethod)` is the set of methods which
call it: the same-assembly callers are plain method ids (`intra`), the
cross-assembly ones carry their assembly (`inter`). Both halves come from the
`calls` table, whose `from` end is the caller and whose `to` end is the callee;
the two halves are disjoint by construction and each is unique, because
`createDbCalls` already reads the rows `DISTINCT` over those two ends.

What the feature needs from it, though, is no longer a bespoke node list. The
ancestor graph is one level up per hop, and several levels deep overall, so the
feature is two pieces on top of `DbCallers`:

1. build the index once (a sibling of `createDbCalls`), and
2. walk it once per callers view to compute the **closure** -- the set of
   methods which can reach the inspected method -- which then *is* the view's
   visible default.

## The ancestor closure is a set, not a nested tree

The review point held through every revision: if A calls B and C, and both B
and C call D, then A appears once in the ancestor graph, with an edge to B and
an edge to C. A recursive tree cannot express that -- a node has one parent
position, so sharing A across two branches forces either a repeat or a lie.

Modeling the graph as a view removes the difficulty instead of solving it for
one case. The closure is a **set of method ids**: one member per method, by
construction, with no parent position at all. The edges are not part of the
closure at all -- they are the model's own `calls`, drawn by the existing
`getEdges` between the nodes the view's visibility makes visible. A shared
ancestor keeps all its edges because the calls A->B and A->C are both in the
index and both drawn. The "reuse `Node` or invent a `Caller` type" question
from earlier revisions is gone with it: there is no new node type and no new
wire shape, because the nodes are the tree's own nodes and the graph is a view.

## The callers graph is a view

The model this app already has is made for exactly this. Concretely, from the
code:

- the `views` table holds one row per view -- `View = { id: Id.ViewId;
  viewType: ViewType; viewName: string }` -- and the dotnet insert already
  creates one row per view type ("Method Calls" and "Assembly References"),
  listed as radio items in the menu (`createDotnetSelectedView.getMenuItems`);
- node state is keyed by view id: the `isHidden` and `isExpanded` tables are
  indexed by `["viewId", "assemblyId", "id"]`, so a node can hold a different
  state in each view;
- the defaults a view opens with are functions in `createItemStates`
  (`defaultExpanded`, `defaultHidden`), and the storage is absence-is-default:
  writing a state equal to the default deletes the row, so a toggle that
  returns to the default needs no row.

So a callers graph is a view like any other, and the whole feature is one new
view type plus a routing seam:

- A new view type `"callers"` in `ViewType` (`packages/backend/src/
  sqlDotnet/viewType.ts`).
- Each callers graph is one **row** of the `views` table: `viewType:
  "callers"`, `viewName: "Callers of <method label>"`, and a new nullable
  column carrying the method the view stands on, so the view knows its subject
  (and survives a restart -- see Stage 4).
- Opening one is a `details` event for a method: the backend finds or creates
  that method's callers view, selects it (`config.setViewId`, the same switch
  the menu performs), rebuilds its view state, and re-renders. The centre then
  shows the ancestor graph; the left tree shows its checkboxes;
  `Nodes`, `Graph`, `getEdges`, popups and the presenter's `case "graph"`
  all behave as for any view.
- Returning to the calls graph is picking "Method Calls" from the menu.

The answer to "another pane in the centre" from the earlier review is, in this
design, the selected-view model: the callers view, when chosen, is what the
centre's graph pane and the left's tree pane show -- one view at a time, as
the app works today. A true second pane (callers graph and main graph visible
alongside each other) is a later stage: it needs the renderer to hold two
view panels and the graph/filter/details events to carry the view id they
mutate, and the backend to keep more than one live view state.

## The view's default visibility

A callers view opens with three rules, straight from the review:

- **All nodes are hidden and unexpanded by default.**
- **The methods which are callers are visible by default** -- the ancestor
  closure is exactly the set of methods the view starts with checked.
- **Every parent which contains a caller is expanded by default** -- the whole
  path from a closure method up to its root (group, assembly, namespace, type)
  is open, so each visible method has a box to sit in.

Because expansion only *reveals* children and visibility still *filters* them,
the picture is exactly the ancestor closure, nothing more: each closure method
draws as a leaf; its type, namespace, assembly and group draw as boxes that are
hidden themselves but hold a visible descendant -- the "mixed" visibility
(`isMixed` in `contracts/ui/node.ts`) which is precisely what `isVisibleOrMixed`
draws; and every non-closure method is absent. An empty closure draws an empty
message, as the calls view does when nothing is visible.

The three rules are also exactly what the existing storage is good at:
- they are the view's *defaults*, so no rows are written for them. The
  closure-driven defaults replace the two hard-coded functions in
  `createItemStates` with a per-view policy: "calls" and "references" keep
  today's behavior (everything visible and expanded except the
  `.NET Framework` group), "callers" uses the three rules.
- the round-trip stays absence-based: unchecking a closure method writes an
  `isHidden` row, checking it again deletes the row and the method returns to
  visible. The same holds for expanding a container. `resetNodeStates` (the
  menu's Reset) deletes a view's rows, so it restores the closure, not the
  empty graph.

The deeper the closure, the more containers on its paths are open by default.
That is the same "expanded to reveal its calls" shape the calls view takes on
a method the user explores; `maxImageSize` caps the drawn graph as always.

## New contracts

The view side of the wire is unchanged -- the answer to a details event is an
ordinary view switch, i.e. `nodes`, `image` and the updated `menuItems` (the
new view's radio entry), all existing view types. The only new contract is the
event:

```ts
// anyEvent.ts
// A click on a method mention inside the details pane. The id is the method
// whose callers were asked for.
export type DetailsEvent = { id: NodeId };
| { type: "details"; payload: DetailsEvent }
```

The event is a `details` event (a click on the details pane); what it produces
is a view switch, so there is no `callers` view type on the wire at all. The
shared verb names a click today and the leaf-details view already -- two
different switches (`on` vs `show`), as before, so they do not collide.

## Where the pieces sit

The construction sites follow the existing seams:

- `DbCallers` is view-independent, from the same `calls` tables as `dbCalls`,
  so the raw distinct-read is extracted into a small shared helper
  (`readDbCalls(tables)` in `viewDotnet`, new file or same module), `createDbCalls`
  uses it, and the table is read once. `createDbCallers` is a one-pass build from
  the same rows.
- `buildCallerClosure(root, dbCallers)` -- pure. A depth-first walk from the
  method under it (`dbCallers.get(asm).get(id)`, `intra` then `inter`),
  carrying the current path:
  - a caller already on the path is skipped -- a back-edge would make a method
    its own ancestor, and a cycle would never end;
  - otherwise the caller joins the closure set, and it is recursed into only
    when it is new (a revisited caller is a shared ancestor; its own callers
    were explored along its first branch).
  It returns the closure as a set of method ids. The edges are deliberately not
  part of this walk: they are the view's own drawn edges, from `getEdges` over
  the model's calls, so a shared ancestor keeps both its edges for free.
- `createCallersDefaults(closure, dbItemTree)` -- the three rules as functions:
  `isVisibleByDefault` is true exactly for the closure's methods; `isExpandedByDefault`
  is true exactly for the containers on a closure path (each closure method's
  parent chain -- type, namespace, assembly, group, found through
  `dbItemTree.mapItems` and parent pointers); everything else hidden and
  collapsed. This is the per-view policy a callers view hands to
  `createItemStates`.
- `createItemStates` stops hard-coding its two default functions and takes the
  view's policy: "calls" and "references" pass today's behavior (group/namespace
  rules included), "callers" passes `createCallersDefaults` over its closure.
  The absence-is-default storage, `setIsExpanded`/`setIsVisible`, reset, and the
  cached visibility shadow are untouched.
- `createDotnetViewState` already takes `viewType` and `viewId`; for
  `"callers"` it also needs the root method id, which it reads from the view
  row's new nullable column. It computes the closure
  (`buildCallerClosure(root, dbCallers)`), builds the policy, and passes it
  into `createItemStates`. `getLeafType("callers")` is `NodeType.Method` and
  the edge data is the calls view's (`getEdges` + popups): a callers view is a
  calls view whose default visibility shows one closure.
- `createDotnetSelectedView` gains `onDetailsEvent(id)`: find the existing
  callers view for that method (match `viewType == "callers"` and the root
  column) or `insertAuto` one (`viewName: "Callers of <label>"`); set
  `config.setViewId`; rebuild the view state with the root id; return true so
  the menu items are re-sent. The custom selected view stubs it, matching its
  other stubs.
- The presenter: `case "details"` calls `selectedView.onDetailsEvent(id)` and
  re-renders the graph plus the menu (`extraViews.push(showMenuItems())`), like
  the `menuItem` case does. The existing `case "graph"` is untouched: a method
  leaf click on the callers graph returns that method's details to the right
  column, exactly as it does on the calls graph.
- The root-method column on `views` is what lets a callers view know its
  subject when it is re-opened or the app restarts: its closure (and so its
  defaults) is recomputed from the current `DbCallers` each time the view
  state is built, and its `isHidden`/`isExpanded` rows persist under its
  view id as they always have.

## Behaviour spec

The layout as it stands: three panes -- the tree (aka filter), the graph, and
the details column, which a method leaf click on the graph fills. The new
behaviour is one more gesture on the details pane and one more view in the
menu:

- A method mention in the decompiled details text is clickable. Clicking it
  sends a `details` event (`DetailsEvent` with the method's nodeId).
- The backend finds or creates that method's callers view and selects it, as
  choosing "Assembly References" would: the centre graph shows the ancestor
  graph, and the left tree shows the same hierarchy with the closure's methods
  checked. The details column keeps the method text the click came from.
- The callers view opens with the three default-visibility rules, so the drawn
  graph is exactly the closure: methods who reach the inspected method, each
  once, clustered under their declaring types, namespaces and assemblies.
- The view is fully interactive like any other: expanding or collapsing a box,
  or checking or unchecking a checkbox, re-draws the graph normally -- that is
  the point of it being a view with its own state. Reset returns it to the
  closure defaults.
- Climbing higher is the same gesture that started this, not a special one: a
  method leaf click on the callers graph shows that method's details in the
  right column (the existing `case "graph"` flow), and a mention in that text
  opens that method's callers view.
- "Method Calls" from the menu returns to the calls graph. A callers view
  keeps its state and can be re-selected from the menu; re-clicking the same
  method mention re-selects its view and the current picture persists.
- Non-method mentions (a type's name in a body) are not clickable in this
  stage.
- Cycles end at the first repeat: a method never appears as its own ancestor.
- Short labels for now; `createDbFullNames` full names are a drop-in later.
- Compiler-generated rows -- the `<Main>` wrapper at the top of a Main
  ancestor graph -- appear as real caller nodes because the `calls` table
  contains them; the user's later compiler-method filtering will shrink them,
  and this plan does not wait for it.

## Stages

Small, reviewable, each type-checks and lints alone.

### Stage 1 -- `createDbCallers`

- Extract the distinct-calls read from `viewDotnet/createDbCalls.ts` into a
  small shared helper (`readDbCalls(tables): DbCall[]`, new file or same
  module), so `createDbCalls` and the new builder query the table once.
- New `viewDotnet/createDbCallers.ts`:
  `(tables: Sql.Tables): DbCallers` -- one pass over the shared rows, pushing
  each `from` end into the callee's `intra` (when
  `fromAssemblyId == toAssemblyId`) or `inter` (otherwise), using `getOrSet`
  for the two nested maps exactly as `createDbCalls` does.
- Export it from `viewDotnet/index.ts`.
- Nothing consumes it yet, so this stage is data plumbing only.

### Stage 2 -- `buildCallerClosure`

- New `viewDotnet/buildCallerClosure.ts` (pure, per the walk above): given a
  method id and `DbCallers`, return the set of methods which can reach it,
  cycles cut.
- Unit tests `packages/backend-test/test/buildCallerClosure.test.ts`, driving
  the pure walk with a hand-built `DbCallers`:
  - a chain (`A -> B -> M`): closure { A, B, M };
  - a fan with a shared ancestor (`A` calls `B` and `C`, both call `M`): A in
    the closure once;
  - a cycle (`A -> B -> A`) cut: nothing repeats A past itself;
  - an `intra` caller and an `inter` caller mixed.

### Stage 3 -- per-view default visibility

- Rename/extend the shape `createItemStates` receives so empty fields mean
  "default". The two hard-coded functions become a view policy parameter.
  "calls" and "references" close over today's behavior unchanged; "callers"
  is the new policy -- `dbViewState` and the absence-is-default storage are
  untouched, so `setIsExpanded`/`setIsVisible` still delete the row when the
  value equals the new default.
- New `viewDotnet/createCallersDefaults.ts`: `(closure, dbItemTree) => policy`
  per the three rules. The visible set is the closure's method ids; the
  expanded set is every container on a closure path (each method's parent
  chain through the item tree); everything else hidden and collapsed -- which
  is the default anyway once the policy is in place.
- Tests: given a hand-built `dbItemTree` and closure, the policy marks exactly
  the closure visible, exactly the parents on its paths expanded, and a row
  written and deleted for a toggled-away-then-back node (round-trip via the
  existing `setItemState` path is covered by the item-states tests already
  there; a small addition asserts the callers policy's round-trip).

### Stage 4 -- the callers view

- `sqlDotnet/viewType.ts`: `type ViewType = "calls" | "references" | "callers"`.
- `sqlDotnet/schema.ts`: give `View` a nullable column for the method the view
  stands on (the root method id, as text, matching how node ids are text) and
  bump `schemaVersion`; the `views` row sample and the dotnet `insertAll`,
  which inserts one view per type, gain the column (null for the two existing
  views; a callers view is created on demand, not at insert).
- `viewDotnet/createDotnetViewState.ts`: `getLeafType("callers")` is
  `NodeType.Method` and the edge data branch is the calls view's. The function
  takes the root method id for callers views, computes
  `buildCallerClosure` over `createDbCallers`, builds the policy with
  `createCallersDefaults` and the item tree, and passes it to
  `createItemStates`.
- `openDotnet/createDotnetSelectedView.ts`: `onDetailsEvent(nodeId)` --
  find-or-create the callers view for that method (match by `viewType` and the
  root column), `config.setViewId`, rebuild the view state with the root id,
  return true so the menu is re-sent. `selectedView` interface gains the
  method; the custom selected view stubs it.
- `presenter/createPresenter.ts`: `case "details"` calls
  `selectedView.onDetailsEvent(event.payload.id)`; if it returns true,
  `extraViews.push(showMenuItems())`. The graph re-render at the end of the
  loop is the ordinary one -- nothing else changes.
- Integration tests in `backend-test`:
  - building a callers view for the fixture's `Main` yields visible leaves
    exactly the closure (the `<Main>` row included until the later filter);
  - a `details` event through the presenter for that method returns `nodes`,
    `image` and the `menuItems` containing the new "Callers of ..." radio;
  - the view's defaults survive a recreate (same view id, closed and re-opened
    DB): the closure is recomputed and the picture is the same.

### Stage 5 -- the renderer

- `details/Details.tsx`: an optional prop
  `onDetailsClick?: (nodeId: NodeId) => void` (the host-call discipline of
  `Graph.tsx`: the component does not touch `mainApi`). Marked spans whose
  `type === NodeType.Method` get `onClick` calling it with
  `textToNodeId(span.nodeId)` and a `.clickable` class (pointer cursor). When
  no handler is passed the pane is exactly what it is today, so the existing
  `details.test.tsx` does not move.
- `App.tsx` wires it to `on({ type: "details", payload: { id } })`; the
  `onEvent.ts` types gain `OnDetailsEvent`. Nothing else: `nodes`, `image` and
  `menuItems` already flow, and there is no callers pane, tab or state to add.

### Stage 6 -- verification and docs

- Renderer test: a method span in `Details` is clickable and reports its node
  (extend `details.test.tsx` or a new file).
- Run format, lint, and the two type-checks (`apis`, `electron-app-test`);
  the maintainer runs the suites.
- Manual check in the running app: open a method's details, click one of its
  callee mentions; the menu gains "Callers of ...", the view is selected, the
  centre shows the ancestor graph, the left tree shows its closure checked,
  the details text did not move; expand/collapse and a checkbox toggle work;
  a method leaf click shows that method's details; "Method Calls" returns to
  the calls graph; re-selecting the callers view restores the picture.
- If a doc record is wanted, a few lines in `docs/ui/INSPECTOR.md` under the
  "In and out calls ... now:`calls` and the new `callers` graph" heading --
  flag in review whether to do it now.

## Validation

- The `buildCallerClosure` unit tests are the proof of the graph rules (chain,
  shared-A dedupe, cycle cut, inter/intra). The `createCallersDefaults` test is
  the proof of the three visibility rules, and the item-states round-trip test
  proves toggling stays absence-based under the callers policy.
- Integration through the fixture: `Main`'s closure is
  {`<Main>`, `Main`, `Run`, ...} with `Main` reached from more than one place
  and drawn once; the details event returns the new view's `nodes`, `image`
  and a menu containing it.
- `renderImage` and `getEdges` are already bounded by `maxImageSize`, so the
  callers graph inherits the centre graph's guard rails.
- The DB gains rows (a view, and whatever the user toggles) exactly as any
  view does; nothing writes outside the existing state and views tables.

## Risks

1. **Menu length.** One "Callers of ..." entry per method visited. Keeping one
   view per method (find-or-create by the root column) bounds it to the
   methods actually inspected; pruning or grouping old callers views is a
   possible later stage, not this one.
2. **Rolled-up edges past the closure.** Every node the callers view draws has
   the whole model's calls drawn over it: a call from a closure method to a
   hidden method in the same type rolls up to the type's mixed box, and is
   true about the type but not about the ancestor relation. The fixture check
   decides whether that noise needs a closure-aware edge filter (prune to the
   closure's method-pairs) -- a later refinement, not a blocker, since the
   drawn nodes are exactly the closure either way.
3. **Persistence across a restart.** The callers view's node state rows and the
   `views` row (with the root column) persist, and its default policy is
   recomputed from the stored root id; if the model changed between sessions
   the closure may differ from the stored toggles, which surfaces as the
   normal "an unresolved state row" case the state tables already tolerate.
4. **Compiler-generated noise.** Graph tops will include `<Main>` and other
   generated shapes until the user's compiler-method work filters them. Nothing
   here depends on that work.
5. **A non-method id from the backend.** The renderer only clicks method spans;
   `onDetailsEvent` still asserts, and the assert failing loudly is the right
   failure mode.
6. **`details` as a shared verb.** The event (`on`) and the leaf-details view
   (`show`) share the word; they are separate exhaustive switches, and the
   presenter's two cases are next to each other so the difference stays
   visible.

## Open questions for review

1. **One callers view per method (proposed) or one per click.** Find-or-create
   matches the view model and bounds the menu; a fresh view per click keeps
   the graph pristine but grows the menu and duplicates state.
2. **Re-selecting an existing callers view** shows its persisted picture
   (proposed, mirrors picking any view from the menu) rather than re-seeding
   the closure from scratch. Reset is there if a fresh closure is wanted.
3. **Edge fidelity** -- accept the model's drawn edges as they come (proposed
   first) and decide on a closure-aware filter only if the fixture shows
   noise, or build the filter now.
4. **Naming** -- the menu entry is "Callers of <method label>"; the event
   names are `DetailsEvent` / `{ type: "details" }` per the reviews, producing
   a view switch rather than a `callers` view type.