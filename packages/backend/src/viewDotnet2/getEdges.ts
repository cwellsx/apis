import type { Node } from "../contracts-ui";
import { isParent, nodeIdToText } from "../contracts-ui";
import { anyIdToText, Id, IdAny } from "../sqlDotnet2";
import { nodeIdTextToEdgeIdText } from "../types";
import { assert, getOrSet, getOrThrow, isDefined } from "../utils";
import type { ItemStates } from "./createItemStates";
import type { DbArgs, DbCalls, DbEdges, DbItem, DbItemTree } from "./dbTypes";
import type { Nodes } from "./getNodes";

// The node a call is drawn to, and the child of that node the call comes from. An edge is a bundle of the calls one level below
// its two nodes -- the method-to-method calls between two collapsed types, the type-to-type calls between two collapsed
// namespaces -- so an endpoint answers both questions at once, and the walk up to the node passes the child on the way
export type NodePair = { node: Node; child: DbItem };

// One row of an edge's popup: the child of the client node and the child of the server node which a call or an argument was
// rolled up from
export type EdgeChildren = { client: DbItem; server: DbItem };

// A drawn edge: the two nodes it is drawn between, which is its header, and the child pairs bundled into it, which are its rows.
// That is the shape the popup contract asks for -- EdgeInfo in contracts-ui, less the naming of each row
export type GraphEdge = { nodes: { client: Node; server: Node }; children: EdgeChildren[] };

export const getEdges = (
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

  const edges: GraphEdge[] = [];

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
      edges.push(graphEdge);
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

  return edges;
};
