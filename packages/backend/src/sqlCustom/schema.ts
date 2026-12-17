import { SqlDatabase, SqlTable } from "sqlio";
import type { CustomOptions } from "../contracts-config";
import { defaultCustomOptions } from "../contracts-config";
import { Id, IdView, zero } from "../id0";
import type { ConfigKvpT, ConfigT } from "../sqlCommon0";
import { configT, SqlCommon } from "../sqlCommon0";
import { log } from "../utils";

const schemaVersion = 3;

// config

// type ConfigKeys = "when";
// type ConfigKvps = ConfigKvpT<ConfigKeys>;
// type Config = ConfigT<"when">;
// const newConfig = (table: SqlTable<ConfigKvps>): Config => configT<"when">(table);

type ConfigKeys = "viewId";
type ConfigKvps = ConfigKvpT<ConfigKeys>;
type Config = ConfigT<"viewId"> & { getViewId: () => Id.ViewId | undefined; setViewId: (value: Id.ViewId) => void };
const newConfig = (table: SqlTable<ConfigKvps>): Config => {
  const base = configT<"viewId">(table);
  return {
    ...base,
    getViewId: () => IdView.textToViewId(base.getConfig("viewId")),
    setViewId: (value: Id.ViewId) => base.setConfig("viewId", IdView.viewIdToText(value)),
  };
};

// rows

export type Item = { id: Id.CustomLeafId; layer?: Id.CustomNodeId; label?: string };
export type ItemAttr = { id: Id.CustomLeafId; name: string; value: string };

export type Edge = { fromId: Id.CustomCallId; toId: Id.CustomCallId };
export type EdgeAttr = { fromId: Id.CustomLeafId; toId: Id.CustomLeafId; name: string; value: string };
export type ItemTag = { id: Id.CustomLeafId; tag: string };

export type Layer = { id: Id.CustomNodeId }; // parent is calculated after extracting

export type View = { id: Id.ViewId; viewName: string };

// tables

const tableNames = [
  ...SqlCommon.tableNames,
  "items",
  "edges",
  "itemAttrs",
  "edgeAttrs",
  "itemTags",
  "layers",
  "views",
] as const;

export type TableName = (typeof tableNames)[number];

type CustomTableRowMap = {
  items: Item;
  edges: Edge;
  itemAttrs: ItemAttr;
  edgeAttrs: EdgeAttr;
  itemTags: ItemTag;
  layers: Layer;

  views: View;
};

export type Group = { id: Id.CustomGroupId; name: string };
const zeroGroup: Group = { id: zero.customGroupId, name: "foo" };

type CommonType = SqlCommon.CommonTypesT<Id.AnyCustomId, Id.CustomGroupId, ConfigKeys, Config, Group, CustomOptions>;

type TableRowMap = CommonType["TableRowMap"] & CustomTableRowMap;

type TableRow<K extends TableName> = TableRowMap[K];

export type Tables = { [K in TableName]: SqlTable<TableRow<K>> } & CommonType["ExtraApis"] & { close: () => void };

export const dropTables = (db: SqlDatabase) => tableNames.forEach((tableName) => db.dropTable(tableName));
export const deleteAllTables = (tables: Tables) => tableNames.forEach((tableName) => tables[tableName].deleteAll());

const row: CustomTableRowMap = {
  items: { id: zero.customLeafId, layer: zero.customNodeId, label: "foo" },
  edges: { fromId: zero.customLeafId, toId: zero.customLeafId },
  itemAttrs: { id: zero.customLeafId, name: "foo", value: "foo" },
  edgeAttrs: { fromId: zero.customLeafId, toId: zero.customLeafId, name: "foo", value: "foo" },
  itemTags: { id: zero.customLeafId, tag: "foo" },
  layers: { id: zero.customNodeId },

  views: { id: zero.viewId, viewName: "foo" },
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
  const items = db.newSqlTable("items", "id", row.items, { nullable: ["label", "layer"] });
  const edges = db.newSqlTable("edges", ["fromId", "toId"], row.edges, { index: ["fromId"] });
  const itemAttrs = db.newSqlTable("itemAttrs", ["id", "name"], row.itemAttrs);
  const edgeAttrs = db.newSqlTable("edgeAttrs", ["fromId", "toId", "name"], row.edgeAttrs);
  const itemTags = db.newSqlTable("itemTags", ["id", "tag"], row.itemTags);
  const layers = db.newSqlTable("layers", "id", row.layers);

  const views = db.newSqlTable("views", "id", row.views);

  const close = () => {
    db.done();
    db.close();
  };

  return {
    ...SqlCommon.newTables(db, zero.anyCustomId, zeroGroup, newConfig, defaultCustomOptions),
    items,
    edges,
    itemAttrs,
    edgeAttrs,
    itemTags,
    layers,
    views,

    close,
  };
};
