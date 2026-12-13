import type { EdgeId, Node } from "../contracts-ui";
import { isParent, nodeIdToText } from "../contracts-ui";
import { anyIdToText, Id, IdAny } from "../sqlDotnet2";
import { nodeIdsToEdgeId, nodeIdTextToEdgeIdText } from "../types";
import { assert, getOrThrow, isDefined } from "../utils";
import type { DbCalls, DbIntraCall, DbItem, DbItemTree } from "./dbTypes";
import type { Nodes } from "./getNodes";

export const getEdges = (dbItemTree: DbItemTree, allDbCalls: DbCalls, nodes: Nodes): EdgeId[] => {
  const { assemblies, allNodes } = nodes;

  const visibleDbCalls: DbCalls = {
    // show inter-assembly calls if both assemblies are visible-or-mixed
    inter: allDbCalls.inter.filter(
      (dbCall) => assemblies.has(dbCall.fromAssemblyId) && assemblies.has(dbCall.toAssemblyId)
    ),
    // show intra-assembly calls if its assembly is visible-or-mixed and is expanded
    intra: new Map<Id.AssemblyId, DbIntraCall[]>(
      [...allDbCalls.intra.entries()].filter((it) => {
        const assembly = assemblies.get(it[0]);
        return assembly ? isParent(assembly) : false;
      })
    ),
  };

  // map of unexpanded assemblies as a short-cut
  const unexpanded: Map<Id.AssemblyId, Node> = new Map<Id.AssemblyId, Node>(
    [...assemblies.entries()].filter((it) => !isParent(it[1]))
  );

  // helper to get a node
  const getNode = (anyId: IdAny.AnyId): Node | undefined => allNodes.get(anyIdToText(anyId));

  const getItem = (anyId: IdAny.AnyId): DbItem => getOrThrow(dbItemTree.mapItems, anyIdToText(anyId));

  const findNode = (methodId: IdAny.ItemDefId): Node => {
    // if assembly is not expanded
    const assembly = unexpanded.get(methodId.assemblyId);
    if (assembly) return assembly;
    // if method is in the tree
    const method = getNode(methodId);
    if (method) return method;
    // search items until we find a Node
    let item = getItem(methodId);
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

  visibleDbCalls.inter.forEach((dbCall) =>
    addEdge(
      findNode({ assemblyId: dbCall.fromAssemblyId, id: dbCall.fromId }),
      findNode({ assemblyId: dbCall.toAssemblyId, id: dbCall.toId })
    )
  );

  [...visibleDbCalls.intra].forEach(([assemblyId, dbIntraCalls]) => {
    dbIntraCalls.forEach((dbIntraCall) =>
      addEdge(findNode({ assemblyId, id: dbIntraCall.fromId }), findNode({ assemblyId, id: dbIntraCall.toId }))
    );
  });

  return edges;
};
