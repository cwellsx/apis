import { Database, Statement } from "better-sqlite3";

type columnType = "TEXT" | "INTEGER" | "REAL";

function getColumnType(value: unknown): columnType {
  switch (typeof value) {
    case "string":
      return "TEXT";
    case "number":
      return Number.isInteger(value) ? "INTEGER" : "REAL";
    case "bigint":
      return "INTEGER";
    case "object":
      return "TEXT";
    case "boolean":
      throw new Error("boolean not nsupported so use `0 | 1` type instead");
    default:
      throw new Error("Unsupported type");
  }
}

function getColumnDefinition(entry: [string, unknown], constraint: string): string {
  return `"${entry[0]}" ${getColumnType(entry[1])} ${constraint}`;
}

const isVerbose = false;
function verbose(message: string) {
  if (isVerbose) console.log(message);
}

function quoteAndJoin(ids: string[]) {
  return ids.map((id) => `"${id}"`).join(", ");
}

export const dropTable = (db: Database, tableName: string): void => {
  const source = `DROP TABLE IF EXISTS "${tableName}"`;
  db.prepare(source).run();
};

// this lets you define columns of type [] and {} which during I/O are automatically converted to/from string using JSON
const sqlJson = <T extends object>(
  t: T,
  useSafeIntegers: boolean
): { toSql: (t: T) => object; fromSql: (t: unknown) => T } => {
  type Stringified = { [key: string]: unknown };

  const objectKeys: string[] = [];
  const numberKeys: string[] = [];
  Object.entries(t).forEach(([key, value]) => {
    if (typeof value === "object") objectKeys.push(key);
    if (useSafeIntegers && typeof value === "number") numberKeys.push(key);
  });

  if (!objectKeys.length && !numberKeys.length) {
    const toSql = (t: T) => t;
    const fromSql = (t: unknown) => t as T;
    return { toSql, fromSql };
  } else {
    const toSql = (t: T) => {
      const result = { ...t } as Stringified;
      objectKeys.forEach((key) => (result[key] = JSON.stringify(result[key])));
      return result;
    };
    const fromSql = (t: unknown) => {
      const result = { ...(t as object) } as Stringified;
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return
      objectKeys.forEach((key) => (result[key] = JSON.parse(result[key] as string)));
      numberKeys.forEach((key) => (result[key] = Number(result[key])));
      return result as T;
    };
    return { toSql, fromSql };
  }
};

const detectIntegerMode = (t: object): "bigint" | "number" | "mixed" | "none" => {
  let sawBigint = false;
  let sawNumber = false;

  for (const value of Object.values(t)) {
    if (typeof value === "bigint") sawBigint = true;
    if (typeof value === "number") sawNumber = true;
  }

  return sawBigint && sawNumber ? "mixed" : sawBigint ? "bigint" : sawNumber ? "number" : "none";
};

const needSafeIntegers = (t: object): boolean => {
  switch (detectIntegerMode(t)) {
    case "bigint":
    case "mixed":
      return true;
    case "number":
    case "none":
      return false;
  }
};

export type SqlOptions<T extends object> = {
  index?: (keyof T)[];
  unique?: (keyof T)[];
  nullable?: (keyof T)[];
  check?: string;
};

