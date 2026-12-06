import { SqlDatabase, SqlTable } from "sqlio";
import type { DotnetOptions } from "../contracts-config";
import { defaultDotnetOptions } from "../contracts-config";
import * as SqlCommon2 from "../sqlCommon2";
import { log } from "../utils";
import type * as Id from "./idTypes";
import { textToViewId, viewIdToText } from "./idView";
import { zero } from "./idZero";
import { MembersJson } from "./schemaMemberJson";
import { ViewType } from "./viewType";

const schemaVersion = 1;

// config

type ConfigKeys = "viewId";
type ConfigKvps = SqlCommon2.ConfigKvpT<ConfigKeys>;
type Config = SqlCommon2.ConfigT<"viewId"> & {
  getViewId: () => Id.ViewId | undefined;
  setViewId: (value: Id.ViewId) => void;
};
const newConfig = (table: SqlTable<ConfigKvps>): Config => {
  const base = SqlCommon2.configT<"viewId">(table);
  return {
    ...base,
    getViewId: () => textToViewId(base.getConfig("viewId")),
    setViewId: (value: Id.ViewId) => base.setConfig("viewId", viewIdToText(value)),
  };
};

// Ancestor

// The ancestors table is not part of this schema: the view is built from the model in memory, which knows the
// nodes below a node, and the states that used to be found through it are cleared by the caller instead.

// // Parent

// // The kinds are bits, so that a query can ask for one kind or for several with a single parameter: the popup asks
// // for the direct children of a node, and for the namespaces clustered into it as well when the option is on.
// export const ParentKind = { Direct: 1n, ClusteredNamespace: 2n, ClusteredType: 4n } as const;
// export type ParentKind = (typeof ParentKind)[keyof typeof ParentKind];

// // a node and one of the things inside it, one level down: a namespace's types, a type's methods, an assembly's
// // namespaces, and -- when the namespaces are clustered -- a namespace's declaring namespace
// export type Parent = { parentId: Id.AnyBigId; childId: Id.AnyBigId; kind: ParentKind };

// Caution -- don't use AnyId which is a mixture of bigint and number types

// a field which can be null is a nullable column of its table: see the nullable options in newTables

export type Assembly = { id: Id.AssemblyId; name: string; isMicrosoft: SqlCommon2.Boolean };
export type Namespace = {
  id: Id.NamespaceId;
  assemblyId: Id.AssemblyId;
  name: string;
  // the namespace, in the same assembly, whose name is the longest prefix of this one -- Foo.Bar for Foo.Bar.Baz
  declaringNamespaceId: Id.NamespaceId | null;
};
export type TypeName = {
  id: Id.TypeDefId;
  assemblyId: Id.AssemblyId;
  namespaceId: Id.NamespaceId | null;
  name: string;
  declaringTypeId: Id.TypeDefId | null;
};

// CAUTION the MembersJson contains Dotnet.TypeId e.g. fieldType, eventHandlerType, propertyType etc.
// currently this program doesn't display Member data -- these Dotnet types must be decoded before members are displayed
export type Member = {
  assemblyId: Id.AssemblyId;
  id: Id.MemberId;
  typeId: Id.TypeDefId;
  name: string;
  json: MembersJson;
};

export type Reference = { fromId: Id.AssemblyId; toId: Id.AssemblyId };

export type MethodName = {
  assemblyId: Id.AssemblyId;
  id: Id.MethodDefId;
  typeId: Id.TypeDefId;
  name: string;
  returnTypeAssemblyId: Id.AssemblyId;
  returnTypeId: Id.TypeId;
};

export type TypeSpec = {
  assemblyId: Id.AssemblyId;
  id: Id.TypeSpecId;
  resolvedAssemblyId: Id.AssemblyId;
  resolvedId: Id.BaseTypeId;
  suffix: string | null;
};
export type MethodSpec = {
  assemblyId: Id.AssemblyId;
  id: Id.MethodSpecId;
  resolvedAssemblyId: Id.AssemblyId;
  resolvedId: Id.MethodDefId;
  declaringTypeSpecId: Id.TypeSpecId | null;
};

// SignatureTypes is used for generic type arguments, for method parameters, and for generic method arguments
export type SignatureType = {
  assemblyId: Id.AssemblyId;
  ownerId: Id.AnyOwnerId;
  seqno: number;
  argumentAssemblyId: Id.AssemblyId;
  argumentId: Id.TypeId;
};

export type GenericParam = {
  assemblyId: Id.AssemblyId;
  id: Id.GenericParamId;
  ownerId: Id.AnyDefId;
  seqno: number;
  name: string;
};

