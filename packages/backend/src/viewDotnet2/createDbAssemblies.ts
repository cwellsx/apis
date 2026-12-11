import type { Id, KeyedRecord, Sql } from "../sqlDotnet2";
import { getOrThrow } from "../utils";
import type { DbAssemblies, DbAssembly } from "./dbTypes";

export const createDbAssemblies = (tables: Sql.Tables): DbAssemblies => {
  // An entry for one assembly, with an empty map for each of its tables: the rows are added to them afterwards, since
  // each table holds the rows of every assembly at once.
  const newDbAssembly = (assembly: Sql.Assembly): DbAssembly => ({
    assembly,
    namespaces: new Map(),
    typeNames: new Map(),
    typeSpecs: new Map(),
    methodNames: new Map(),
    methodSpecs: new Map(),
  });

  const dbAssemblies = new Map<Id.AssemblyId, DbAssembly>(
    tables.assemblies.selectAll().map((assembly) => [assembly.id, newDbAssembly(assembly)])
  );

  const getDbAssembly = (assemblyId: Id.AssemblyId): DbAssembly => getOrThrow(dbAssemblies, assemblyId);

  // a row belongs to the assembly it names and is keyed within it by its id, which is a metadata token and so is
  // unique within its own assembly only -- which is why the key is the id alone here, and the assembly is the entry
  const addAll = <TRecord extends KeyedRecord>(
    records: TRecord[],
    getMap: (dbAssembly: DbAssembly) => Map<TRecord["id"], TRecord>
  ): void => records.forEach((record) => getMap(getDbAssembly(record.assemblyId)).set(record.id, record));

  addAll(tables.namespaces.selectAll(), (dbAssembly) => dbAssembly.namespaces);
  addAll(tables.typeNames.selectAll(), (dbAssembly) => dbAssembly.typeNames);
  addAll(tables.typeSpecs.selectAll(), (dbAssembly) => dbAssembly.typeSpecs);
  addAll(tables.methodNames.selectAll(), (dbAssembly) => dbAssembly.methodNames);
  addAll(tables.methodSpecs.selectAll(), (dbAssembly) => dbAssembly.methodSpecs);

  return dbAssemblies;
};
