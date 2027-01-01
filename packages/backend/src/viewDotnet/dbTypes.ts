import type { AnyDotnetType } from "../contracts-ui";
import type { Id, IdAny, Sql } from "../sqlDotnet";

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

// An edge is a call, or a use of a type by a call: the two differ in what the far end is -- a method which was called,
// or a type the call was instantiated with -- and in nothing else, so the far end is the parameter. What it is, is an
// item of the tree, because an edge is drawn between nodes and a spec is not a node.
export type DbEdge<TTo extends Id.AnyItemDefId> = {
  fromAssemblyId: Id.AssemblyId;
  fromId: Id.MethodDefId;
  toAssemblyId: Id.AssemblyId;
  toId: TTo;
};
export type DbIntraEdge<TTo extends Id.AnyItemDefId> = { fromId: Id.MethodDefId; toId: TTo };
export type DbEdges<TTo extends Id.AnyItemDefId> = {
  inter: DbEdge<TTo>[];
  intra: Map<Id.AssemblyId, DbIntraEdge<TTo>[]>;
};

// what a call row says, less the instantiation it was made through, which is an argument rather than an edge
export type DbCall = DbEdge<Id.MethodDefId>;
export type DbIntraCall = DbIntraEdge<Id.MethodDefId>;
export type DbCalls = DbEdges<Id.MethodDefId>;

// A call attributed to a type it was not made to: the type the callee was instantiated with, which a call to a generic
// method is also a use of. The caller is a method, as it is for a call, so both ends roll up the same way.
export type DbArg = DbEdge<Id.TypeDefId>;
export type DbIntraArg = DbIntraEdge<Id.TypeDefId>;
export type DbArgs = DbEdges<Id.TypeDefId>;

export type DbCaller = { intra?: Id.MethodDefId[]; inter?: [Id.AssemblyId, Id.MethodDefId][] };
export type DbCallers = Map<Id.AssemblyId, Map<Id.MethodDefId, DbCaller>>;
