import { SqlDatabase, SqlTable } from "sqlio";
import { jsonParse } from "../utils";

// the name of the table the configuration is kept in, which is why this module names it and tableNames lists it
export const configTableName = "configKvps";

// the keys which every configuration has, whatever its own keys are
type ConfigKeys = "when" | "options";

type UnionT<T extends string> = T | ConfigKeys;

export type ConfigKvpT<T extends string> = { key: UnionT<T>; value: string };

export type ConfigT<T extends string> = {
  getConfig: (key: UnionT<T>) => string | undefined;
  setConfig: (key: UnionT<T>, value: string) => void;

  getWhen: () => string | undefined;
  setWhen: (value: string) => void;
};

export const configT = <T extends string>(table: SqlTable<ConfigKvpT<T>>): ConfigT<T> => {
  const getConfig = (key: UnionT<T>): string | undefined => table.selectOne({ key })?.value;
  const setConfig = (key: UnionT<T>, value: string): void => table.upsert({ key, value });

  return {
    getConfig,
    setConfig,
    // when
    getWhen: () => getConfig("when"),
    setWhen: (value: string) => setConfig("when", value),
  };
};

// The options of this database: one value, kept as JSON under the key "options", with the schema's defaults for
// anything the stored value does not mention -- the shape appOptions has in the app's own configuration.
export type OptionsT<TOptions extends object> = { getOptions: () => TOptions; setOptions: (value: TOptions) => void };

export const optionsT = <TOptions extends object, T extends string>(
  table: SqlTable<ConfigKvpT<T>>,
  defaults: TOptions
): OptionsT<TOptions> => {
  const base = configT<T>(table);

  const getOptions = (): TOptions => {
    const value = base.getConfig("options");
    return value ? { ...defaults, ...jsonParse<Partial<TOptions>>(value) } : defaults;
  };

  const setOptions = (value: TOptions): void => base.setConfig("options", JSON.stringify(value));

  return { getOptions, setOptions };
};

export type ConfigTablesT<TConfigKeys extends string, TConfig extends ConfigT<TConfigKeys>, TOptions extends object> = {
  configKvps: SqlTable<ConfigKvpT<TConfigKeys>>;
  config: TConfig;
  getOptions: () => TOptions;
  setOptions: (value: TOptions) => void;
};

// The table, the config on top of it and the options it keeps, which is all the old schema module did for the
// configuration -- without the fan-out over every table of the database that came with it.
export const configTablesT = <
  TConfigKeys extends string,
  TConfig extends ConfigT<TConfigKeys>,
  TOptions extends object,
>(
  db: SqlDatabase,
  zeroConfig: ConfigKvpT<TConfigKeys>,
  newConfig: (table: SqlTable<ConfigKvpT<TConfigKeys>>) => TConfig,
  defaultOptions: TOptions
): ConfigTablesT<TConfigKeys, TConfig, TOptions> => {
  const configKvps = db.newSqlTable(configTableName, "key", zeroConfig);

  const config = newConfig(configKvps);
  const { getOptions, setOptions } = optionsT(configKvps, defaultOptions);

  return { configKvps, config, getOptions, setOptions };
};
