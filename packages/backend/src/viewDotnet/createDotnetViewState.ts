import type { DotnetOptions } from "../contracts-config";
import type {
  AnyLeafType,
  AnyNodeType,
  EdgeId,
  EdgePopups,
  Node,
  NodeId,
  NodePopups,
  NodeState,
} from "../contracts-ui";
import { nodeIdToText, NodeType } from "../contracts-ui";
import { textToAnyId, type Id, type IdAny, type Sql, type ViewType } from "../sqlDotnet";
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
import type { Nodes } from "./getNodes";
import { getNodes } from "./getNodes";
import { getReferences } from "./getReferences";

// Which kind of node ends the tree: a call ends at a method, and an assembly reference at the assembly it is drawn to
const getLeafType = (viewType: ViewType): AnyLeafType => {
  switch (viewType) {
    case "calls":
      return NodeType.Method;
    case "references":
      return NodeType.Assembly;
  }
};

export const createDotnetViewState = (
  tables: Sql.Tables,
  viewType: ViewType,
  viewId: Id.ViewId,
  options: DotnetOptions
): ViewState => {
  const leafType = getLeafType(viewType);

  const dbAssemblies = createDbAssemblies(tables);
  const dbItemTree = createDbItemTree(tables.groups.selectAll(), dbAssemblies, options, leafType);
  const dbViewState = createDbViewState(tables, viewId);
  const dbCalls = createDbCalls(tables);
  const dbArgs = createDbArgs(tables, options);
  const itemLabels = createItemLabels(tables);

  const itemStates = createItemStates(tables, dbItemTree, dbViewState, viewId);

  // What an edge is, is the one thing the two views do not share: the calls view rolls every call up to the nearest drawn node and
  // explains the bundle in its popups, while the references view draws an assembly's references, which need neither -- an assembly is
  // the leaf of that view, so an edge has nothing below it to explain
  const getEdgeData = (nodes: Nodes): { edges: EdgeId[]; edgePopups?: EdgePopups; nodePopups?: NodePopups } => {
    switch (viewType) {
      case "calls": {
        const { edges, edgePopups } = getEdges(dbItemTree, dbCalls, nodes, dbArgs, itemStates, itemLabels);
        // the node popups are made from the edge popups, since the calls which touch a node are its edges read one endpoint at a time
        const nodePopups = getNodePopups(nodes, dbItemTree, edgePopups, itemStates, itemLabels);
        return { edges, edgePopups, nodePopups };
      }
      case "references":
        return { edges: getReferences(nodes, tables.references.selectAll()) };
    }
  };

  const getGraphNodes = (): GraphNodes => {
    const nodes = getNodes(dbItemTree, itemStates, leafType);
    const { roots, allNodes } = nodes;
    const { edges, edgePopups, nodePopups } = getEdgeData(nodes);

    const graphNodes: GraphNodes = {
      imageData: { roots, edges },
      edgePopups,
      nodePopups,
      leafType,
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
