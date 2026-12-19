# Expand external only

Opening a large node shows everything inside it, which for an assembly or a namespace can be unreadable, and much of what
it shows connects only to itself.
Expanding it externally shows only the parts which connect to the rest of the graph, so that what the node touches, and
what touches it, is what is on screen.

It is the same node, opened the same way. What is left out are the children which have no connection outside it.

## When it is useful

- **A node too large to open.** An assembly of several hundred types opened fully is a wall of boxes, and many of those
  types call only each other. Expanding it externally shows the few which the rest of the graph reaches, and keeps the
  interior out of the way.
- **A node you care about as a surface rather than as an implementation.** How an assembly is used is a different question
  from how it is built. The children which call outside it, or are called from outside it, are that surface in this graph,
  whatever their declared visibility.
- **A node you suspect is unreachable.** If it expands to nothing, then nothing in the graph reaches it and it reaches
  nothing, which is worth knowing and easy to miss in a busy picture.

It is the same answer for a namespace, a type, or any other node which can be opened: the gesture is about the node's
boundary, not about what kind of node it is.

## Invoking it

Right-click a node to open the context menu, and choose **Expand external only**.

The row shows the action it will perform, as a window's minimize and maximize glyphs do.

| The node is                 | The row reads          | Choosing it                                     |
| --------------------------- | ---------------------- | ----------------------------------------------- |
| closed                      | `Expand external only` | opens it, showing only its external connections |
| open, showing every child   | `Expand external only` | trims it to its external connections            |
| open, showing external only | `Expand all`           | shows every child                               |

Two consequences of that shape are worth stating plainly:

- A click still toggles a node open and closed, as it always has. `Expand all` is reached through the menu, not by
  clicking the node again.
- A leaf, such as a method in the calls view, has no children to choose between, so the row is not offered for it.

## What you see

- The node opens as it does on a click, and only the children with at least one connection outside it are drawn inside it.
- Only connections which cross the node's boundary are drawn. A connection between two of the node's children is not
  drawn, including one from a child which was left out to a child which was kept.
- The children which were left out are hidden, exactly as if each had been hidden by hand. Nothing connected to them is
  drawn either.
- The node's checkbox is partly checked, because part of it is hidden.
- The tree lists every child, the left-out ones unchecked. The tree remains the place to see what was left out, and to put
  back one child rather than all of them.
- The node's own connections do not disappear. Opening it moves them onto the children which carry them, which is why
  those children are the ones kept.

## What counts as a connection

- Either direction. A child which calls outside the node is drawn, and so is a child which is called from outside it.
- The connections are the ones the graph already draws: a call, or a type taken as an argument, which
  [TYPE-ARGUMENTS.md](./TYPE-ARGUMENTS.md) describes. A child which does nothing but belong to the node has no external
  connection, however many siblings it has inside it.
- The test is made against the model, not against what is currently drawn. A child reached only from nodes which are
  themselves hidden is still drawn, and appears alone: it is part of the node's boundary even when the rest of the graph is
  not on screen to show why.

## Getting back

- `Expand all`, from the same menu row, shows every child.
- The node's checkbox, partly checked while the node is expanded externally, shows every child when it is ticked.
- The tree's checkboxes show one child at a time, which is the precise way back.
- `Reset`, in the View menu, clears everything the view holds, as it does for any other state.

## Scope and limits

- Any node which can be opened can be opened this way, including one which was itself revealed by an external expansion.
  The gesture can therefore be repeated down a path: an assembly, then a namespace inside it, then a type.
- Nothing is removed from the model. The children which were left out are hidden, which is a state the view already has, and
  the node remains the same node.
- What is hidden stays hidden. Closing the node with a click and opening it again brings nothing back; the left-out
  children return by `Expand all`, by the node's checkbox, or in the tree.
- A node whose children all connect outside it looks exactly as it does when opened fully, which is what a small node does
  anyway. The gesture costs nothing where it has nothing to leave out.
- It is a way to read a node's place in the graph, not a way to find one. A node with no connections at all expands to
  nothing, and is better found in the tree, where every node is listed whether or not the graph draws it.

[GESTURES.md](./GESTURES.md) has every gesture the graph, the tree and the popups have, and what each one acts on.