export class SqlTable<T extends object> {
  // we need to list of keys in T to create corresponding SQL columns
  // but type info is only available at compile-time, it doesn't exist at run-time
  // so instead this API expects a sample run-time instance of T
  constructor(db: Database, tableName: string, primaryKey: keyof T | (keyof T)[], t: T, options?: SqlOptions<T>) {
    // do everything using arrow functions in the constructor, avoid using this anywhere
    // https://github.com/WiseLibs/better-sqlite3/issues/589#issuecomment-1336812715
    if (typeof primaryKey !== "string" && !Array.isArray(primaryKey)) throw new Error("primaryKey must be a string");
    const primaryKeys = Array.isArray(primaryKey) ? primaryKey.map((key) => String(key)) : [String(primaryKey)];
    if (!primaryKeys.length) throw new Error("must have at least one primaryKey");

    const isNullable: (keyof T)[] = options?.nullable ?? [];
    function isKeyNullable(key: string): boolean {
      return isNullable.includes(key as keyof T);
    }

    const useSafeIntegers = needSafeIntegers(t);

    const entries = Object.entries(t) as [string, unknown][];
    const columnDefs = entries.map((entry) => {
      const key = entry[0];
      const constraint = !isKeyNullable(key) ? "NOT NULL" : "";
      return getColumnDefinition(entry, constraint);
    });
    const primaryKeyConstraint = `PRIMARY KEY (${primaryKeys.join(", ")})`;
    const withoutRowId = primaryKeys.length > 1 ? " WITHOUT ROWID" : "";
    const checkConstraint = options?.check ? `, CHECK (${options.check})` : "";
    const createTable = `CREATE TABLE IF NOT EXISTS "${tableName}" (${columnDefs.join(", ")}, ${primaryKeyConstraint}${checkConstraint})${withoutRowId}`;
    db.prepare(createTable).run();

    const createIndex = (isUnique: boolean, keyNames: (keyof T)[]): void => {
      const indexName = `${tableName}_${keyNames.join("_")}_idx`;
      const create = isUnique ? "CREATE UNIQUE " : "CREATE";
      const createIndex = `${create} INDEX IF NOT EXISTS ${indexName} ON "${tableName}" (${keyNames.join(", ")})`;
      db.prepare(createIndex).run();
    };

    if (options?.index) createIndex(false, options.index);
    if (options?.unique) createIndex(true, options.unique);

    const keys = Object.keys(t);
    const values = keys.map((key) => `@${key}`);
    const insertParameters = `INTO "${tableName}" (${quoteAndJoin(keys)}) VALUES (${values.join(", ")})`;
    const insert = `INSERT ${insertParameters}`;
    const insertStmt = db.prepare(insert);

    const whereKeys = (keys: string[]): string => keys.map((key) => `"${key}" = @${key}`).join(" AND ");

    const whereKeysOrNull = (where: Partial<T>): { clauses: string; params: Record<string, unknown> } => {
      const keys = Object.keys(where);
      keys.sort();

      const clauses: string[] = [];
      const params: Record<string, unknown> = {};

      for (const key of keys) {
        const value = where[key as keyof T];

        if (value === undefined || value === null) {
          // special case
          clauses.push(`"${key}" IS NULL`);
          // do NOT add to params
        } else {
          // normal case: = @key
          clauses.push(`"${key}" = @${key}`);
          params[key] = value;
        }
      }

      return { clauses: clauses.join(" AND "), params };
    };

    primaryKeys.forEach((primaryKey) => {
      const index = keys.indexOf(primaryKey);
      if (index === -1) throw new Error("primaryKey not found");
      keys.splice(index, 1);
      values.splice(index, 1);
    });

    const wherePrimaryKeys = whereKeys(primaryKeys);
    const update = `UPDATE ${tableName} SET (${quoteAndJoin(keys)}) = (${values.join(", ")}) WHERE ${wherePrimaryKeys}`;
    const updateStmt = keys.length ? db.prepare(update) : undefined;

    const insertAuto = `INSERT INTO "${tableName}" (${quoteAndJoin(keys)}) VALUES (${values.join(", ")})`;
    const insertAutoStmt = keys.length ? db.prepare(insertAuto) : undefined;

    const upsert = `INSERT OR REPLACE ${insertParameters}`;
    const upsertStmt = db.prepare(upsert);

    const selectStmt = db.prepare(`SELECT * FROM "${tableName}"`);
    if (useSafeIntegers) selectStmt.safeIntegers(true);

    const deleteAllStmt = db.prepare(`DELETE FROM "${tableName}"`);

    const { fromSql, toSql } = sqlJson(t, useSafeIntegers);

    this.insert = db.transaction((t: T) => {
      const u = toSql(t);
      const info = insertStmt.run(u);
      if (info.changes !== 1) throw new Error("insert failed");
      verbose(`inserted row #${info.lastInsertRowid}`);
    });
    this.insertAuto = db.transaction((t: Partial<T>) => {
      const { toSql } = sqlJson(t, useSafeIntegers);
      const u = toSql(t);
      if (!insertAutoStmt) throw new Error("insertAuto undefined");
      const info = insertAutoStmt.run(u);
      if (info.changes !== 1) throw new Error("insert failed");
      verbose(`inserted row #${info.lastInsertRowid}`);
      return BigInt(info.lastInsertRowid);
    });
    this.update = db.transaction((t: T) => {
      const u = toSql(t);
      if (!updateStmt) throw new Error("update undefined");
      const info = updateStmt.run(u);
      if (info.changes !== 1) throw new Error("update failed");
      verbose(`updated row #${info.lastInsertRowid}`);
    });
    this.upsert = db.transaction((t: T) => {
      const u = toSql(t);
      const info = upsertStmt.run(u);
      if (info.changes !== 1) throw new Error("upsert failed");
      verbose(`upserted row #${info.lastInsertRowid}`);
    });
    this.insertMany = db.transaction((many: T[]) => {
      for (const u of many.map(toSql)) insertStmt.run(u);
    });
    this.selectAll = () => selectStmt.all().map((u) => fromSql(u));
    this.deleteAll = db.transaction(() => deleteAllStmt.run());

    const prepareDeleteWhere = (
      where: Partial<T>
    ): { statement: Statement<unknown[]>; params: Record<string, unknown> } => {
      const { clauses, params } = whereKeysOrNull(where);
      const source = `DELETE FROM "${tableName}" WHERE ${clauses}`;
      return { statement: prepare(source), params };
    };

    const prepareSelectWhere = (
      where: Partial<T>
    ): { statement: Statement<unknown[]>; params: Record<string, unknown> } => {
      const { clauses, params } = whereKeysOrNull(where);
      const source = `SELECT * FROM "${tableName}" WHERE ${clauses}`;
      return { statement: prepare(source), params };
    };

    this.deleteWhere = db.transaction((where: Partial<T>) => {
      const { statement, params } = prepareDeleteWhere(where);
      statement.run(params);
    });

    this.selectWhere = (where: Partial<T>): T[] => {
      const { statement, params } = prepareSelectWhere(where);
      return statement.all(params).map(fromSql);
    };

    this.selectOne = (where: Partial<T>): T | undefined => {
      const { statement, params } = prepareSelectWhere(where);
      const u = statement.get(params);
      return u === undefined ? undefined : fromSql(u);
    };

    this.selectCustom = (distinct: boolean, custom: string, where?: object): T[] => {
      const source = `${distinct ? "SELECT DISTINCT" : "SELECT"} * FROM "${tableName}" WHERE ${custom}`;
      const statement = prepare(source);
      return (!where ? statement.all() : statement.all(where)).map(fromSql);
    };

    this.selectCustomSpecific = (u: Partial<T>, distinct: boolean, custom: string, where?: object): Partial<T>[] => {
      const keys = Object.keys(u);
      const source = `${distinct ? "SELECT DISTINCT" : "SELECT"} ${quoteAndJoin(
        keys
      )} FROM "${tableName}" WHERE ${custom}`;
      const statement = prepare(source);
      return (!where ? statement.all() : statement.all(where)).map(fromSql);
    };

    const prepared: { [source: string]: Statement<unknown[]> | undefined } = {};
    const prepare = (source: string): Statement<unknown[]> => {
      let statement = prepared[source];
      if (!statement) {
        statement = db.prepare(source);
        if (useSafeIntegers) statement.safeIntegers(true);
        prepared[source] = statement;
      }
      return statement;
    };

    this.selectWhereIn = <K extends keyof T>(key: K | K[], values: readonly NonNullable<T[K]>[]): T[] => {
      if (values.length === 0) return [];

      const placeholders = values.map(() => "?").join(",");
      const keys: K[] = Array.isArray(key) ? key : [key];
      const where = keys.map((k) => `"${String(k)}" IN (${placeholders})`).join(" AND ");
      const sql = `SELECT * FROM "${tableName}" WHERE ${where}`;
      const parameters = keys.flatMap((_) => values);

      const prepared = db.prepare(sql);
      if (useSafeIntegers) prepared.safeIntegers(true);

      const rows = prepared.all(...parameters);
      return rows.map(fromSql);
    };

    // the parameters are all positional, because better-sqlite3 binds a statement's named parameters or its anonymous
    // ones and never both: whereKeysOrNull builds named ones, so it cannot be reused here. The statement is prepared
    // per call rather than through prepare, for the reason selectWhereIn does the same -- a statement per list length
    // would grow the cache without bound
    this.deleteWhereIn = db.transaction((where: Partial<T>, key: keyof T, values: readonly unknown[]) => {
      if (values.length === 0) return; // `IN ()` is not valid SQL

      const clauses: string[] = [];
      const params: unknown[] = [];

      const whereKeys = Object.keys(where);
      whereKeys.sort();

      for (const whereKey of whereKeys) {
        const value = where[whereKey as keyof T];
        if (value === undefined || value === null) {
          clauses.push(`"${whereKey}" IS NULL`);
        } else {
          clauses.push(`"${whereKey}" = ?`);
          params.push(value);
        }
      }

      const placeholders = values.map(() => "?").join(",");
      clauses.push(`"${String(key)}" IN (${placeholders})`);

      const statement = db.prepare(`DELETE FROM "${tableName}" WHERE ${clauses.join(" AND ")}`);
      statement.run(...params, ...values);
    });

    this.join = <U extends object>(
      other: SqlTable<U>,
      foreignKey: keyof U & string,
      localKey: keyof T & string,
      options?: JoinOptions
    ): JoinQuery<T & U> => {
      return new JoinQuery(
        db,
        [{ leftTable: tableName, rightTable: other.tableName, leftKey: localKey, rightKey: foreignKey, options }],
        [],
        [],
        false,
        this.useSafeIntegers || other.useSafeIntegers
      );
    };

    this.deleteCustom = (custom: string, params?: unknown[]): void => {
      const sql = `DELETE FROM "${tableName}" WHERE ${custom}`;
      const stmt = db.prepare(sql);
      stmt.run(...(params ?? []));
    };

    this.tableName = tableName;
    this.useSafeIntegers = useSafeIntegers;
  }

