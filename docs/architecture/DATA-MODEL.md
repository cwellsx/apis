# Data model

What the data *is*: the model `Core.exe` produces, the properties of it the rest of the code depends on, and the
roll-up a view is built from. How it arrives and where it goes is `DATA-FLOW.md`.

## Metadata tokens

The compiler gives every type and method a numeric metadata token, unique within an assembly.
Together with the assembly name it becomes the key of a row, which is why ids in this codebase look the way they do.

Those ids are branded types -- `TypeId`, `MethodId` and the rest, in [`sqlDotnet/idTypes`](../../packages/backend/src/sqlDotnet/idTypes.ts) -- so that an assembly id cannot be passed where a method id is wanted.
The same token and assembly name therefore identify a row whatever table it is in, and the code that moves between tables carries the id rather than a string.

### Node ids

A node's id reaches the front end as text, `assemblyId|id`, rather than packed into a single number.
The packed form would need `bigint` to stay exact, would hide the two parts from anyone reading a log or an image, and would make the shape depend on a bit layout which is internal -- so the readable form is the one the contracts carry.
An assembly and a group have a text of the same shape, and the two parts are what a query splits when it needs them back.

[`packages/backend/src/id`](../../packages/backend/src/id/) is the other set: the ids of the custom data source, and of a view itself (`ViewId`).

### Compiler-generated types

Anonymous delegates and async state machines create types the user never wrote.
`Core.exe` maps them back to the method that owns them -- *lifting*, in decompiler terms -- so they never surface to the user.
That is now an implementation detail inside `Core.exe`: the backend only sees the result.

### Microsoft assemblies

Platform assemblies are not reflected or decompiled in full -- only the signatures of referenced members are read.

### Custom data

A second kind of data source ([`customJson`](../../packages/backend/contracts/customJson.ts)) renders hand- or tool-authored graphs alongside the reflected ones.

## Roll-up

Every table holds what `Core.exe` emitted, and nothing is summarised on the way in: a call is stored once, as the pair of methods it is between.

The aggregation a view shows is done when the view is built:

- `createDbItemTree` shapes the tree, from the groups down to the methods, so that every item carries its parent link;
- `getEdges` rolls a call up to the nearest node drawn above each of its two endpoints, which is what makes an edge between two collapsed namespaces the bundle of the calls between their types;
- `createDbArgs` adds the second kind of edge, a call which is also a use of the type it was made through -- when the view's `typeArguments` option is on, which is `ui/TYPE-ARGUMENTS.md`;
- `getNodePopups` reads the same bundle from the other side, and `createItemLabels` names a row in full from `fullNames`.

A query may therefore not assume that whatever is below a node has a row of its own.
What exists is the call; the walk up the parent links is what turns it into an edge, and the walk is made in memory because how far it goes depends on what is expanded.
`VIEW-STATE.md` describes that walk.

### Calls

Two properties of the stored calls are worth knowing:

- Rows stop at methods.
  A group of assemblies exists only to add and remove assemblies from the graph, and never has an edge of its own.
- A call whose target is a **methodSpec** -- a generic method reference -- is resolved to its definition as the model is written, so both ends of a row are methods.
  The spec is kept on the row (`toSpecId`), because it is what the dataset actually had, and it is what a call stack will need when instantiations are shown.


