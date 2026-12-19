import { DataSource } from "../contracts-app";
import type { All } from "../contracts-dotnet";
import { isAll } from "../contracts-dotnet";
import * as dotnetApi from "../dotnetFetch";
import type { Sql } from "../sqlDotnet";
import { openSql } from "../sqlDotnet";
import { assert, deleteFileSync, existsSync, log, readJsonT, whenFile } from "../utils";

const getAllFromCoreJson = async (dataSource: DataSource) => await readJsonT(dataSource.path, isAll);

// A cache file which does not hold the model is worse than no cache at all: it would fail every open which read it, so it
// is deleted here and the next open has `Core.exe` build it again
const readCache = async (jsonFilename: string): Promise<All> => {
  try {
    return await readJsonT(jsonFilename, isAll);
  } catch (error) {
    deleteFileSync(jsonFilename);
    throw error;
  }
};

// The model of a directory, and the date it is by. `Core.exe` is asked for it only when the cache is missing or older than
// the newest assembly in the directory, and the file is read either way: what a run has just written and what an earlier
// one wrote are the same thing to read.
const getLoadedAssemblies = async (
  dataSource: DataSource,
  jsonFilename: string,
  onProgress: (line: string) => void
): Promise<{ when: string; all: All }> => {
  const when = await dotnetApi.getWhen(dataSource.path);
  if (!existsSync(jsonFilename) || (await whenFile(jsonFilename)) < when) {
    await dotnetApi.getJson(dataSource.path, jsonFilename, onProgress);
  }
  return { when, all: await readCache(jsonFilename) };
};

const onType = async (
  dataSource: DataSource,
  jsonFilename: string,
  onProgress: (line: string) => void
): Promise<{ when: string; all: All }> => {
  switch (dataSource.type) {
    case "loadedAssemblies":
      return await getLoadedAssemblies(dataSource, jsonFilename, onProgress);
    case "coreJson": {
      const when = await whenFile(dataSource.path);
      const all = await getAllFromCoreJson(dataSource);
      return { when, all };
    }
    default:
      throw new Error(`Unexpected dataSource.type: {dataSource.type}`);
  }
};

export const createSqlDotnet = async (
  dataSource: DataSource,
  dbFilename: string,
  jsonFilename: string,
  onProgress: (line: string) => void
): Promise<Sql.Tables> => {
  const { when, all } = await onType(dataSource, jsonFilename, onProgress);

  log(`db filename: ${dbFilename}`);

  assert(Object.keys(all.assemblies).length != 0);

  return openSql(dbFilename, when, all);
};
