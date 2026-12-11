import type { AnyDotnetType } from "../contracts-ui";
import type { Id, IdAny, Sql } from "../sqlDotnet2";

// One assembly of the model, and the rows of each table which belong to it, keyed by their id within the assembly --
// a metadata token is unique within its own module, so the assembly part of the key is the record itself.
export type DbAssembly = {
  assembly: Sql.Assembly;
  namespaces: Map<Id.NamespaceId, Sql.Namespace>;
  typeNames: Map<Id.TypeDefId, Sql.TypeName>;
  typeSpecs: Map<Id.TypeSpecId, Sql.TypeSpec>;
  methodNames: Map<Id.MethodDefId, Sql.MethodName>;
  methodSpecs: Map<Id.MethodSpecId, Sql.MethodSpec>;
};

export type DbAssemblies = Map<Id.AssemblyId, DbAssembly>;

export type DbViewStates = {
  groups: Map<Id.GroupId, boolean>;
  assemblies: Map<Id.AssemblyId, boolean>;
  items: Map<Id.AssemblyId, Map<Id.AnyItemId, boolean>>;
};

export type DbViewState = { expanded: DbViewStates; hidden: DbViewStates };

export type DbItem = IdAny.AnyId & { label: string; type: AnyDotnetType; parent: DbItem | null; children: DbItem[] };

export type DbItemTree = { roots: DbItem[]; mapItems: Map<string, DbItem> };
