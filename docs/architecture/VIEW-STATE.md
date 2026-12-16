# View state

How the backend turns the data into a view: the forest of nodes, the state each node carries, the clustering
that hides some of them inside others, and the popup that explains an edge. There are two kinds of view,
**calls** and **references**, and all but the last chapter here describes the calls view.

## The forest

A view is built as a forest: a trunk of groups and assemblies, and beneath it whatever is expanded. The tree is
shaped once per view (`createDbItemTree`), and a node's children are converted when it is expanded -- so a closed
node carries nothing below it, and nothing beneath it has been built.

The **leaves** are the nodes with nothing visible below them. They matter because the edges are drawn between
them: a call is an edge when each of its endpoints is either a leaf or hidden inside one. `getEdges` answers that
by walking parent links up from each endpoint to the nearest node which is drawn, rather than by rewriting the
calls -- see the clustering below.

A namespace that is alone in the first layer of its assembly is expanded by default, so that an assembly
reveals what is inside it rather than a single closed node. It is still an ordinary namespace: it can be
collapsed, and that is stored like any other state. The rule applies whether or not namespaces are clustered.

## Node state

Two things are stored per item, per view: whether it is hidden, and whether it is expanded. Both live in
SQLite, keyed by the view, so a view is restored as it was left, and both are read into memory once when the
view is built.

**State is inherited when it is absent.** An item with no stored state takes its parent's visibility, which is
what makes hiding a node hide everything below it without writing a row for each descendant. An item that has
been given a state of its own keeps it, which is what makes a partly-hidden subtree possible.

**Setting an item's visibility clears the stored state of everything below it**, so that the subtree follows
the node rather than each descendant keeping an opinion. That includes the items clustered into it: the
clearing walks the item's children (`createItemStates`), which reaches them without a table of ancestry.

## Clustering

Two options, `clusterNamespaces` and `clusterTypes`, make a namespace or a type a node *inside* the one which
declares it rather than a node in its own right. With namespaces clustered, `Foo.Bar.Baz` sits inside
`Foo.Bar` and is not a node at all unless that is expanded; with types clustered, a nested type sits inside
the type that declares it.

The tree is walked in the backend rather than in SQL, because its depth is not known in advance -- how deep a
cluster goes depends on what is expanded, not on the data.

**A cluster's calls are the calls of the node it is clustered into.** Nothing has to be remapped for that: a
cluster is an item like any other, so the walk in `getEdges` reaches it as the nearest drawn node above the
calls that pass through it.

## The popup

An edge is drawn between two nodes, but it stands for every call beneath them: it is a bundle. The popup is
what explains the bundle, and it is a projection of what drawing the edge collected rather than a query of its
own.

`getEdges` returns both halves of one walk: the edge ids the image is drawn from, and per edge the pairs of
children each call was rolled up from. A row names its child in full -- `createItemLabels` reads `fullNames`,
because a type or a method is abbreviated on the graph -- and the rows are sorted there, so that every front end
shows the same order.

Two rules shape the rows. **A row which is the edge's own two nodes is dropped**, since it says nothing the
header does not: that is the edge which is one call between two leaves, where there is nothing one level down on
either side. And **a level named below a node is what an expanded-by-default namespace reveals rather than the
namespace itself**, because the view never shows such a namespace as a closed box.

`getNodePopups` then reads the same walk from the other side: an item's children, which the tree already shaped
-- a closed node's item holds what it would reveal -- and the edges one endpoint at a time, which is what "the
calls of this node" means.

## The references view

The references view draws references rather than calls, so neither a popup nor a level below applies to it: its
leaf is an assembly, and an edge between two assemblies has nothing beneath it either. Which kind a view is, is
`ViewType` -- `"calls" | "references"` -- and the model carries one row per view it offers.

Its tree stops at the assemblies, which is what its leaf type says: `createDbItemTree` returns the trunk alone,
so a namespace, a type or a method is not an item of that view at all. An edge is one row of `tables.references`
between two assemblies the graph draws -- `getReferences` drops a row with a hidden end, and a row which names
one assembly twice. Nothing is rolled up, because there is nothing below an assembly to roll up from.

## Related

- `../ui/GESTURES.md` -- how the popup is presented, and what a hover does.
- `DATA-FLOW.md` -- where the data comes from, and where the aggregation happens now that it is not on the way in.
- `INTERFACES.md` -- the contracts this sits in, and the layering behind them.

