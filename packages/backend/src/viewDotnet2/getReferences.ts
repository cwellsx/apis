import type { EdgeId } from "../contracts-ui";
import type { Sql } from "../sqlDotnet2";
import { nodeIdsToEdgeId } from "../types";
import type { Nodes } from "./getNodes";

// The references view draws an assembly's references, so an edge is the reference itself: an assembly is the leaf of this view, so
// there is no bundle to roll up and nothing one level below to explain -- which is why this view has no popups. Both ends have to be
// drawn, which is the rule the calls view applies to an edge's two nodes as well
export const getReferences = (nodes: Nodes, references: Sql.Reference[]): EdgeId[] => {
  const { assemblies } = nodes;
  const edges: EdgeId[] = [];

  for (const reference of references) {
    // an assembly does not reference itself, but an edge is two nodes either way
    if (reference.fromId == reference.toId) continue;

    // the map holds the assemblies the graph draws, so an end which is hidden is not in it
    const client = assemblies.get(reference.fromId);
    const server = assemblies.get(reference.toId);
    if (!client?.isVisible || !server?.isVisible) continue;

    edges.push(nodeIdsToEdgeId(client.nodeId, server.nodeId));
  }

  return edges;
};
