import type { AnyLeafType, Node, Parent } from "../contracts-ui";
import { isMixed, isVisibleOrMixed, nodeIdToText, textToNodeId } from "../contracts-ui";
import type { Id } from "../sqlDotnet2";
import { anyIdToText, IdAny } from "../sqlDotnet2";
import type { ItemStates } from "./createItemStates";
import type { DbItem, DbItemTree } from "./dbTypes";

export type Nodes = { roots: Node[]; assemblies: Map<Id.AssemblyId, Node>; allNodes: Map<string, Node> };

// return an array of root nodes
// - convert DbItem to Node
// - convert all roots plus the children of any expanded items
export const getNodes = (dbItemTree: DbItemTree, itemStates: ItemStates, leafType: AnyLeafType): Nodes => {
  // the last level of the .NET tree is drawn as one box: a method in the calls view, and an assembly in the references view, whose tree
  // stops there. Which it is, is the view's leaf type
  const isLeaf = (dbItem: DbItem): boolean => dbItem.type == leafType;

  const assemblies: Map<Id.AssemblyId, Node> = new Map();
  const allNodes: Map<string, Node> = new Map();

  // every node passes through here once it is complete: an expanded node's isMixed is only known after its children
  // are converted, so recording the assembly where its node is created would read a flag which is still false
  const record = (dbItem: DbItem, node: Node): Node => {
    allNodes.set(nodeIdToText(node.nodeId), node);
    if (IdAny.isAssemblyId(dbItem) && isVisibleOrMixed(node)) assemblies.set(dbItem.id, node);
    return node;
  };

  // the tree is precalculated and sorted, so a node is a conversion of one item and a decision about its children
  const toNode = (dbItem: DbItem, parent: Parent | null): Node => {
    // the assembly is part of the node id because a metadata token is unique only within its own module
    const partial = {
      isVisible: itemStates.isVisibleDbItem(dbItem),
      label: dbItem.label,
      nodeId: textToNodeId(anyIdToText(dbItem)),
      parent,
      type: dbItem.type,
    };

    if (isLeaf(dbItem)) return record(dbItem, { ...partial, collapsible: "none" });

    // a collapsed node holds nothing below it: its children are not converted until it is expanded
    if (!itemStates.isExpanded(dbItem)) return record(dbItem, { ...partial, collapsible: "collapsed" });

    // an expanded node exists before its children, because each of them points back at it
    const children: Node[] = [];
    const node: Parent = { ...partial, collapsible: "expanded", isMixed: false, children };
    dbItem.children.forEach((child) => children.push(toNode(child, node)));

    // mixed is a node whose subtree is not all of one visibility -- a visible node with a hidden child, or a hidden
    // one with a visible child -- which draws its checkbox as neither checked nor unchecked. It is also what draws a
    // hidden node when a visible descendant must sit in it
    node.isMixed = children.some((child) => child.isVisible != node.isVisible || isMixed(child));

    return record(dbItem, node);
  };

  const roots = dbItemTree.roots.map((root) => toNode(root, null));

  return { roots, assemblies, allNodes };
};
