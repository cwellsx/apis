import { DataSource } from "../contracts-app";
import type { All } from "../contracts-dotnet";
import { isAll } from "../contracts-dotnet";
import * as dotnetApi from "../dotnetFetch";
import type { Sql } from "../sqlDotnet";
import { openSql } from "../sqlDotnet";
import { assert, deleteFileSync, existsSync, log, readJsonT, whenFile } from "../utils";

// What a source is, and how to read it: the date it is by, and the read itself, which is deserializing the whole model and so
// is left to `openSql`, which wants it only when the database is not already the model
type Model = { when: string; readAll: () => Promise<All> };

const assertModel = (all: All): All => {
  assert(Object.keys(all.assemblies).length != 0);
  return all;
};

const getAllFromCoreJson = async (dataSource: DataSource) => assertModel(await readJsonT(dataSource.path, isAll));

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

// The model of a directory. `Core.exe` is asked for it only when the cache is missing or older than the newest assembly in
// the directory, and the file is read only when the database turns out not to be it already: what a run has just written and
// what an earlier one wrote are the same thing to read.
const getLoadedAssemblies = async (
  dataSource: DataSource,
  jsonFilename: string,
  onProgress: (line: string) => void
): Promise<Model> => {
  const when = await dotnetApi.getWhen(dataSource.path);
  if (!existsSync(jsonFilename) || (await whenFile(jsonFilename)) < when) {
    await dotnetApi.getJson(dataSource.path, jsonFilename, onProgress);
  }
  const readAll = async (): Promise<All> => assertModel(await readCache(jsonFilename));
  return { when, readAll };
};

const onType = async (
  dataSource: DataSource,
  jsonFilename: string,
  onProgress: (line: string) => void
): Promise<Model> => {
  switch (dataSource.type) {
    case "loadedAssemblies":
      return await getLoadedAssemblies(dataSource, jsonFilename, onProgress);
    case "coreJson":
      return { when: await whenFile(dataSource.path), readAll: async () => await getAllFromCoreJson(dataSource) };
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
  const { when, readAll } = await onType(dataSource, jsonFilename, onProgress);

  log(`db filename: ${dbFilename}`);

  return openSql(dbFilename, when, readAll);
};
