import type { DotnetOptions } from "../contracts-config";
import { AnyLeafType, AnyNodeType, Node, NodeId, nodeIdToText, NodeState, NodeType } from "../contracts-ui";
import { textToAnyId, type Id, type IdAny, type Sql, type ViewType } from "../sqlDotnet2";
import { GraphNodes, ViewState } from "../types";
import { assert, getOrThrow } from "../utils";
import { createDbArgs } from "./createDbArgs";
import { createDbAssemblies } from "./createDbAssemblies";
import { createDbCalls } from "./createDbCalls";
import { createDbItemTree } from "./createDbItemTree";
import { createDbViewState } from "./createDbViewState";
import { createItemLabels } from "./createItemLabels";
import { createItemStates } from "./createItemStates";
import { getEdges } from "./getEdges";
import { getNodePopups } from "./getNodePopups";
import { getNodes } from "./getNodes";

export const createDotnetViewState = (
  tables: Sql.Tables,
  viewType: ViewType,
  viewId: Id.ViewId,
  options: DotnetOptions
): ViewState => {
  const dbAssemblies = createDbAssemblies(tables);
  const dbItemTree = createDbItemTree(tables.groups.selectAll(), dbAssemblies, options);
  const dbViewState = createDbViewState(tables, viewId);
  const dbCalls = createDbCalls(tables);
  const dbArgs = createDbArgs(tables);
  const itemLabels = createItemLabels(tables);

  const itemStates = createItemStates(tables, dbItemTree, dbViewState, viewId);

  const getLeafType = (): AnyLeafType => {
    switch (viewType) {
      case "calls":
        return NodeType.Method;
      case "references":
        return NodeType.Assembly;
    }
  };

  const getGraphNodes = (): GraphNodes => {
    const nodes = getNodes(dbItemTree, itemStates);
    const { edges, edgePopups } = getEdges(dbItemTree, dbCalls, nodes, dbArgs, itemStates, itemLabels);
    // the node popups are made from the edge popups, since the calls which touch a node are its edges read one endpoint at a time
    const nodePopups = getNodePopups(nodes, dbItemTree, edgePopups, itemStates, itemLabels);
    const { roots, allNodes } = nodes;
    const graphNodes: GraphNodes = {
      imageData: { roots, edges },
      edgePopups,
      nodePopups,
      leafType: getLeafType(),
      getNode: (nodeId: NodeId) => getOrThrow(allNodes, nodeIdToText(nodeId)),
      findNode: (predicate: (node: Node) => boolean) => [...allNodes.values()].find(predicate),
    };
    return graphNodes;
  };

  const setNodeState = (
    nodeId: NodeId,
    nodeType: AnyNodeType,
    nodeState: NodeState /*, graphNode: GraphNodes*/
  ): void => {
    const anyId: IdAny.AnyId = textToAnyId(nodeIdToText(nodeId));

    if ("isExpanded" in nodeState) {
      const isExpanded = nodeState.isExpanded;
      itemStates.setIsExpanded(anyId, isExpanded);
      return;
    }

    if ("isHidden" in nodeState) {
      const isVisible = !nodeState.isHidden;
      itemStates.setIsVisible(anyId, isVisible);
      return;
    }

    assert(false);
  };

  const resetNodeStates = (): void => itemStates.reset();

  return { getGraphNodes, setNodeState, resetNodeStates };
};
