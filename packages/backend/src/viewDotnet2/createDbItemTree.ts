import type { DotnetOptions } from "../contracts-config";
import { type AnyDotnetType, type AnyLeafType, NodeType } from "../contracts-ui";
import { toBoolean } from "../sqlCommon2";
import type { Id, Sql } from "../sqlDotnet2";
import { anyIdToText, IdAny, netFrameworkGroup, nullId, numbersToAnyId } from "../sqlDotnet2";
import { assert, compareOrdinal, findLongestPrefix, getOrThrow } from "../utils";
import type { DbAssemblies, DbItem, DbItemTree } from "./dbTypes";

type AnyRow = Sql.Group | Sql.Assembly | Sql.Namespace | Sql.TypeName | Sql.MethodName;

export const createDbItemTree = (
  groups: Sql.Group[],
  dbAssemblies: DbAssemblies,
  options: DotnetOptions,
  leafType: AnyLeafType
): DbItemTree => {
  const separator = "."; // the delimiter within the names of the .NET tree
  const nameDepth = (name: string): number => name.split(separator).length;

  const mapItems: Map<string, DbItem> = new Map();

  const toItem = (assemblyId: number, row: AnyRow, parent: DbItem | null, type: AnyDotnetType): DbItem => {
    const anyId = numbersToAnyId(assemblyId, row.id);
    const key = anyIdToText(anyId);
    // before anything is linked, so that a duplicate key leaves no half-built tree behind
    assert(!mapItems.has(key));
    const item = { ...anyId, label: row.name, type, parent, children: [] };
    mapItems.set(key, item);
    if (parent) parent.children.push(item);
    return item;
  };

  // closure over a cluster of names
  const clusteredNames = (assemblyId: number, defaultParent: DbItem | null) => {
    const clusteredItems: DbItem[] = [];

    const addItem = (row: AnyRow, type: AnyDotnetType, parentItems?: DbItem[]): void => {
      const parent =
        findLongestPrefix(row.name, parentItems ?? clusteredItems, (item) => item.label, separator) ?? defaultParent;
      clusteredItems.push(toItem(assemblyId, row, parent, type));
    };

    const getClustered = (rows: AnyRow[], type: AnyDotnetType, parentItems?: DbItem[]): DbItem[] => {
      rows.sort((x, y) => nameDepth(x.name) - nameDepth(y.name)).forEach((row) => addItem(row, type, parentItems));
      return clusteredItems;
    };

    return getClustered;
  };

  const assemblies = [...dbAssemblies.values()].map((dbAssembly) => dbAssembly.assembly);

  const createTopItems = (isMicrosoft: boolean, defaultParent: DbItem | null): DbItem[] => {
    const isSideOf = (row: Sql.Group | Sql.Assembly): boolean => toBoolean(row.isMicrosoft) === isMicrosoft;

    const getClustered = clusteredNames(nullId, defaultParent);
    const allGroupItems = getClustered(groups.filter(isSideOf), NodeType.Group);
    // clone allGroupItems so it's not mutated when assemblies are added
    // assemblies are only clustered by groups, not by other assemblies
    // return all the top items i.e. all groups and assemblies
    return getClustered(assemblies.filter(isSideOf), NodeType.Assembly, [...allGroupItems]);
  };

  const sortByDeclaringType = (typeNames: Sql.TypeName[]): void => {
    const mapTypeNames = new Map<Id.TypeDefId, Sql.TypeName>(typeNames.map((typeName) => [typeName.id, typeName]));

    // the length of the chain of declaring types above it: a declaring type is always one shallower than what it declares
    const depths = new Map<Id.TypeDefId, number>();
    const depthOf = (typeName: Sql.TypeName): number => {
      const found = depths.get(typeName.id);
      if (found !== undefined) return found; // `!found` would be wrong: depth 0 is falsy
      const typeDepth = typeName.declaringTypeId ? 1 + depthOf(getOrThrow(mapTypeNames, typeName.declaringTypeId)) : 0;
      depths.set(typeName.id, typeDepth);
      return typeDepth;
    };

    typeNames.sort((x, y) => depthOf(x) - depthOf(y));
  };

  // non-Microsoft items: the groups and assemblies, the ones with no parent being the roots
  const roots = createTopItems(false, null).filter((item) => !item.parent);
  roots.sort((x, y) => compareOrdinal(x.label, y.label)); // a mixture of groups and assemblies

  // the Microsoft items are linked under a synthetic group as each one is made, and it is the last of the roots
  const netFramework = toItem(nullId, netFrameworkGroup, null, NodeType.Group);
  createTopItems(true, netFramework);
  roots.push(netFramework);

  // The assembly items alone, keyed by assembly: mapItems holds every item of the tree keyed by its id text, so this is
  // the same data asked a different way -- and the assembly part of an id is what says that an item is an assembly
  const mapAssemblyItems = new Map<Id.AssemblyId, DbItem>();
  mapItems.forEach((item) => {
    if (IdAny.isAssemblyId(item)) mapAssemblyItems.set(item.id, item);
  });

  // all items of the tree alphabetically, which the trunk needs on its own when the view stops at the assemblies
  const sortItems = (items: DbItem[]): void => {
    items.sort((x, y) => compareOrdinal(x.label, y.label));
    items.forEach((item) => {
      if (item.children.length) sortItems(item.children);
    });
  };
  const sortTree = (): void => roots.forEach((root) => sortItems(root.children));

  // The references view stops at the assemblies: an assembly is the leaf of that view, so the namespaces, types and methods below it are
  // not items of this tree at all -- which is what draws an assembly with nothing beneath it. The trunk is complete by here, so it is the
  // whole tree for that view
  if (leafType == NodeType.Assembly) {
    sortTree();
    return { roots, mapItems };
  }

  // convert the items within each assembly
  // NB that the Id of these items is unique only within its containing assembly
  for (const [assemblyId, dbAssembly] of dbAssemblies.entries()) {
    // assembly
    const assembly = getOrThrow(mapAssemblyItems, assemblyId);

    // namespace
    const namespaceRows = [...dbAssembly.namespaces.values()];
    const namespaceItems = options.clusterNamespaces
      ? clusteredNames(assemblyId, assembly)(namespaceRows, NodeType.Namespace)
      : namespaceRows.map((namespace) => toItem(assemblyId, namespace, assembly, NodeType.Namespace));
    // per assembly, so a bare id is a key here -- the map across the whole tree is mapItems
    const mapNamespaces: Map<Id.AnyId, DbItem> = new Map(namespaceItems.map((item) => [item.id, item]));

    // typeName
    const typeNameRows = [...dbAssembly.typeNames.values()];
    if (options.clusterTypes) sortByDeclaringType(typeNameRows);
    const mapTypeNames: Map<Id.AnyId, DbItem> = new Map(); // per assembly as well
    for (const typeName of typeNameRows) {
      const parent =
        options.clusterTypes && typeName.declaringTypeId
          ? getOrThrow(mapTypeNames, typeName.declaringTypeId)
          : typeName.namespaceId
            ? getOrThrow(mapNamespaces, typeName.namespaceId)
            : assembly;
      const item = toItem(assemblyId, typeName, parent, NodeType.Type);
      mapTypeNames.set(item.id, item);
    }

    // method
    [...dbAssembly.methodNames.values()].forEach((methodName) =>
      toItem(assemblyId, methodName, getOrThrow(mapTypeNames, methodName.typeId), NodeType.Method)
    );
  }

  // sort all tree alphabetically
  sortTree();

  return { roots, mapItems };
};