export type Decompiled = { assemblyId: Id.AssemblyId; id: Id.MethodDefId; asText: string };
export type Call = {
  fromAssemblyId: Id.AssemblyId;
  fromId: Id.MethodDefId;
  toAssemblyId: Id.AssemblyId;
  toId: Id.MethodDefId;
  toSpecId: Id.MethodSpecId | Id.NullId;
};

export type FullName = { assemblyId: Id.AssemblyId; id: Id.AnyId; fullName: string };

export type View = { id: Id.ViewId; viewType: ViewType; viewName: string };

const tableNames = [
  ...SqlCommon2.commonTableNames,

  "groups",
  "assemblies",
  "namespaces",
  "typeNames",
  "members",

  "references",

  "methodNames",

  "typeSpecs",
  "methodSpecs",

  "signatureTypes",
  "genericParams",

  "decompiled",
  "calls",

  "fullNames",

  "views",
] as const;

export type TableName = (typeof tableNames)[number];

type DotnetTableRowMap = {
  assemblies: Assembly;
  namespaces: Namespace;
  typeNames: TypeName;
  members: Member;
  references: Reference;
  methodNames: MethodName;
  typeSpecs: TypeSpec;
  methodSpecs: MethodSpec;
  signatureTypes: SignatureType;
  genericParams: GenericParam;
  decompiled: Decompiled;
  calls: Call;
  fullNames: FullName;
  views: View;
};

export type Group = { id: Id.GroupId; name: string; isMicrosoft: SqlCommon2.Boolean };
const zeroGroup: Group = { id: zero.groupId, name: "foo", isMicrosoft: SqlCommon2.fromBoolean(false) };
export const netFrameworkGroup: Group = {
  id: zero.groupId,
  name: ".NET Framework",
  isMicrosoft: SqlCommon2.fromBoolean(true),
};

// The identity of a node in the state tables: a node is identified by its assembly and by its id within it, so
// that the state of a node in one assembly cannot be read as the state of a node of another.
export type NodeStateId = { assemblyId: Id.AssemblyId; id: Id.AnyId };
export type NodeStateRow = SqlCommon2.BooleanStateT<NodeStateId, Id.ViewId>;

// the rows of the tables the common constructors create, which the old schema module passed around as one more
// generic: they are written out here, since this source has exactly one of them
type CommonTableRowMap = {
  configKvps: SqlCommon2.ConfigKvpT<ConfigKeys>;
  groups: Group;
  nodeHiddenStates: NodeStateRow;
  nodeExpandedStates: NodeStateRow;
};

type TableRowMap = CommonTableRowMap & DotnetTableRowMap;

type TableRow<K extends TableName> = TableRowMap[K];

type CommonExtraApis = {
  config: Config;
  getOptions: () => DotnetOptions;
  setOptions: (value: DotnetOptions) => void;
  viewNodeStates: SqlCommon2.ViewNodeStatesT<NodeStateId, Id.ViewId>;
};

export type Tables = { [K in TableName]: SqlTable<TableRow<K>> } & CommonExtraApis & { close: () => void };

export const dropTables = (db: SqlDatabase) => tableNames.forEach((tableName) => db.dropTable(tableName));

export const deleteAllTables = (tables: Tables) => tableNames.forEach((tableName) => tables[tableName].deleteAll());

const zeroViewType: ViewType = "calls";

const zeroConfig: SqlCommon2.ConfigKvpT<ConfigKeys> = { key: "when", value: "foo" };

// a sample row for the state tables: the key is the assembly and the node, the value is the state of that node in
// one view
const zeroNodeState: NodeStateRow = {
  assemblyId: zero.assemblyId,
  id: zero.anyId,
  viewId: zero.viewId,
  isTrue: SqlCommon2.fromBoolean(false),
};

