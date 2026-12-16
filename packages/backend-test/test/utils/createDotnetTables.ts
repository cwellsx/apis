import { DataSource } from "backend-app";
import { isAll } from "sut/contracts-dotnet";
import { getDbFilename } from "sut/open/getDbFilename";
import { openSql as openSqlV2 } from "sut/sqlDotnet2/openSql";
import type { Tables as Tables2 } from "sut/sqlDotnet2/schema";
import { deleteFileSync, readJsonT, whenFile } from "sut/utils";
import { fileCoreJson } from "./paths";

// The tables the .NET tests read, in a database of their own: the schema drops what it does not know, so a database another schema wrote
// cannot be reused. `when` is the guard which makes the insert happen once, with a later run opening what is there.
export const createDotnetTables2 = async (deleteDb: boolean): Promise<Tables2> => {
  const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
  const filename = getDbFilename(dataSource).replace(".db", "-sqlDotnet2.db");
  if (deleteDb) deleteFileSync(filename);

  const all = await readJsonT(fileCoreJson, isAll);
  return openSqlV2(filename, await whenFile(fileCoreJson), all);
};
