# sqlDotnet2

This is similar to the sqlDotnet with some exceptions.

## schema

This is identical except:

- `*Id` types are imported from "./idTypes" not from "../id"
- There are no `Ancestor`, `Parent`, or `ParentKind` types

## id

This is based on src/id with several differences

- All `*Id` are branded `number` -- not `string` and not `bigint`
- Most `*Id` are the original metadata token values -- without synthetic assembly IDs