const row: DotnetTableRowMap = {
  assemblies: { id: zero.assemblyId, name: "foo", isMicrosoft: 0 as SqlCommon2.Boolean },
  namespaces: {
    id: zero.namespaceId,
    assemblyId: zero.assemblyId,
    name: "foo",
    declaringNamespaceId: zero.namespaceId,
  },
  typeNames: {
    id: zero.typeDefId,
    name: "foo",
    assemblyId: zero.assemblyId,
    namespaceId: zero.namespaceId,
    declaringTypeId: zero.typeDefId,
  },
  members: {
    assemblyId: zero.assemblyId,
    id: zero.memberId,
    typeId: zero.typeDefId,
    name: "foo",
    json: {} as MembersJson,
  },

  references: { fromId: zero.assemblyId, toId: zero.assemblyId },

  methodNames: {
    assemblyId: zero.assemblyId,
    id: zero.methodDefId,
    typeId: zero.typeDefId,
    name: "foo",
    returnTypeAssemblyId: zero.assemblyId,
    returnTypeId: zero.typeId,
  },

  typeSpecs: {
    assemblyId: zero.assemblyId,
    id: zero.typeSpecId,
    resolvedAssemblyId: zero.assemblyId,
    resolvedId: zero.typeDefId,
    suffix: "foo",
  },
  methodSpecs: {
    assemblyId: zero.assemblyId,
    id: zero.methodSpecId,
    resolvedAssemblyId: zero.assemblyId,
    resolvedId: zero.methodDefId,
    declaringTypeSpecId: zero.typeSpecId,
  },
  signatureTypes: {
    assemblyId: zero.assemblyId,
    ownerId: zero.typeSpecId,
    seqno: 0,
    argumentAssemblyId: zero.assemblyId,
    argumentId: zero.typeId,
  },
  genericParams: {
    assemblyId: zero.assemblyId,
    id: zero.genericParamId,
    ownerId: zero.typeDefId,
    seqno: 0,
    name: "foo",
  },

  decompiled: { assemblyId: zero.assemblyId, id: zero.methodDefId, asText: "foo" },

  calls: {
    fromAssemblyId: zero.assemblyId,
    fromId: zero.methodDefId,
    toAssemblyId: zero.assemblyId,
    toId: zero.methodId,
    toSpecId: zero.methodSpecId,
  },

  fullNames: { assemblyId: zero.assemblyId, id: zero.anyId, fullName: "foo" },
  views: { id: zero.viewId, viewType: zeroViewType, viewName: "foo" },
};

export const createTables = (db: SqlDatabase): Tables => {
  const savedSchemaVersion = db.getUserSchemaVersion();
  if (savedSchemaVersion != schemaVersion) {
    // must create again
    log("dropping tables");
    dropTables(db);
  }
  const tables = newTables(db);
  db.setUserSchemaVersion(schemaVersion);
  return tables;
};

const newTables = (db: SqlDatabase): Tables => {
  const common = SqlCommon2.configTablesT(db, zeroConfig, newConfig, defaultDotnetOptions);
  const groups = db.newSqlTable("groups", "id", zeroGroup);

  // the key columns are the assembly and the node, so a state row is keyed by (viewId, assemblyId, id)
  const nodeStates = SqlCommon2.nodeStateTablesT<NodeStateId, Id.ViewId>(
    db,
    zeroNodeState,
    ["assemblyId", "id"],
    // the text a state is held under while it is one, in the Maps a view reads
    (id) => `${id.assemblyId}|${id.id}`
  );

  const assemblies = db.newSqlTable("assemblies", "id", row.assemblies);
  const namespaces = db.newSqlTable("namespaces", ["assemblyId", "id"], row.namespaces, {
    nullable: ["declaringNamespaceId"],
  });
  const typeNames = db.newSqlTable("typeNames", ["assemblyId", "id"], row.typeNames, {
    nullable: ["namespaceId", "declaringTypeId"],
  });
  const members = db.newSqlTable("members", ["assemblyId", "id"], row.members);

  const references = db.newSqlTable("references", ["fromId", "toId"], row.references);

  const methodNames = db.newSqlTable("methodNames", ["assemblyId", "id"], row.methodNames);

  const typeSpecs = db.newSqlTable("typeSpecs", ["assemblyId", "id"], row.typeSpecs, { nullable: ["suffix"] });
  const methodSpecs = db.newSqlTable("methodSpecs", ["assemblyId", "id"], row.methodSpecs, {
    nullable: ["declaringTypeSpecId"],
  });
  const signatureTypes = db.newSqlTable("signatureTypes", ["assemblyId", "ownerId", "seqno"], row.signatureTypes);
  const genericParams = db.newSqlTable("genericParams", ["assemblyId", "id", "seqno"], row.genericParams);

  const decompiled = db.newSqlTable("decompiled", ["assemblyId", "id"], row.decompiled);
  const calls = db.newSqlTable("calls", ["fromAssemblyId", "fromId", "toAssemblyId", "toId", "toSpecId"], row.calls);

  const fullNames = db.newSqlTable("fullNames", ["assemblyId", "id"], row.fullNames);

  const views = db.newSqlTable("views", "id", row.views);

  const close = () => {
    db.done();
    db.close();
  };

  return {
    ...common,
    groups,
    ...nodeStates,
    assemblies,
    namespaces,
    typeNames,
    members,
    references,
    methodNames,
    typeSpecs,
    methodSpecs,
    signatureTypes,
    genericParams,
    decompiled,
    calls,
    fullNames,
    views,
    close,
  };
};
