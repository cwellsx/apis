# sqlCommon2

The second generation of the common part of a database: the configuration, the node states, the booleans, and the names of the tables that every source has.
It is what `sqlDotnet2` uses, and what a future `sqlCustom2` will use.

## ids

- Every `*Id` comes from the source's own `idTypes`, so nothing here imports `../id`.
- A node state is keyed by the columns that identify a node -- for `.NET` the assembly index and the metadata token, so a state row has a compound key -- and this module learns those as data (`keyColumns`) plus one function that turns an id into a text (`keyOf`).
- The text is what a view reads its states into, as `Map<string, boolean>`: `getNodeStatesT` is the whole of the default rules and works over any two such Maps.

## what is gone

- `schema.ts`, and with it `CommonTypesT` and `newTables`: six type parameters and `this["..."]` types to save a dozen lines per source.
  Each schema now declares its own `Tables` and calls the constructors here, `configTablesT` and `nodeStateTablesT`.
- The `groups` table: the .NET row says whether the assembly is Microsoft's, and the group id type differs between the sources, so each schema creates that table itself.
- The `ancestors` table: the new schema has none, so `setIsVisible` asks the caller which nodes are below the one being hidden (`descendantsOf`), from the model it holds in memory.
- `configTheme`, the unused example at the foot of `config.ts`.

## what stayed

- `config.ts` and `sqlBoolean.ts`, unchanged in substance: neither knows anything about ids.
- `commonTableNames`, which lists the config and the node state tables, so that a database which is dropped or emptied loses its view state along with its data -- exactly as in the old module.
- `getNodeStatesT` and the two default rules: groups are expanded by default, nodes are not, and a node is as visible as its parent is unless it says otherwise.

## what moved out

- `getGroupNames` to `utils/`: it is a string function that happens to produce group names, and both sources use it.
