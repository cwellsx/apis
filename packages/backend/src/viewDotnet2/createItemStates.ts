import type { SqlTable } from "sqlio";
import { NodeType } from "../contracts-ui";
import { fromBoolean } from "../sqlCommon2";
import type { Id, Sql } from "../sqlDotnet2";
import { anyIdToText, IdAny, IdTest, netFrameworkGroup, nullId } from "../sqlDotnet2";
import { getOrSet, isDefined } from "../utils";
import { createItemWalk } from "./createItemWalk";
import { DbBooleans, DbItem, DbItemTree, DbViewState } from "./dbTypes";

export type ItemStates = {
  reset: () => void;
  setIsExpanded: (anyId: IdAny.AnyId, isExpanded: boolean) => void;
  setIsVisible: (anyId: IdAny.AnyId, isVisible: boolean) => void;
  isExpanded: (anyId: IdAny.AnyId) => boolean;
  isExpandedByDefault: (dbItem: DbItem) => boolean;
  isVisibleDbItem: (dbItem: DbItem) => boolean;
};

export const createItemStates = (
  tables: Sql.Tables,
  dbItemTree: DbItemTree,
  dbViewState: DbViewState,
  viewId: Id.ViewId
): ItemStates => {
  const { expanded, hidden } = dbViewState;

  // this "visible" collection is a shadow of hidden: hidden is what is stored in SQL and is sparse, this is neither,
  // which is what lets a read be a single lookup. Every answer in it was derived from hidden, so it is dropped whole
  // rather than patched whenever hidden changes -- a rebuild costs one lookup per node, and cannot be left half-done
  let visible: DbBooleans = { tops: new Map(), items: new Map() };

  const netFrameworkGroupId = netFrameworkGroup.id;
  const itemWalk = createItemWalk(dbItemTree);

  const reset = (): void => {
    tables.isExpanded.deleteWhere({ viewId });
    tables.isHidden.deleteWhere({ viewId });

    const resetDbViewStates = (dbBooleans: DbBooleans): void => {
      dbBooleans.tops.clear();
      dbBooleans.items.clear();
    };

    resetDbViewStates(expanded);
    resetDbViewStates(hidden);

    // the shadow holds nothing of its own to keep: it is replaced, not cleared
    visible = { tops: new Map(), items: new Map() };
  };

  // A namespace which is alone in the first layer of its assembly: expanding the assembly would reveal a single node,
  // and that node reveals nothing itself until it is expanded by hand, so it is expanded by default instead. It can
  // still be collapsed, like any other node. The item tree answers the question as it is drawn -- an assembly's
  // children are the nodes which opening it reveals -- rather than by asking which namespaces declare nothing
  const defaultExpandedNamespaces = new Set<string>();
  dbItemTree.mapItems.forEach((dbItem) => {
    if (!IdAny.isAssemblyId(dbItem)) return;
    const namespaces = dbItem.children.filter((child) => child.type == NodeType.Namespace);
    if (namespaces.length == 1) defaultExpandedNamespaces.add(anyIdToText(namespaces[0]));
  });

  // only netFrameworkGroup is not-expanded and not-visible by default, and a namespace which is alone in the first
  // layer of its assembly is expanded by default
  const defaultExpanded = (anyId: IdAny.AnyId): boolean =>
    IdAny.isGroupId(anyId) ? anyId.id != netFrameworkGroupId : defaultExpandedNamespaces.has(anyIdToText(anyId));

  // A namespace which is expanded by default is one the view never shows as a closed box, so a level named below a node is
  // what such a namespace reveals rather than the namespace itself -- which is what a popup asks this of a child for
  const isExpandedByDefault = (dbItem: DbItem): boolean =>
    dbItem.type == NodeType.Namespace && defaultExpandedNamespaces.has(anyIdToText(dbItem));
  const defaultHidden = (anyId: IdAny.AnyId): boolean => IdAny.isGroupId(anyId) && anyId.id == netFrameworkGroupId;

  // one item's state, written to one of the two places it is kept, as absence when it equals the default. The pair is
  // called in order -- SQL first, memory second -- so that a failed write cannot leave the memory ahead of the database
  const setSqlItemState = (
    table: SqlTable<Sql.NodeStateRow>,
    anyId: IdAny.AnyId,
    value: boolean,
    isDefault: boolean
  ): void => {
    if (isDefault) table.deleteWhere({ ...anyId, viewId });
    else table.upsert({ ...anyId, viewId, isTrue: fromBoolean(value) });
  };

  const setDbItemState = (states: DbBooleans, anyId: IdAny.AnyId, value: boolean, isDefault: boolean): void => {
    const setState = <TId>(map: Map<TId, boolean>, id: TId): void => {
      if (isDefault) map.delete(id);
      else map.set(id, value);
    };

    if (IdAny.isTopId(anyId)) setState(states.tops, anyId.id);
    else {
      const map = getOrSet(states.items, anyId.assemblyId, () => new Map<Id.AnyItemId, boolean>());
      setState(map, anyId.id);
      if (map.size == 0) states.items.delete(anyId.assemblyId);
    }
  };

  const setIsExpanded = (anyId: IdAny.AnyId, isExpanded: boolean): void => {
    const isDefaultValue = defaultExpanded(anyId) == isExpanded;
    setSqlItemState(tables.isExpanded, anyId, isExpanded, isDefaultValue);
    setDbItemState(expanded, anyId, isExpanded, isDefaultValue);
  };

  // the state of one item as it is stored, which is undefined when the item holds the default: the two state objects
  // differ only in which of them is read
  const getState = (states: DbBooleans, anyId: IdAny.AnyId): boolean | undefined =>
    IdAny.isTopId(anyId) ? states.tops.get(anyId.id) : states.items.get(anyId.assemblyId)?.get(anyId.id);

  const isExpanded = (anyId: IdAny.AnyId): boolean => getState(expanded, anyId) ?? defaultExpanded(anyId);

  const setIsVisible = (anyId: IdAny.AnyId, isVisible: boolean): void => {
    // helper functions to delete all children
    const deleteGroupChildren = (dbBooleans: DbBooleans, topIds: IdAny.TopId[]): void => {
      for (const topId of topIds) {
        // the state of a top is in one map whichever kind it is; only an assembly has items below it
        dbBooleans.tops.delete(topId.id);
        if (IdAny.isAssemblyId(topId)) dbBooleans.items.delete(topId.id);
      }
    };
    const deleteAssemblyChildren = (dbBooleans: DbBooleans, assemblyId: Id.AssemblyId): void => {
      dbBooleans.tops.delete(assemblyId);
      dbBooleans.items.delete(assemblyId);
    };

    // reset the visibility of this item's children
    if (IdAny.isGroupId(anyId)) {
      // reset groups and assemblies

      // ... first in SQL
      const topIds = itemWalk.getGroupChildren(anyId);
      const topIdValues = topIds.map((it) => it.id);
      tables.isHidden.deleteWhereIn({ assemblyId: nullId, viewId }, "id", topIdValues);
      const assemblyIds = topIdValues.filter(IdTest.isAssemblyId);
      tables.isHidden.deleteWhereIn({ viewId }, "assemblyId", assemblyIds);

      // ... next in DbBooleans
      deleteGroupChildren(hidden, topIds);
    } else if (IdAny.isAssemblyId(anyId)) {
      // reset assembly

      // ... first in SQL
      tables.isHidden.deleteWhere({ assemblyId: anyId.id, viewId });

      // ... next in DbBooleans
      deleteAssemblyChildren(hidden, anyId.id);
    } else {
      // reset items within assembly
      const assemblyId = itemWalk.findAssemblyItem(anyId).id;

      const mapItems = hidden.items.get(assemblyId);
      if (mapItems) {
        // alternatively could filter values of mapItems which have anyId as an ancestor
        const ids = itemWalk
          .getAssemblyChildren(anyId)
          .map((itemId) => itemId.id)
          .filter((id) => mapItems.has(id));
        if (ids.length) {
          // ... first in SQL
          tables.isHidden.deleteWhereIn({ viewId, assemblyId }, "id", ids);

          // ... next in DbBooleans
          ids.forEach((id) => mapItems.delete(id));
        }

        if (mapItems.size == 0) hidden.items.delete(assemblyId);
      }
    }

    // set the visibility of this item
    const isHidden = !isVisible;
    const isDefaultValue = defaultHidden(anyId) == isHidden;

    setSqlItemState(tables.isHidden, anyId, isHidden, isDefaultValue);
    setDbItemState(hidden, anyId, isHidden, isDefaultValue);

    // every answer cached in the shadow was derived from the state before this change, so the shadow is dropped whole
    visible = { tops: new Map(), items: new Map() };
  };

  const computeIsVisible = (dbItem: DbItem): boolean => {
    const parent = dbItem.parent;
    // default is to inherit visibility from parent -- else usually true except for the netFrameworkGroupId
    const isParentVisible = parent ? isVisibleDbItem(parent) : !defaultHidden(dbItem);

    // get explicit value if there is one
    const isHidden = getState(hidden, dbItem);

    return isDefined(isHidden) ? !isHidden : isParentVisible;
  };

  const isVisibleDbItem = (dbItem: DbItem): boolean => {
    if (!IdAny.isTopId(dbItem) && !hidden.items.has(dbItem.assemblyId)) {
      // no hidden items for this assembly => all its items inherit assembly's visibility
      const assemblyItem = itemWalk.findAssemblyItem(dbItem);
      // return visibility of assembly without caching the value of this item
      return isVisibleDbItem(assemblyItem);
    }

    // return precalculated value if there is one
    const dejaVu = getState(visible, dbItem);
    if (isDefined(dejaVu)) return dejaVu;

    // else calculate it now
    const result = computeIsVisible(dbItem);
    // and cache it before returning
    if (IdAny.isTopId(dbItem)) visible.tops.set(dbItem.id, result);
    else getOrSet(visible.items, dbItem.assemblyId, () => new Map<Id.AnyItemId, boolean>()).set(dbItem.id, result);

    return result;
  };

  return { reset, setIsExpanded, setIsVisible, isExpanded, isExpandedByDefault, isVisibleDbItem };
};
