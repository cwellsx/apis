import { SqlDatabase, SqlTable } from "sqlio";
import type { DotnetOptions } from "../contracts-config";
import { defaultDotnetOptions } from "../contracts-config";
import { TextId } from "../contracts-ui";
import * as SqlCommon from "../sqlCommon";
import { log } from "../utils";
import type * as IdAny from "./idAny";
import { makeGroupId, zero } from "./idCast";
import type * as Id from "./idTypes";
import { textToViewId, viewIdToText } from "./idView";
import { MembersJson } from "./schemaMemberJson";
import { ViewType } from "./viewType";

const schemaVersion = 3;

// config

type ConfigKeys = "viewId";
type ConfigKvps = SqlCommon.ConfigKvpT<ConfigKeys>;
type Config = SqlCommon.ConfigT<"viewId"> & {
  getViewId: () => Id.ViewId | undefined;
  setViewId: (value: Id.ViewId) => void;
};
const newConfig = (table: SqlTable<ConfigKvps>): Config => {
  const base = SqlCommon.configT<"viewId">(table);
  return {
    ...base,
    getViewId: () => textToViewId(base.getConfig("viewId")),
    setViewId: (value: Id.ViewId) => base.setConfig("viewId", viewIdToText(value)),
  };
};

export type Group = { id: Id.GroupId; name: string; isMicrosoft: SqlCommon.Boolean };
const zeroGroup: Group = { id: zero.groupId, name: "foo", isMicrosoft: SqlCommon.fromBoolean(false) };
export const netFrameworkGroup: Group = {
  id: makeGroupId(0),
  name: ".NET Framework",
  isMicrosoft: SqlCommon.fromBoolean(true),
};

// A node in the state tables:

export type NodeStateRow = IdAny.AnyId & { viewId: Id.ViewId; isTrue: SqlCommon.Boolean };

// .NET types

export type Assembly = {
  id: Id.AssemblyId;
  name: string;
  isMicrosoft: SqlCommon.Boolean;
  // the method the runtime starts the assembly in -- its user-created Main, or null for a library
  entryPointId: Id.MethodDefId | null;
};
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

export type Decompiled = { assemblyId: Id.AssemblyId; id: Id.MethodDefId; asText: string; textIds: TextId[] };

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
  ...SqlCommon.commonTableNames,

  // the states of a view: they belong to no one table of the model, so they are named here as the config is
  "isHidden",
  "isExpanded",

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

  isHidden: NodeStateRow;
  isExpanded: NodeStateRow;

  views: View;
};

// the rows of the tables the common constructors create, and of the groups, which this schema creates for itself:
// they are written out here, since this source has exactly one of them
type CommonTableRowMap = { configKvps: SqlCommon.ConfigKvpT<ConfigKeys>; groups: Group };

type TableRowMap = CommonTableRowMap & DotnetTableRowMap;

type TableRow<K extends TableName> = TableRowMap[K];

type CommonExtraApis = { config: Config; getOptions: () => DotnetOptions; setOptions: (value: DotnetOptions) => void };

export type Tables = { [K in TableName]: SqlTable<TableRow<K>> } & CommonExtraApis & { close: () => void };

export const dropTables = (db: SqlDatabase) => tableNames.forEach((tableName) => db.dropTable(tableName));

export const deleteAllTables = (tables: Tables) => tableNames.forEach((tableName) => tables[tableName].deleteAll());

const zeroViewType: ViewType = "calls";

const zeroConfig: SqlCommon.ConfigKvpT<ConfigKeys> = { key: "when", value: "foo" };

// a sample row for the state tables: the key is the view, the assembly and the node, and the value is one state of
// that node in that view
const zeroNodeState: NodeStateRow = {
  // there are several distinct legal assemblyId-plus-id combinations ... this is one of them
  assemblyId: zero.assemblyId,
  id: zero.namespaceId,
  viewId: zero.viewId,
  isTrue: SqlCommon.fromBoolean(false),
};

const row: DotnetTableRowMap = {
  assemblies: { id: zero.assemblyId, name: "foo", isMicrosoft: 0 as SqlCommon.Boolean, entryPointId: zero.methodDefId },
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

  decompiled: { assemblyId: zero.assemblyId, id: zero.methodDefId, asText: "foo", textIds: [] },

  calls: {
    fromAssemblyId: zero.assemblyId,
    fromId: zero.methodDefId,
    toAssemblyId: zero.assemblyId,
    toId: zero.methodId,
    toSpecId: zero.methodSpecId,
  },

  fullNames: { assemblyId: zero.assemblyId, id: zero.anyId, fullName: "foo" },

  isHidden: zeroNodeState,
  isExpanded: zeroNodeState,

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
  const common = SqlCommon.configTablesT(db, zeroConfig, newConfig, defaultDotnetOptions);
  const groups = db.newSqlTable("groups", "id", zeroGroup);

  // a state row is keyed by the view, the assembly and the node, so that a node can hold a different state in each view
  const isHidden = db.newSqlTable("isHidden", ["viewId", "assemblyId", "id"], row.isHidden);
  const isExpanded = db.newSqlTable("isExpanded", ["viewId", "assemblyId", "id"], row.isExpanded);

  const assemblies = db.newSqlTable("assemblies", "id", row.assemblies, { nullable: ["entryPointId"] });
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
    isHidden,
    isExpanded,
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
