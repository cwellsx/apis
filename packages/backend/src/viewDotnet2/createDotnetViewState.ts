import type { DotnetOptions } from "../contracts-config";
import type { Id, Sql, ViewType } from "../sqlDotnet2";
import { createDbAssemblies } from "./createDbAssemblies";
import { createDbItemTree } from "./createDbItemTree";
import { createDbViewState } from "./createDbViewState";

export const createDotnetViewState = (
  tables: Sql.Tables,
  viewType: ViewType,
  viewId: Id.ViewId,
  options: DotnetOptions
): void => {
  const dbAssemblies = createDbAssemblies(tables);
  // the tree and the states of the view are built but not used yet: the forest and the calls come next
  createDbItemTree(tables.groups.selectAll(), dbAssemblies, options);
  createDbViewState(tables, viewId);
};
