import type { EdgeId, EdgeLabels, EdgePopups, Node } from "../contracts-ui";
import { isParent, nodeIdToText } from "../contracts-ui";
import { anyIdToText, Id, IdAny } from "../sqlDotnet2";
import { nodeIdsToEdgeId, nodeIdTextToEdgeIdText } from "../types";
import { assert, compareOrdinal, getOrSet, getOrThrow, isDefined } from "../utils";
import type { ItemLabels } from "./createItemLabels";
import type { ItemStates } from "./createItemStates";
import type { DbArgs, DbCalls, DbEdges, DbItem, DbItemTree } from "./dbTypes";
import type { Nodes } from "./getNodes";

// The node a call is drawn to, and the child of that node the call comes from. An edge is a bundle of the calls one level below
// its two nodes -- the method-to-method calls between two collapsed types, the type-to-type calls between two collapsed
// namespaces -- so an endpoint answers both questions at once, and the walk up to the node passes the child on the way
type NodePair = { node: Node; child: DbItem };

// One row of an edge's popup: the child of the client node and the child of the server node which a call or an argument was
// rolled up from
type EdgeChildren = { client: DbItem; server: DbItem };

// A drawn edge: the two nodes it is drawn between, which is its header, and the child pairs bundled into it, which are its rows.
// That is the shape the popup contract asks for -- EdgeInfo in contracts-ui, less the naming of each row
type GraphEdge = { nodes: { client: Node; server: Node }; children: EdgeChildren[] };

// The edges the view draws: one per pair of nodes a call or an argument is rolled up to, each holding the child pairs it was rolled up
// from. A call resolves to the nearest drawn node above it, which is what makes an edge the same edge however many calls it bundles
const getDrawnEdges = (
  dbItemTree: DbItemTree,
  allDbCalls: DbCalls,
  nodes: Nodes,
  allDbArgs: DbArgs,
  itemStates: ItemStates
): GraphEdge[] => {
  const { assemblies, allNodes } = nodes;

  // helper to get a node
  const getNode = (anyId: IdAny.AnyId): Node | undefined => allNodes.get(anyIdToText(anyId));

  const getItem = (anyId: IdAny.AnyId): DbItem => getOrThrow(dbItemTree.mapItems, anyIdToText(anyId));

  // The nearest drawn node at or above an item, and the child of that node the item comes from -- which is the item itself
  // when the item is the node, and is the endpoint of a call to a leaf of the view. An item which is expanded by default is
  // not a suitable child, because the view never shows it as a closed box: each suitable item overwrites the one below it, so
  // what the walk leaves is the highest item below the node which is not expanded by default, and a popup names what such a
  // namespace reveals rather than the namespace. The walk up the parents is the same question whether the item is a method
  // which was called or a type a call was instantiated with, which is what lets the two share the edge loops below. A
  // collapsed assembly needs no short-cut: its node is in allNodes, so the walk finds it like any other
  const findNode = (itemId: IdAny.ItemDefId): NodePair => {
    let item = getItem(itemId);
    let child = item;
    for (;;) {
      const node = getNode(item);
      if (node) return { node, child };
      // no node => look higher up
      const parent = item.parent;
      assert(isDefined(parent));
      if (!itemStates.isExpandedByDefault(item)) child = item;
      item = parent;
    }
  };

  const graphEdges: GraphEdge[] = [];

  // the drawn edges by their text, and per edge the child pairs it already holds
  const seen = new Map<string, GraphEdge>();
  const childrenSeen = new Map<string, Set<string>>();

  const addEdge = (client: NodePair, server: NodePair): void => {
    if (!client.node.isVisible || !server.node.isVisible) return;

    // a call within one node is not an edge: the same box at both ends. nodeId is an object, so this compares text --
    // nodeIdEquals in contracts-ui is commented out, and `===` on two NodeIds is never true
    const clientText = nodeIdToText(client.node.nodeId);
    const serverText = nodeIdToText(server.node.nodeId);
    if (clientText == serverText) return;

    const key = nodeIdTextToEdgeIdText(clientText, serverText);
    const found = seen.get(key);
    const graphEdge: GraphEdge = found ?? { nodes: { client: client.node, server: server.node }, children: [] };
    if (!found) {
      seen.set(key, graphEdge);
      graphEdges.push(graphEdge);
    }

    // an edge between two collapsed assemblies collects every call between them, and its rows are the pairs of children those
    // calls are in, so a pair is held once however many calls share it
    const childKey = nodeIdTextToEdgeIdText(anyIdToText(client.child), anyIdToText(server.child));
    const childKeys = getOrSet(childrenSeen, key, () => new Set<string>());
    if (childKeys.has(childKey)) return;
    childKeys.add(childKey);
    graphEdge.children.push({ client: client.child, server: server.child });
  };

  // A call and an argument are one question with a different far end, so the filters and the loops are written once,
  // over what the far end is: a method, or a type
  const addEdges = <TTo extends Id.AnyItemDefId>(allDbEdges: DbEdges<TTo>): void => {
    // inter-assembly edges, if both assemblies are visible-or-mixed
    allDbEdges.inter
      .filter((dbEdge) => assemblies.has(dbEdge.fromAssemblyId) && assemblies.has(dbEdge.toAssemblyId))
      .forEach((dbEdge) =>
        addEdge(
          findNode({ assemblyId: dbEdge.fromAssemblyId, id: dbEdge.fromId }),
          findNode({ assemblyId: dbEdge.toAssemblyId, id: dbEdge.toId })
        )
      );

    // intra-assembly edges, if their assembly is visible-or-mixed and is expanded
    [...allDbEdges.intra.entries()]
      .filter(([assemblyId]) => {
        const assembly = assemblies.get(assemblyId);
        return assembly ? isParent(assembly) : false;
      })
      .forEach(([assemblyId, dbIntraEdges]) =>
        dbIntraEdges.forEach((dbIntraEdge) =>
          addEdge(findNode({ assemblyId, id: dbIntraEdge.fromId }), findNode({ assemblyId, id: dbIntraEdge.toId }))
        )
      );
  };

  addEdges(allDbCalls);
  addEdges(allDbArgs);

  return graphEdges;
};

