import type { DotnetOptions } from "../contracts-config";
import { Label, NodeType, textToNodeId } from "../contracts-ui";
import { Id, IdBig } from "../id";
import type { Sql } from "../sqlDotnet";
import { getOrSet, getOrThrow, partition } from "../utils";
import type { AddToParent, Forest, Numeric } from "../viewCommon";
import { clusterNamespaces, clusterTypes } from "./clusterNamespaces";

// the tree, and for each namespace or type hidden inside one of its nodes, the id of the node it is hidden in
export type DotnetForest = {
  forest: Forest;
  hiddenIn: Map<Id.CallFromId, Id.CallFromId>;
  // the visible children of closed nodes
  closedChildren: Map<string, Label[]>;
};

// the contents of a trunk whose leaves are methods: the namespaces of the expanded assemblies, their types, and the
// methods of the expanded types. A namespace or type which is clustered is not a node of its own, and its calls are
// the calls of the node it is hidden in.
export const toMethodForest = (
  addToParent: AddToParent<Numeric>,
  trunk: Forest,
  isExpandedId: (id: Id.AnyBigId) => boolean,
  isVisibleId: (id: Id.AnyBigId, parentIsVisible: boolean) => boolean,
  sqlTables: Sql.Tables,
  options: DotnetOptions,
  assemblies: Sql.Assembly[]
): DotnetForest => {
  const closedChildren = new Map<string, Label[]>();

  const addClosedChild = (key: string, label: Label): void => {
    getOrSet(closedChildren, key, () => []).push(label);
  };

  const isVisibleNode = (parentId: string) => getOrThrow(trunk.allNodes, parentId).isVisible;

  // a child is visible when its parent is, unless the child has a state of its own which overrides it
  const isVisibleChild = (id: Id.AnyBigId, parentId: string) => isVisibleId(id, isVisibleNode(parentId));

  // assemblies
  const allAssemblyIds = assemblies.filter((item) => trunk.allNodes.has(item.id.toString())).map((item) => item.id);

  // namespaces
  const [namespacesOfExpanded, namespacesOfClosed] = partition(
    sqlTables.namespaces.selectWhereIn("assemblyId", allAssemblyIds),
    (namespace) => isExpandedId(IdBig.toBigAssemblyId(namespace.assemblyId))
  );

  // namespaces of closed assemblies are only for the purpose of being added to the closedChildren map
  namespacesOfClosed.forEach((namespace) => {
    // clustered: only the first layer of a collapsed assembly is what it would reveal; unclustered: a nested
    // namespace is still a child of its assembly, so every namespace is
    if (options.clusterNamespaces && namespace.declaringNamespaceId) return;
    const assemblyId = namespace.assemblyId.toString();
    if (isVisibleChild(namespace.id, assemblyId))
      addClosedChild(assemblyId, {
        label: namespace.name,
        nodeId: textToNodeId(namespace.id.toString()),
        type: NodeType.Namespace,
      });
  });

  // when namespaces are clustered, the visible ones are nodes in the forest, and the ones which are hidden inside them are not nodes
  const clusteredNamespaces = clusterNamespaces(namespacesOfExpanded, options.clusterNamespaces, isExpandedId);
  clusteredNamespaces.visible.forEach(({ item: namespace, parentId }) =>
    addToParent(trunk, namespace, NodeType.Namespace, parentId.toString())
  );

  // a namespace hidden inside a node is not a node itself, so its calls are the calls of the node it is hidden in
  const hiddenIn = new Map<Id.CallFromId, Id.CallFromId>();
  const addHiddenTo = <TId extends Id.CallFromId>(hiddenIds: Set<TId>, visibleId: TId): void => {
    if (isVisibleNode(visibleId.toString())) hiddenIds.forEach((hiddenId) => hiddenIn.set(hiddenId, visibleId));
    // else an invisible node has no calls in the graph, and neither do the namespaces inside it
  };

  clusteredNamespaces.hiddenByVisible.forEach(addHiddenTo);

  const hiddenNamespaces = new Set<Id.NamespaceId>();
  clusteredNamespaces.hiddenByVisible.forEach((ids) => ids.forEach((id) => hiddenNamespaces.add(id)));

  // select typeName by assemblyId because namespaceId is nullable
  const expandedAssemblyIds = allAssemblyIds.filter((id) => isExpandedId(IdBig.toBigAssemblyId(id)));
  const [typeNamesOfExpanded, typeNamesOfClosed] = partition(
    sqlTables.typeNames.selectWhereIn("assemblyId", expandedAssemblyIds),
    (typeName) =>
      !typeName.namespaceId || (isExpandedId(typeName.namespaceId) && !hiddenNamespaces.has(typeName.namespaceId))
  );

  typeNamesOfClosed.forEach((typeName) => {
    // a hidden namespace contributes nothing; a clustered collapsed namespace contributes only its root types,
    // while an unclustered one has every type as a child
    if (hiddenNamespaces.has(typeName.namespaceId!) || (options.clusterTypes && typeName.declaringTypeId)) return;
    const namespaceId = typeName.namespaceId!.toString();
    if (isVisibleChild(typeName.id, namespaceId))
      addClosedChild(namespaceId, {
        label: typeName.name,
        nodeId: textToNodeId(typeName.id.toString()),
        type: NodeType.Type,
      });
  });

  const clusteredTypeNames = clusterTypes(typeNamesOfExpanded, options.clusterTypes, isExpandedId);
  clusteredTypeNames.visible.forEach(({ item: typeName, parentId }) =>
    addToParent(trunk, typeName, NodeType.Type, parentId.toString())
  );
  clusteredTypeNames.hiddenByVisible.forEach(addHiddenTo);

  // visible types
  const visibleTypeIds = clusteredTypeNames.visible.map((clusteredTypeName) => clusteredTypeName.item.id);

  // method names
  const [methodNamesOfExpanded, methodNamesOfClosed] = partition(
    sqlTables.methodNames.selectWhereIn("typeId", visibleTypeIds),
    (methodName) => isExpandedId(methodName.typeId)
  );

  methodNamesOfClosed.forEach((methodName) => {
    const typeId = methodName.typeId.toString();
    if (isVisibleChild(methodName.id, typeId))
      addClosedChild(typeId, {
        label: methodName.name,
        nodeId: textToNodeId(methodName.id.toString()),
        type: NodeType.Method,
      });
  });

  methodNamesOfExpanded.forEach((methodName) =>
    addToParent(trunk, methodName, NodeType.Method, methodName.typeId.toString())
  );

  return { forest: trunk, hiddenIn, closedChildren };
};
