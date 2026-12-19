import { createSqlDatabase } from "sqlio";
import type { CustomElement } from "../contracts-custom";
import { getSqlNodePath } from "../utils";
import { insertAll } from "./insertAll";
import { createTables, deleteAllTables, Tables } from "./schema";

// The same rule as the .NET model's `openSql`: the reader is called only when the database is not already the model which
// is on disk
export const openSqlCustom = async (
  filename: string,
  when: string,
  readAll: () => Promise<CustomElement[]>
): Promise<Tables> => {
  const db = createSqlDatabase(filename, getSqlNodePath());
  const tables = createTables(db);
  if (when != tables.config.getWhen()) {
    const all = await readAll();
    deleteAllTables(tables);
    insertAll(all, tables);
    tables.config.setWhen(when);
  }
  return tables;
};
