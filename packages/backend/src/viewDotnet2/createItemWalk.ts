import { NodeType } from "../contracts-ui";
import { anyIdToText, IdAny } from "../sqlDotnet2";
import { assert, getOrThrow } from "../utils";
import type { DbItem, DbItemTree } from "./dbTypes";

// any id which is not a group: an assembly itself, or an item within one
type AssemblyOrItemId = IdAny.AssemblyId | IdAny.ItemDefId;

// a child is always selected; this only says whether the walk continues below it
type DescendInto = (child: DbItem) => boolean;

export const createItemWalk = (dbItemTree: DbItemTree) => {
  // the one place a key becomes an item, so that the walk itself looks nothing up
  const getItem = (anyId: IdAny.AnyId): DbItem => getOrThrow(dbItemTree.mapItems, anyIdToText(anyId));

  const toAnyId = (item: DbItem): IdAny.AnyId => ({ assemblyId: item.assemblyId, id: item.id }) as IdAny.AnyId;
  const toTopId = (item: DbItem): IdAny.TopId => {
    const anyId = toAnyId(item);
    assert(IdAny.isTopId(anyId));
    return anyId;
  };
  const toItemDefId = (item: DbItem): IdAny.ItemDefId => {
    const anyId = toAnyId(item);
    assert(!IdAny.isTopId(anyId));
    return anyId;
  };

  // the children below an item, at whatever depth descendInto allows, in document order, never the item itself
  const getBelow = <T>(anyId: IdAny.AnyId, descendInto: DescendInto, toT: (it: DbItem) => T): T[] => {
    const item = getItem(anyId);
    const results: T[] = [];
    const addChildren = (current: DbItem): void =>
      current.children.forEach((child) => {
        // selected before the test: an item the walk does not descend into is still part of the result
        results.push(toT(child));
        if (child.children.length && descendInto(child)) addChildren(child);
      });
    addChildren(item);
    return results;
  };

  // the assembly an item is in. The tree is groups, then assemblies, then items: an item is held by another item or by
  // an assembly, and an assembly by a group or by nothing. A walk up from an item therefore passes items and stops at
  // its assembly, and never reaches the groups above that assembly. So every parent on the way is an item or an
  // assembly and never null, which is what the assert says where the type cannot: the parameter is an ItemDefId, so the
  // walk starts inside an assembly by construction. The intersection in the return type records what the walk
  // established -- that it stopped on an assembly -- so that a caller wanting the id has `findAssemblyItem(id).id`
  const findAssemblyItem = (anyId: IdAny.ItemDefId): DbItem & IdAny.AssemblyId => {
    let item: DbItem = getItem(anyId);
    while (!IdAny.isAssemblyId(item)) {
      const parent: DbItem | null = item.parent;
      assert(parent != null, `no assembly above an item in an assembly: ${anyIdToText(item)}`);
      item = parent;
    }
    return item;
  };

  // the two depths: through groups only, or all the way down
  const descendGroups: DescendInto = (child) => child.type == NodeType.Group;
  const descendAll: DescendInto = () => true;

  return {
    // the groups and assemblies below a group: a nested group is descended into, an assembly is not
    getGroupChildren: (anyId: IdAny.GroupId): IdAny.TopId[] => getBelow(anyId, descendGroups, toTopId),

    // the contents of an assembly, or of anything in one, to the leaves
    getAssemblyChildren: (anyId: AssemblyOrItemId): IdAny.ItemDefId[] => getBelow(anyId, descendAll, toItemDefId),

    // the assembly an item is in: the walk up, which the two walks down above do not cover
    findAssemblyItem,
  };
};
