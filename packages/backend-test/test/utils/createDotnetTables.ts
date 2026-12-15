import { DataSource } from "backend-app";
import { isAll } from "sut/contracts-dotnet";
import { getDbFilename } from "sut/open/getDbFilename";
import { Sql } from "sut/sqlDotnet";
import { openSql as openSqlV1 } from "sut/sqlDotnet/openSql";
import { openSql as openSqlV2 } from "sut/sqlDotnet2/openSql";
import type { Tables as Tables2 } from "sut/sqlDotnet2/schema";
import { deleteFileSync, readJsonT, whenFile } from "sut/utils";
import { fileCoreJson } from "./paths";

// The tables the replaced implementation reads, in the database the other tests use. `open` orchestrates sqlDotnet2 now, so the old
// pipeline is reached here rather than through `createSqlDotnet`: this helper is the switch's other side while the old view exists, and
// it goes with it.
export const createDotnetTables = async (deleteDb: boolean): Promise<Sql.Tables> => {
  const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
  const filename = getDbFilename(dataSource);
  if (deleteDb) deleteFileSync(filename);

  const all = await readJsonT(fileCoreJson, isAll);
  return openSqlV1(filename, await whenFile(fileCoreJson), all);
};

// the same JSON through sqlDotnet2, into a database of its own: the two schemas share no tables and each drops what it
// does not know, so the reimplementation cannot read the database the implementation it replaces wrote. `when` is the
// same guard as the other path's, so the insert happens once and later runs open what is there.
export const createDotnetTables2 = async (deleteDb: boolean): Promise<Tables2> => {
  const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
  const filename = getDbFilename(dataSource).replace(".db", "-sqlDotnet2.db");
  if (deleteDb) deleteFileSync(filename);

  const all = await readJsonT(fileCoreJson, isAll);
  return openSqlV2(filename, await whenFile(fileCoreJson), all);
};
