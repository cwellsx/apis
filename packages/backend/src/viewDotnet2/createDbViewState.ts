import { toBoolean } from "../sqlCommon2";
import type { Id, Sql } from "../sqlDotnet2";
import { IdAny } from "../sqlDotnet2";
import { getOrSet } from "../utils";
import type { DbViewState, DbViewStates } from "./dbTypes";

export const createDbViewState = (tables: Sql.Tables, viewId: Id.ViewId): DbViewState => {
  const getViewStates = (rows: Sql.NodeStateRow[]): DbViewStates => {
    const result: DbViewStates = { groups: new Map(), assemblies: new Map(), items: new Map() };

    rows.forEach((row) => {
      const isTrue = toBoolean(row.isTrue);
      if (IdAny.isGroupId(row)) result.groups.set(row.id, isTrue);
      else if (IdAny.isAssemblyId(row)) result.assemblies.set(row.id, isTrue);
      else getOrSet(result.items, row.assemblyId, () => new Map<Id.AnyItemId, boolean>()).set(row.id, isTrue);
    });

    return result;
  };
  return {
    expanded: getViewStates(tables.isExpanded.selectWhere({ viewId })),
    hidden: getViewStates(tables.isHidden.selectWhere({ viewId })),
  };
};
