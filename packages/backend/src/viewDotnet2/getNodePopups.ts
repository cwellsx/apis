import type { EdgePopups, Label, Node, NodeCallRow, NodePopups } from "../contracts-ui";
import { isVisibleOrMixed, nodeIdToText } from "../contracts-ui";
import { compareOrdinal, getOrSet, getOrThrow } from "../utils";
import type { ItemLabels } from "./createItemLabels";
import type { ItemStates } from "./createItemStates";
import type { DbItemTree } from "./dbTypes";
import type { Nodes } from "./getNodes";

const compareLabels = (x: Label, y: Label): number =>
  compareOrdinal(x.type, y.type) || compareOrdinal(x.label, y.label);

// the order of the rows is part of the contract, so it is decided here rather than by each front end
const compareCalls = (x: NodeCallRow, y: NodeCallRow): number =>
  compareOrdinal(x.direction, y.direction) || compareOrdinal(x.type, y.type) || compareOrdinal(x.label, y.label);

// A node popup is what is inside the node -- its item's children, as the tree shaped them -- and the calls which touch it. The calls
// are the drawn edges one endpoint at a time, and an edge popup holds the two nodes its edge was drawn between, so the edge popups are
// what they are gathered from: nothing else of an edge is needed, since its rows are the level below, which the tree already has
export const getNodePopups = (
  nodes: Nodes,
  dbItemTree: DbItemTree,
  edgePopups: EdgePopups,
  itemStates: ItemStates,
  itemLabels: ItemLabels
): NodePopups => {
  const toCallRow = (node: Node, direction: "right" | "left"): NodeCallRow => ({
    ...itemLabels.toNodeLabel(node),
    direction,
  });

  // the calls which touch each node: an edge is a row in the calls of both its ends, named by the other end, and pointing right
  // when the node it is listed under is the client of the call
  const callsByNode = new Map<string, NodeCallRow[]>();
  for (const edgePopup of edgePopups.values()) {
    const { client, server } = edgePopup.nodes;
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
      .map(itemLabels.toLabel)
      .sort(compareLabels);
    const calls = [...(callsByNode.get(key) ?? [])].sort(compareCalls);

    nodePopups.set(key, { node: itemLabels.toNodeLabel(node), children, calls });
  }

  return nodePopups;
};