  insert: (t: T) => void;
  insertAuto: (t: Partial<T>) => bigint;
  update: (t: T) => void;
  upsert: (t: T) => void;
  insertMany: (many: T[]) => void;
  selectAll: () => T[];
  deleteAll: () => void;
  deleteWhere: (where: Partial<T>) => void;
  selectWhere: (where: Partial<T>) => T[];
  selectOne: (where: Partial<T>) => T | undefined;
  selectWhereIn: <K extends keyof T>(key: K | K[], values: readonly NonNullable<T[K]>[]) => T[];
  // delete the rows whose key columns equal those in `where` and whose `key` is one of `values`
  deleteWhereIn: <K extends keyof T>(where: Partial<T>, key: K, values: readonly NonNullable<T[K]>[]) => void;
  // don't use selectCustom with big numbers
  selectCustom: (distinct: boolean, custom: string, where?: object) => T[];
  selectCustomSpecific: (u: Partial<T>, distinct: boolean, custom: string, where?: object) => Partial<T>[];

  // this is used to implement "delete where in" e.g. deleteCustom(`id IN (SELECT descendentId FROM ancestors WHERE ancestorId = ?)`, [ancestorId]);
  // passing a custom SQL string fragment is not ideal -- if there is more need for this in future, it could be reimplemented by a new JOIN-like API
  deleteCustom: (custom: string, params?: unknown[]) => void;

