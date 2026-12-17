import type { All } from "../contracts-dotnet";
import { getAllMethodInfos, getAllTypeInfos, getAssemblies, getReferences } from "./getFromDotnet";
import { getFullNames } from "./getFullNames";
import { getGroups } from "./getGroups";
import type * as Id from "./idTypes";
import * as Schema from "./schema";

export const insertAll = (all: All, tables: Schema.Tables) => {
  // assemblies
  const assemblies = getAssemblies(all);
  tables.assemblies.insertMany(assemblies);
  const assemblyIds = new Map<string, Id.AssemblyId>(assemblies.map((it) => [it.name, it.id]));

  // references
  tables.references.insertMany(getReferences(all, assemblyIds));

  const { namespaces, typeNames, members, genericParams, typeSpecs, methodSpecs, methodNames, signatureTypes } =
    getAllTypeInfos(all, assemblyIds);

  tables.namespaces.insertMany(namespaces);
  tables.typeNames.insertMany(typeNames);
  tables.members.insertMany(members);
  tables.genericParams.insertMany(genericParams);
  tables.typeSpecs.insertMany(typeSpecs);
  tables.methodSpecs.insertMany(methodSpecs);
  tables.methodNames.insertMany(methodNames);
  tables.signatureTypes.insertMany(signatureTypes);

  const { decompiled, calls } = getAllMethodInfos(all, assemblyIds, methodSpecs);

  tables.decompiled.insertMany(decompiled);
  tables.calls.insertMany(calls);

  tables.fullNames.insertMany(
    getFullNames({
      assemblies,
      namespaces,
      genericParams,
      signatureTypes,
      typeNames,
      typeSpecs,
      methodNames,
      methodSpecs,
    })
  );

  tables.groups.insertMany(getGroups(assemblies));

  // insert one view of each view type
  tables.views.insertAuto({ viewType: "calls", viewName: "Method Calls" });
  tables.views.insertAuto({ viewType: "references", viewName: "Assembly References" });
};
