import { createSqlDatabase } from "sqlio";
import type { All } from "../contracts-dotnet";
import { getSqlNodePath } from "../utils";
import { insertAll } from "./insertAll";
import { createTables, deleteAllTables, Tables } from "./schema";

// Opening the tables is also what asks whether the model is wanted: the database records the date of the source it was
// built from, so one which is already that model is opened without the JSON being read at all -- and reading it is
// deserializing the whole of it. The file's own timestamp cannot answer that question instead: the database is in WAL mode,
// so what an insert writes is not in its mtime until a checkpoint.
export const openSql = async (filename: string, when: string, readAll: () => Promise<All>): Promise<Tables> => {
  const db = createSqlDatabase(filename, getSqlNodePath());
  const tables = createTables(db);
  if (when != tables.config.getWhen()) {
    // read before deleting, so that a JSON which cannot be read leaves the tables it was going to replace
    const all = await readAll();
    deleteAllTables(tables);
    insertAll(all, tables);
    tables.config.setWhen(when);
  }
  return tables;
};
