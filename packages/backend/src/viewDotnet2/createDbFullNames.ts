import type { Sql } from "../sqlDotnet2";
import { anyIdToText, IdAny, IdTest } from "../sqlDotnet2";

// The full name of everything the model names, keyed the way a node id is. A popup row shows a full name where the tree draws a
// label -- `Core.Application.App`, not `App` -- so this is the only thing a row needs beyond the tree
export type DbFullNames = Map<string, string>;

export const createDbFullNames = (tables: Sql.Tables): DbFullNames => {
  // A row's two id fields are the two halves of an id text already, so they are used as they are. Only an item within an assembly
  // is keyed, which is what a popup can name: a call ends at a type or a method, and one level below a node can be a namespace. An
  // assembly is its own container -- the tree keys it `0|id`, where the row has its own id in both columns -- and a spec is not a
  // node at all, so neither is ever looked up, and neither makes a node id with its assembly
  const fullNames: DbFullNames = new Map();
  tables.fullNames.selectAll().forEach((fullName) => {
    if (!IdTest.isItemDefId(fullName.id)) return;
    const anyId: IdAny.ItemDefId = { assemblyId: fullName.assemblyId, id: fullName.id };
    fullNames.set(anyIdToText(anyId), fullName.fullName);
  });
  return fullNames;
};
