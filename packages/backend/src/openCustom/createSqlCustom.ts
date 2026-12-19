import { DataSource } from "../contracts-app";
import { CustomElement } from "../contracts-custom";
import type { SqlCustom } from "../sqlCustom";
import { assertCustomJson, openSqlCustom } from "../sqlCustom";
import { assert, log, readJsonT, whenFile } from "../utils";

// What a source is, and how to read it: the date it is by, and the read, which `openSqlCustom` asks for only when the
// database is not already the model
type Model = { when: string; readAll: () => Promise<CustomElement[]> };

const onType = async (dataSource: DataSource): Promise<Model> => {
  switch (dataSource.type) {
    case "customJson": {
      const readAll = async (): Promise<CustomElement[]> => {
        const all = await readJsonT(dataSource.path, assertCustomJson);
        assert(all.length != 0);
        return all;
      };
      return { when: await whenFile(dataSource.path), readAll };
    }
    default:
      throw new Error(`Unexpected dataSource.type: {dataSource.type}`);
  }
};

export const createSqlCustom = async (dataSource: DataSource, dbFilename: string): Promise<SqlCustom.Tables> => {
  const { when, readAll } = await onType(dataSource);

  log(`db filename: ${dbFilename}`);

  return openSqlCustom(dbFilename, when, readAll);
};
