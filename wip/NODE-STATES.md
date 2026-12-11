# Node states in the new model

The states of a view -- hidden and expanded -- as they should be kept now that the whole database is read once into memory at startup, rather than through the per-render closure `sqlCommon2` offers.

## Why the shared version no longer fits

- `sqlCommon2/nodeStates.ts` shares the node state code between the sources through templates: eight exported types, seven of them generic in one or two parameters, plus a `keyOf` function and a `keyColumns` array, for about forty lines of logic.
- The object it returns is a cache with the lifetime of one render: `getNodeStates()` runs two `selectWhere({ viewId })` and builds two `Map<string, boolean>` which only the returned object holds.
- That was worth its cost when the alternative was a select per lookup. Under the new paradigm the read path must not select at all, so the snapshot has nothing left to do -- and its templates are then only the price of sharing.
- The sharing is also hypothetical today: `sqlCommon2` has one consumer, `sqlDotnet2` (`schema.ts`, `getGroups.ts`, `getFromDotnet.ts`). `sqlCustom2` does not exist.

## Decision

- Do not share the node state code between the sources. Declare the two tables in each schema and write the small implementation once per source.
- The only thing that differs is the id: two columns, `assemblyId` and the token, for `.NET`; one string column for the custom view. Hiding that difference is what the templates do, and it costs more than it saves.
- What stays shared is what knows no id: `sqlBoolean.ts` (`Boolean`, `toBoolean`, `fromBoolean`) and `config.ts`.
- `commonTableNames` shrinks to the config table alone. Each schema lists `nodeHiddenStates` and `nodeExpandedStates` among its own tables, which is what it already does for every other table (`sqlDotnet2/schema.ts:133`).
- Delete `sqlCommon2/nodeStates.ts`, and update `sqlCommon2/README.md` in the same commit -- its "what is gone"/"what stayed" lists are the record of what the module does.

## The shape, per source

The same four steps as any other table:

1. declare the two tables in the schema, `newSqlTable("nodeHiddenStates", ["viewId", ...keyColumns], zeroRow)` and the same for `nodeExpandedStates`;
2. select both tables into memory once, at startup;
3. the getters read memory: groups are expanded by default, and a node is as visible as its parent is;
4. a user event writes the table and the memory together.

## Two rules a rewrite can drop by accident

- **A state equal to the default is stored as absence.** `setIsExpanded` deletes the row when `isGroup == isExpanded`, and `setIsVisible` deletes when `isParentVisible == isVisible`. The in-memory copy must keep the same form -- delete the entry, do not set it to the default value -- or `isVisibleId(id, isParentVisible)` answers "visible" below a hidden parent instead of following it.
- **Hiding a node clears the states below it.** The old module did that through the `ancestors` table (`sqlCommon/nodeStates.ts:74`). The new schema has no such table, and `schema.ts:325` passes no `descendantsOf`, so today hiding a node clears its own row only. The descendants must now come from the in-memory tree, either as a callback the store is given or as work the caller does where it already knows the clustered children (`viewDotnet/createDotnetViewState.ts:69` is the old precedent).

## The seam to the view algorithms

- `makeNodes` and `makeSetNodeState` are shared by both sources and are typed by the old module: `NodeStatesT<Id.AnyBigId>` and `GetSetNodeStatesT<Id.AnyBigId>` (`viewCommon/makeNodes.ts:7`, `viewCommon/makeSetNodeState.ts:5`).
- So whatever each schema declares must still satisfy those two shapes where it is handed over, or the view algorithms have to be re-parameterised -- a separate change, and one `REIMPLEMENTATION.md` warns against since those algorithms are not to be duplicated.
- The practical reading: the new types can be concrete (no templates) as long as they are structurally the same two readers and two setters.

## Open decisions

- Load both views' states at startup, or load a view's states on first use. Rows exist only for nodes the user has changed, so either is cheap; eager is the one consistent with the paradigm.
- One map per view, or one map keyed by `(viewId, assemblyId, id)`.
- Who clears the descendants -- the store, given a `descendantsOf` from the model, or the caller.
- Whether the new declarations reproduce today's exactly: primary key `["viewId", "assemblyId", "id"]`, `isTrue` as `0 | 1`. If they do, `schemaVersion` stays as it is and the states already in the database survive the switch; if not, bump it.

## Steps

- [x] `sqlDotnet2/schema.ts`: declare `nodeHiddenStates` and `nodeExpandedStates` directly, and drop the `nodeStateTablesT` call.
- [x] `sqlCommon2`: delete `nodeStates.ts`, shrink `commonTableNames`, update the README.
- [ ] a new `nodeStates.ts` with the load, the two getters and the two setters -- beside `viewDotnet2/dbTypes.ts` if it is the model's, in `sqlDotnet2` if it is the store's.
- [ ] write the table first and the memory second, so a failed write cannot leave the memory ahead of the database.
- [ ] confirm `viewDotnet2` still satisfies the `viewCommon` seam.
- [ ] `sqlCustom2`, when it exists: the same file, with a string id.

Until the second file exists nothing reads or writes a state: `Sql.Tables` has the two tables but no `viewNodeStates`.
The declarations keep the old key, `["viewId", "assemblyId", "id"]`, so the DDL is unchanged and `schemaVersion` stays as it is.
