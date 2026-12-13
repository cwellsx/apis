import type { DotnetOptions } from "../contracts-config";
import { AnyLeafType, AnyNodeType, Node, NodeId, nodeIdToText, NodeState, NodeType } from "../contracts-ui";
import { textToAnyId, type Id, type IdAny, type Sql, type ViewType } from "../sqlDotnet2";
import { GraphNodes, nodeIdsToEdgeId, ViewState } from "../types";
import { assert, getOrThrow } from "../utils";
import { createDbArgs } from "./createDbArgs";
import { createDbAssemblies } from "./createDbAssemblies";
import { createDbCalls } from "./createDbCalls";
import { createDbFullNames } from "./createDbFullNames";
import { createDbItemTree } from "./createDbItemTree";
import { createDbViewState } from "./createDbViewState";
import { createItemStates } from "./createItemStates";
import { getEdges } from "./getEdges";
import { getNodes } from "./getNodes";
import { getPopups } from "./getPopups";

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
  const dbFullNames = createDbFullNames(tables);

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
    const graphEdges = getEdges(dbItemTree, dbCalls, nodes, dbArgs, itemStates);
    const { edgePopups, nodePopups } = getPopups(nodes, dbItemTree, itemStates, dbFullNames, graphEdges);
    const { roots, allNodes } = nodes;
    const graphNodes: GraphNodes = {
      // a drawn edge is a node pair with the calls bundled into it; what the image is given is its id
      imageData: {
        roots,
        edges: graphEdges.map((edge) => nodeIdsToEdgeId(edge.nodes.client.nodeId, edge.nodes.server.nodeId)),
      },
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
