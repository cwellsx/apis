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

// this is optimized for performance
// the intent is that the state of tops is more likely to be edited than the state of items
// e.g. the user might show or hide a whole assembly or group of assemblies instead of specific items within the assembly
// so each intra-assembly map keyed by Id.AnyItemId is optional -- and when it doesn't exist then the run-time has a short-cut
export type DbBooleans = {
  tops: Map<Id.GroupId | Id.AssemblyId, boolean>;
  items: Map<Id.AssemblyId, Map<Id.AnyItemId, boolean>>;
};

export type DbViewState = { expanded: DbBooleans; hidden: DbBooleans };

export type DbItem = IdAny.AnyId & { label: string; type: AnyDotnetType; parent: DbItem | null; children: DbItem[] };

export type DbItemTree = { roots: DbItem[]; mapItems: Map<string, DbItem> };

export type DbCall = Omit<Sql.Call, "toSpecId">;
export type DbIntraCall = { fromId: Id.MethodDefId; toId: Id.MethodDefId };
export type DbCalls = { inter: DbCall[]; intra: Map<Id.AssemblyId, DbIntraCall[]> };
