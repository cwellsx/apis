import type { EdgeId, Node } from "../contracts-ui";
import { isParent, nodeIdToText } from "../contracts-ui";
import { anyIdToText, Id, IdAny } from "../sqlDotnet2";
import { nodeIdsToEdgeId, nodeIdTextToEdgeIdText } from "../types";
import { assert, getOrThrow, isDefined } from "../utils";
import type { DbArgs, DbCalls, DbEdges, DbItem, DbItemTree } from "./dbTypes";
import type { Nodes } from "./getNodes";

export const getEdges = (dbItemTree: DbItemTree, allDbCalls: DbCalls, nodes: Nodes, allDbArgs: DbArgs): EdgeId[] => {
  const { assemblies, allNodes } = nodes;

  // map of unexpanded assemblies as a short-cut
  const unexpanded: Map<Id.AssemblyId, Node> = new Map<Id.AssemblyId, Node>(
    [...assemblies.entries()].filter((it) => !isParent(it[1]))
  );

  // helper to get a node
  const getNode = (anyId: IdAny.AnyId): Node | undefined => allNodes.get(anyIdToText(anyId));

  const getItem = (anyId: IdAny.AnyId): DbItem => getOrThrow(dbItemTree.mapItems, anyIdToText(anyId));

  // The nearest drawn node at or above an item, whatever the item is: a method which was called, or a type a call was
  // instantiated with. The walk up its parents is the same question either way, which is what lets the two share the
  // edge loops below
  const findNode = (itemId: IdAny.ItemDefId): Node => {
    // if assembly is not expanded
    const assembly = unexpanded.get(itemId.assemblyId);
    if (assembly) return assembly;
    // if the item is in the tree
    const itemNode = getNode(itemId);
    if (itemNode) return itemNode;
    // search items until we find a Node
    let item = getItem(itemId);
    for (;;) {
      const parent = item.parent;
      assert(isDefined(parent));
      const node = getNode(parent);
      if (node) return node;
      item = parent;
    }
  };

  const edges: EdgeId[] = [];
  const seen = new Set<string>();

  const addEdge = (client: Node, server: Node): void => {
    if (!client.isVisible || !server.isVisible) return;

    // a call within one node is not an edge: the same box at both ends. nodeId is an object, so this compares text --
    // nodeIdEquals in contracts-ui is commented out, and `===` on two NodeIds is never true
    const clientText = nodeIdToText(client.nodeId);
    const serverText = nodeIdToText(server.nodeId);
    if (clientText == serverText) return;

    const key = nodeIdTextToEdgeIdText(clientText, serverText);
    if (seen.has(key)) return;
    seen.add(key);
    edges.push(nodeIdsToEdgeId(client.nodeId, server.nodeId));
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
