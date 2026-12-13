import type { EdgeLabels, EdgePopups, Label, Node, NodeCallRow, NodePopups } from "../contracts-ui";
import { isVisibleOrMixed, nodeIdToText, NodeType, textToNodeId } from "../contracts-ui";
import { anyIdToText } from "../sqlDotnet2";
import { nodeIdTextToEdgeIdText } from "../types";
import { assert, compareOrdinal, getOrSet, getOrThrow } from "../utils";
import type { DbFullNames } from "./createDbFullNames";
import type { ItemStates } from "./createItemStates";
import type { DbItem, DbItemTree } from "./dbTypes";
import type { GraphEdge } from "./getEdges";
import type { Nodes } from "./getNodes";

// what a node popup and an edge popup are made of: the tree answers for what is inside a node, and the drawn edge answers for what is
// bundled into it, so a popup is a projection of the two rather than a query or a second walk
export type Popups = { edgePopups: EdgePopups; nodePopups: NodePopups };

const compareLabels = (x: Label, y: Label): number =>
  compareOrdinal(x.type, y.type) || compareOrdinal(x.label, y.label);

// the order of the rows is part of the contract, so it is decided here rather than by each front end
const compareCalls = (x: NodeCallRow, y: NodeCallRow): number =>
  compareOrdinal(x.direction, y.direction) || compareOrdinal(x.type, y.type) || compareOrdinal(x.label, y.label);

const compareRows = (x: EdgeLabels, y: EdgeLabels): number =>
  compareOrdinal(x.client.label, y.client.label) || compareOrdinal(x.server.label, y.server.label);

export const getPopups = (
  nodes: Nodes,
  dbItemTree: DbItemTree,
  itemStates: ItemStates,
  dbFullNames: DbFullNames,
  graphEdges: GraphEdge[]
): Popups => {
  const toLabel = (dbItem: DbItem): Label => ({
    label: dbItem.label,
    nodeId: textToNodeId(anyIdToText(dbItem)),
    type: dbItem.type,
  });

  // A row names its item in full -- `Core.Application.App` where the tree draws `App` -- and a type and a method are the only kinds
  // with more than their label to name them by: an assembly and a namespace are stored with their full name as the label, and the
  // table is keyed by the ids of items within an assembly
  const toRowLabel = (dbItem: DbItem): Label =>
    dbItem.type == NodeType.Type || dbItem.type == NodeType.Method
      ? { ...toLabel(dbItem), label: getOrThrow(dbFullNames, anyIdToText(dbItem)) }
      : toLabel(dbItem);

  const toNodeLabel = (node: Node): Label => ({ label: node.label, nodeId: node.nodeId, type: node.type });

  const toCallRow = (node: Node, direction: "right" | "left"): NodeCallRow => ({ ...toNodeLabel(node), direction });

  // an edge popup is the edge's two nodes and the child pairs bundled into it, which the edge collected as it was drawn
  const edgePopups: EdgePopups = new Map();
  for (const edge of graphEdges) {
    const labels: EdgeLabels[] = edge.children.map((children) => ({
      client: toRowLabel(children.client),
      server: toRowLabel(children.server),
    }));
    labels.sort(compareRows);

    // every drawn edge is a bundle of calls, so there is always something one level down: an empty popup would mean an edge whose
    // calls were lost rather than an unusual edge
    assert(labels.length > 0, `no calls one level down for ${edge.nodes.client.label} -> ${edge.nodes.server.label}`);

    const clientText = nodeIdToText(edge.nodes.client.nodeId);
    const serverText = nodeIdToText(edge.nodes.server.nodeId);
    edgePopups.set(nodeIdTextToEdgeIdText(clientText, serverText), { nodes: edge.nodes, labels });
  }

  // the calls which touch each node: one pass over the drawn edges, since both maps are rebuilt on every render and the graph is
  // thousands of nodes
  const callsByNode = new Map<string, NodeCallRow[]>();
  for (const edge of graphEdges) {
    const { client, server } = edge.nodes;
    getOrSet(callsByNode, nodeIdToText(client.nodeId), () => []).push(toCallRow(server, "right"));
    getOrSet(callsByNode, nodeIdToText(server.nodeId), () => []).push(toCallRow(client, "left"));
  }

  // one popup per drawn node: a visible one, or a hidden one which is drawn because something below it is visible
  const nodePopups: NodePopups = new Map();
  for (const node of nodes.allNodes.values()) {
    if (!isVisibleOrMixed(node)) continue;

    const key = nodeIdToText(node.nodeId);
    // the node's children are the children of its item, which is the item its id text names, and the tree shaped them already: a
    // closed node's are what it would reveal, an open one's are what it shows. A child which is not visible is not drawn, so it is
    // not in the popup either
    const item = getOrThrow(dbItemTree.mapItems, key);
    const children = item.children
      .filter((child) => itemStates.isVisibleDbItem(child))
      .map(toLabel)
      .sort(compareLabels);
    const calls = [...(callsByNode.get(key) ?? [])].sort(compareCalls);

    nodePopups.set(key, { node: toNodeLabel(node), children, calls });
  }

  return { edgePopups, nodePopups };
};