// the order of the rows is part of the contract, so it is decided here rather than by each front end
const compareRows = (x: EdgeLabels, y: EdgeLabels): number =>
  compareOrdinal(x.client.label, y.client.label) || compareOrdinal(x.server.label, y.server.label);

// What a drawn edge is shown as when it is hovered: the edge's own two nodes, which is the popup's header, and one row per child pair
// bundled into it -- each named in full and the rows sorted, so that every front end shows the same rows in the same order
const toEdgePopups = (graphEdges: GraphEdge[], itemLabels: ItemLabels): EdgePopups => {
  const edgePopups: EdgePopups = new Map();
  for (const edge of graphEdges) {
    const { client, server } = edge.nodes;
    const clientText = nodeIdToText(client.nodeId);
    const serverText = nodeIdToText(server.nodeId);

    // A row which is the edge's own two nodes says nothing the header does not: it is the case of an edge which is a single call
    // between two leaves, where there is nothing one level down on either side. Old had this rule as a test of the leaf type;
    // stated over the children it needs no leaf type, and it drops the same rows
    const isNodePair = (children: EdgeChildren): boolean =>
      anyIdToText(children.client) == clientText && anyIdToText(children.server) == serverText;
    const rows = edge.children.filter((children) => !isNodePair(children));

    // every drawn edge is a bundle of calls, so a row is expected: an edge with none is an edge which is itself one call
    assert(
      rows.length > 0 || edge.children.every(isNodePair),
      `no calls one level down for ${client.label} -> ${server.label}`
    );

    const labels: EdgeLabels[] = rows.map((children) => ({
      client: itemLabels.toRowLabel(children.client),
      server: itemLabels.toRowLabel(children.server),
    }));
    labels.sort(compareRows);

    edgePopups.set(nodeIdTextToEdgeIdText(clientText, serverText), { nodes: edge.nodes, labels });
  }
  return edgePopups;
};

// An edge is drawn as one pair of node ids and hovered as one popup: the two are projections of the same drawn edges, so they are made
// from one list rather than by walking the calls twice
export const getEdges = (
  dbItemTree: DbItemTree,
  allDbCalls: DbCalls,
  nodes: Nodes,
  allDbArgs: DbArgs,
  itemStates: ItemStates,
  itemLabels: ItemLabels
): { edges: EdgeId[]; edgePopups: EdgePopups } => {
  const graphEdges = getDrawnEdges(dbItemTree, allDbCalls, nodes, allDbArgs, itemStates);
  const edges = graphEdges.map((edge) => nodeIdsToEdgeId(edge.nodes.client.nodeId, edge.nodes.server.nodeId));
  const edgePopups = toEdgePopups(graphEdges, itemLabels);
  return { edges, edgePopups };
};
