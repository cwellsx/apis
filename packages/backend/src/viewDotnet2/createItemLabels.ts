import type { Label, Node } from "../contracts-ui";
import { NodeType, textToNodeId } from "../contracts-ui";
import type { Sql } from "../sqlDotnet2";
import { anyIdToText } from "../sqlDotnet2";
import { getOrThrow } from "../utils";
import { createDbFullNames } from "./createDbFullNames";
import type { DbItem } from "./dbTypes";

// The labels a popup is built from. The tree draws `App` where a row of a popup names `Core.Application.App`, so the same item is
// labelled the way the popup means to show it, and the full names a row is named by are read here rather than handed to the popup
export type ItemLabels = {
  toLabel: (dbItem: DbItem) => Label;
  toRowLabel: (dbItem: DbItem) => Label;
  toNodeLabel: (node: Node) => Label;
};

export const createItemLabels = (tables: Sql.Tables): ItemLabels => {
  const dbFullNames = createDbFullNames(tables);

  const toLabel = (dbItem: DbItem): Label => ({
    label: dbItem.label,
    nodeId: textToNodeId(anyIdToText(dbItem)),
    type: dbItem.type,
  });

  // A row names its item in full, which only a type and a method need: an assembly and a namespace are stored with their full name
  // as the label, so those two are the only kinds a row has to look up
  const toRowLabel = (dbItem: DbItem): Label =>
    dbItem.type == NodeType.Type || dbItem.type == NodeType.Method
      ? { ...toLabel(dbItem), label: getOrThrow(dbFullNames, anyIdToText(dbItem)) }
      : toLabel(dbItem);

  const toNodeLabel = (node: Node): Label => ({ label: node.label, nodeId: node.nodeId, type: node.type });

  return { toLabel, toRowLabel, toNodeLabel };
};