  join: <U extends object>(
    other: SqlTable<U>,
    foreignKey: keyof U & string,
    localKey: keyof T & string,
    options?: JoinOptions
  ) => JoinQuery<T & U>;

  tableName: string;
  useSafeIntegers: boolean;
}

type JoinOptions = { optional?: boolean; operand?: JoinOperand; leftAlias?: string; rightAlias?: string };

const getOptional = (
  options: JoinOptions | undefined
): { optional: boolean; operand: JoinOperand; leftAlias?: string; rightAlias?: string } => ({
  optional: options?.optional ?? false,
  operand: options?.operand ?? "=",
  leftAlias: options?.leftAlias,
  rightAlias: options?.rightAlias,
});

type JoinOperand =
  | "="
  | "!="
  | "<"
  | ">"
  | "<="
  | ">="
  | "IS"
  | "IS NOT"
  // these are different kinds of "LIKE" operand
  | "startsWith"
  | "endsWith"
  | "startsWithNotEquals"
  | "endsWithNotEquals"
  | "contains";

const getOnOperand = (left: string, operand: JoinOperand, right: string): string => {
  switch (operand) {
    case "startsWith":
      return `${left} LIKE ${right} || '%'`;
    case "endsWith":
      return `${left} LIKE '%' || ${right}`;
    case "startsWithNotEquals":
      return `${left} LIKE ${right} || '%' AND ${left} != ${right}`;
    case "endsWithNotEquals":
      return `${left} LIKE '%' || ${right} AND ${left} != ${right}`;
    case "contains":
      return `${left} LIKE '%' || ${right} || '%'`;
    default:
      return `${left} ${operand} ${right}`;
  }
};

