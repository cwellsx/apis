import { DataSource } from "backend-app";
import { getDbFilename, getFilename } from "sut/open/getDbFilename";
import { createSqlDotnet } from "sut/openDotnet";
import type { Tables } from "sut/sqlDotnet/schema";
import { deleteFileSync } from "sut/utils";
import { fileCoreJson } from "./paths";

// The tables the .NET tests read, in a database of their own: the schema drops what it does not know, so a database another
// schema wrote cannot be reused. They are opened the way the app opens them -- `createSqlDotnet`, not the tables it calls --
// so a test walks the sequence the app walks: the date from the JSON's own file, and the model read only when the insert
// happens. `coreJson` is the source, so nothing here launches `Core.exe`.
export const createDotnetTables = async (deleteDb: boolean): Promise<Tables> => {
  const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
  const dbFilename = getDbFilename(dataSource);
  if (deleteDb) deleteFileSync(dbFilename);

  // the app shows progress as the model is built; a test has nowhere to show it
  const onProgress = (): void => {};
  return await createSqlDotnet(dataSource, dbFilename, getFilename(dataSource, "json"), onProgress);
};
