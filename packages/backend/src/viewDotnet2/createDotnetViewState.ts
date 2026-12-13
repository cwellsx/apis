import type { DotnetOptions } from "../contracts-config";
import type { Id, Sql, ViewType } from "../sqlDotnet2";
import { createDbAssemblies } from "./createDbAssemblies";
import { createDbCalls } from "./createDbCalls";
import { createDbItemTree } from "./createDbItemTree";
import { createDbViewState } from "./createDbViewState";
import { createItemStates } from "./createItemStates";
import { getEdges } from "./getEdges";
import { getNodes } from "./getNodes";

export const createDotnetViewState = (
  tables: Sql.Tables,
  viewType: ViewType,
  viewId: Id.ViewId,
  options: DotnetOptions
): void => {
  const dbAssemblies = createDbAssemblies(tables);
  // the tree and the states of the view are built but not used yet: the forest and the calls come next
  const dbItemTree = createDbItemTree(tables.groups.selectAll(), dbAssemblies, options);
  const dbViewState = createDbViewState(tables, viewId);
  const dbCalls = createDbCalls(tables);
  const itemStates = createItemStates(tables, dbItemTree, dbViewState, viewId);
  const nodes = getNodes(dbItemTree, itemStates);
  getEdges(dbItemTree, dbCalls, nodes);
};