type Join = { leftTable: string; rightTable: string; leftKey: string; rightKey: string; options?: JoinOptions };

// this creates a new prepared statement just in time
// cost to create an prepared statement is independent of table size
// but might want to change this in future to return a reusable prepared statement, if this is called frequently by users at run-time
class JoinQuery<T extends object> {
  constructor(
    private readonly db: Database,
    private readonly joins: Join[],
    private readonly whereClauses: string[],
    private readonly whereParams: unknown[],
    private readonly isDistinct: boolean,
    private readonly useSafeIntegers: boolean // default is true if any table in the join has useSafeIntegers
  ) {}

  join<U extends object, L extends object>(
    other: SqlTable<U>,
    foreignKey: keyof U & string,
    localTable: SqlTable<L>, // one of the existing tables in T
    localKey: keyof L & string,
    options?: { optional?: boolean; operand?: JoinOperand; leftAlias?: string; rightAlias?: string }
  ): JoinQuery<T & U> {
    return new JoinQuery(
      this.db,
      [
        ...this.joins,
        {
          leftTable: localTable.tableName,
          rightTable: other.tableName,
          leftKey: localKey,
          rightKey: foreignKey,
          options,
        },
      ],
      this.whereClauses,
      this.whereParams,
      this.isDistinct,
      this.useSafeIntegers || other.useSafeIntegers
    );
  }

  distinct(): JoinQuery<T> {
    return new JoinQuery(this.db, this.joins, this.whereClauses, this.whereParams, true, this.useSafeIntegers);
  }

  where(clause: string, ...params: unknown[]): JoinQuery<T> {
    return new JoinQuery(
      this.db,
      this.joins,
      [...this.whereClauses, clause],
      [...this.whereParams, ...params],
      this.isDistinct,
      this.useSafeIntegers
    );
  }

  safeIntegers(b: boolean): JoinQuery<T> {
    return new JoinQuery(this.db, this.joins, this.whereClauses, this.whereParams, true, b);
  }

  selectAll<R extends object>(columns: Record<keyof R, string>): R[] {
    const selectSql = Object.entries(columns as Record<string, string>)
      .map(([alias, expr]) => `${expr} AS ${alias}`)
      .join(", ");

    const selectKeyword = this.isDistinct ? "SELECT DISTINCT" : "SELECT";

    const nameAsAlias = (name: string, alias: string | undefined): string => (alias ? `${name} AS ${alias}` : name);
    const nameOrAlias = (name: string, alias: string | undefined): string => (alias ? alias : name);

    const leftNameAsAlias = nameAsAlias(this.joins[0].leftTable, this.joins[0].options?.leftAlias);
    let sql = `${selectKeyword} ${selectSql} FROM ${leftNameAsAlias}`;

    for (const j of this.joins) {
      const o = getOptional(j.options);
      const joinType = o.optional ? "LEFT JOIN" : "JOIN";
      const rightNameAsAlias = nameAsAlias(j.rightTable, o.rightAlias);
      const leftAlias = nameOrAlias(j.leftTable, o.leftAlias);
      const rightAlias = nameOrAlias(j.rightTable, o.rightAlias);
      const onOperand = getOnOperand(`${leftAlias}.${j.leftKey}`, o.operand, `${rightAlias}.${j.rightKey}`);
      sql += ` ${joinType} ${rightNameAsAlias} ON ${onOperand}`;
    }

    if (this.whereClauses.length > 0) {
      sql += " WHERE " + this.whereClauses.join(" AND ");
    }

    const prepared = this.db.prepare(sql);
    if (this.useSafeIntegers) prepared.safeIntegers(true);
    return prepared.all(...this.whereParams) as R[];
  }
}
