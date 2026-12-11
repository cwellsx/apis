import { DataSource } from "backend-app";
import { assert, log } from "backend-api";
import { defaultDotnetOptions } from "backend-config";
import { Id, IdBig, IdTest } from "sut/id";
import { isAll } from "sut/contracts-dotnet";
import { getDbFilename } from "sut/open/getDbFilename";
import { Sql } from "sut/sqlDotnet";
import { openSql as openSqlV2 } from "sut/sqlDotnet2/openSql";
import { deleteFileSync, readJsonT, whenFile } from "sut/utils";
import { createDotnetViewState } from "sut/viewDotnet2/createDotnetViewState";
import { createDotnetTables } from "./utils/createDotnetTables";
import { fileCoreJson, fileDbJsonl, fileLoaded } from "./utils/paths";
import {
  listCallSizes,
  printCallFromAssemblies,
  printCallFromMethods,
  printCallFromNamespaces,
  printCallFromTypes,
} from "./utils/printCalls";
import { printTestLines } from "./utils/printTestLines";
import { rowsToJsonL } from "./utils/toJsonL";

const printLines = (filename: string, printed: string[]) => printTestLines(fileLoaded, filename, printed);

// the acceptance comparison is the list of names alone: the ids they are keyed by differ between the two schemas
const fullNameLines = (fullNames: { fullName: string }[]): string[] => fullNames.map((value) => value.fullName).sort();

const printTypeRefs = (tables: Sql.Tables): void => {
  type NamedOwner = { ownerId: Id.AnyOwnerId; fullName: string };
  const namedOwners = tables.signatureTypes
    .join(tables.fullNames, "id", "ownerId")
    .selectAll<NamedOwner>({ ownerId: "signatureTypes.ownerId", fullName: "fullNames.fullName" });

  const printNamedOwners = (name: string, predicate: (id: Id.AnyOwnerId) => boolean) =>
    printLines(
      `fullnames.${name}.txt`,
      namedOwners
        .filter((value) => predicate(value.ownerId))
        .map((value) => value.fullName)
        .sort()
    );

  printNamedOwners("typeSpec", IdTest.isOwnerTypeSpecId);
  printNamedOwners("methodSpec", IdTest.isOwnerMethodSpecId);
  printNamedOwners("methodDef", IdTest.isOwnerMethodDefId);
};

const assertCalls = (tables: Sql.Tables): void => {
  const assembly = tables.assemblies.selectOne({ name: "Core" });
  assert(!!assembly);
  const typeName = tables.typeNames.selectOne({ assemblyId: assembly.id, name: "App" });
  assert(!!typeName);
  const methodName = tables.methodNames.selectOne({ typeId: typeName.id, name: "LoadAssemblies" });
  assert(!!methodName);

  const assertCalls = (where: Partial<Sql.Call>): void => {
    const found = tables.calls.selectWhere(where);
    assert(found.length > 0);
  };

  const assemblyId = IdBig.toBigAssemblyId(assembly.id);
  assertCalls({ fromId: assemblyId });
  assertCalls({ fromId: typeName.id });
  assertCalls({ fromId: methodName.id });

  assertCalls({ toId: methodName.id });
  assertCalls({ toId: typeName.id });
  assertCalls({ toId: assemblyId });
};

type AssemblySizes = {
  name: string;
  namespaces: number;
  types: number;
  methods: number;
  // method-level calls with this assembly as the client (fromId), the server (toId), or either endpoint
  callsFrom: number;
  callsTo: number;
  callsAny: number;
};

const getAssemblySizes = (tables: Sql.Tables): AssemblySizes[] => {
  const key = (id: bigint): string => id.toString();
  // an assembly id is a number: normalise it to the bigint token a call endpoint uses
  const assemblyKeyOf = (id: Id.AssemblyId): string => IdBig.toBigAssemblyId(id).toString();

  const sizes = new Map<string, AssemblySizes>();
  tables.assemblies
    .selectAll()
    .forEach((assembly) =>
      sizes.set(assemblyKeyOf(assembly.id), {
        name: assembly.name,
        namespaces: 0,
        types: 0,
        methods: 0,
        callsFrom: 0,
        callsTo: 0,
        callsAny: 0,
      })
    );

  const typeAssemblies = new Map<string, string>();
  tables.typeNames.selectAll().forEach((typeName) => {
    const typeAssemblyKey = assemblyKeyOf(typeName.assemblyId);
    typeAssemblies.set(key(typeName.id), typeAssemblyKey);
    const size = sizes.get(typeAssemblyKey);
    if (size) ++size.types;
  });

  tables.namespaces.selectAll().forEach((namespace) => {
    const size = sizes.get(assemblyKeyOf(namespace.assemblyId));
    if (size) ++size.namespaces;
  });

  const methodAssemblies = new Map<string, string>();
  tables.methodNames.selectAll().forEach((methodName) => {
    const assemblyKey = typeAssemblies.get(key(methodName.typeId));
    if (assemblyKey === undefined) return;
    methodAssemblies.set(key(methodName.id), assemblyKey);
    const size = sizes.get(assemblyKey);
    if (size) ++size.methods;
  });

  // a method reference is an endpoint too: resolve it to its definition, so it counts in that assembly
  tables.methodSpecs.selectAll().forEach((methodSpec) => {
    const assemblyKey = methodAssemblies.get(key(methodSpec.resolvedId));
    if (assemblyKey !== undefined) methodAssemblies.set(key(methodSpec.id), assemblyKey);
  });

  // the calls table holds every roll-up level: the calls proper are the rows with both endpoints at method level
  const isMethodEndpoint = (id: Id.CallToId): boolean => IdTest.isCallToId(id) === "M";
  tables.calls.selectAll().forEach((call) => {
    if (!isMethodEndpoint(call.fromId) || !isMethodEndpoint(call.toId)) return;
    const from = methodAssemblies.get(key(call.fromId));
    const to = methodAssemblies.get(key(call.toId));
    const fromSize = from === undefined ? undefined : sizes.get(from);
    const toSize = to === undefined ? undefined : sizes.get(to);
    if (fromSize) ++fromSize.callsFrom;
    if (toSize) ++toSize.callsTo;
    for (const size of new Set([fromSize, toSize])) if (size) ++size.callsAny;
  });

  return [...sizes.values()].sort((x, y) => x.name.localeCompare(y.name));
};

describe("backend2", () => {
  it("createTables(true)", async () => {
    const tables = await createDotnetTables(true);
    tables.close();
  });

  it("ancestors", async () => {
    const tables = await createDotnetTables(false);
    const assembly = tables.assemblies.selectOne({ name: "Core" });
    assert(!!assembly);
    const typeName = tables.typeNames.selectOne({ name: "CompilerGenerated", assemblyId: assembly.id });
    assert(!!typeName);
    const methodName = tables.methodNames.selectOne({ name: "LiftCompilerGenerated", typeId: typeName.id });
    assert(!!methodName);
    const namespace_ = tables.namespaces.selectOne({ name: "Core.CecilToLifted" });
    assert(!!namespace_);

    const ancestors = tables.ancestors.selectWhere({ descendentId: methodName.id });
    assert(ancestors.length > 3);
    const ancestorIds = new Set<bigint>(ancestors.map((ancestor) => ancestor.ancestorId));

    const assertId = (id: Id.AnyId) => assert(ancestorIds.has(BigInt(id)));
    assertId(typeName.id);
    assertId(assembly.id);
    assertId(namespace_.id);

    tables.close();
  });

  it("assertCalls", async () => {
    const tables = await createDotnetTables(false);
    assertCalls(tables);

    printLines("callsFromMethods.md", printCallFromMethods(tables, "Core"));
    printLines("callsFromTypes.md", printCallFromTypes(tables, "Core"));
    printLines("callsFromNamespaces.md", printCallFromNamespaces(tables, "Core"));
    printLines("callsFromAssemblies.md", printCallFromAssemblies(tables, "Core"));

    const result = listCallSizes(tables, "Core");

    const logCount = (methodName: string, lines: string[]) => log(`${methodName}: ${lines.length} records`);
    logCount("methods", result.methods);
    logCount("type", result.types);
    logCount("namespaces", result.namespaces);
    logCount("assemblies", result.assemblies);

    printLines("listFromMethods.md", result.methods);
    printLines("listFromTypes.md", result.types);
    printLines("listFromNamespaces.md", result.namespaces);
    printLines("listFromAssemblies.md", result.assemblies);

    const difference = (bigger: Set<string>, smaller: Set<string>): string[] =>
      [...bigger].filter((value) => !smaller.has(value));

    printLines("diffFromAssemblies.md", difference(result.setAssemblies, result.setTypes));
    printLines("diffFromNamespaces.md", difference(result.setNamespaces, result.setTypes));

    assert(
      result.setTypes.size == result.setMethods.size && difference(result.setMethods, result.setTypes).length == 0
    );

    printTypeRefs(tables);

    tables.close();
  });

  it("assembly sizes", async () => {
    const tables = await createDotnetTables(false);
    const sizes = getAssemblySizes(tables);

    sizes.forEach((size) =>
      log(
        `${size.name}: namespaces ${size.namespaces}, types ${size.types}, methods ${size.methods}, ` +
          `calls from ${size.callsFrom} to ${size.callsTo} any ${size.callsAny}`
      )
    );
    log(`assemblies: ${sizes.length}`);

    printLines("assemblyCounts.md", [
      "| assembly | namespaces | types | methods | calls from | calls to | calls any |",
      "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
      ...sizes.map(
        (size) =>
          `| ${size.name} | ${size.namespaces} | ${size.types} | ${size.methods} | ${size.callsFrom} | ${size.callsTo} | ${size.callsAny} |`
      ),
    ]);

    const core = sizes.find((size) => size.name == "Core");
    assert(!!core);
    assert(core.methods > 0 && core.types > 0 && core.callsAny > 0);

    tables.close();
  });

  it("nested types", async () => {
    const tables = await createDotnetTables(false);
    const assembly = tables.assemblies.selectOne({ name: "Core" });
    assert(!!assembly);

    const nestedTypes = tables.typeNames
      .selectWhere({ assemblyId: assembly.id })
      .filter((typeName) => typeName.declaringTypeId !== null);
    assert(nestedTypes.length > 0);

    const names = nestedTypes.map((typeName) => {
      const fullName = tables.fullNames.selectOne({ id: typeName.id });
      assert(!!fullName);
      return { fullName: fullName.fullName };
    });

    rowsToJsonL(fileDbJsonl("nestedTypes"), names, true);

    tables.close();
  });

  it("full names match sqlDotnet2", async () => {
    // the legacy implementation, in the database the other tests use
    const tablesV1 = await createDotnetTables(false);
    const legacy = fullNameLines(tablesV1.fullNames.selectAll());
    printLines("fullnames.legacy.txt", legacy);
    tablesV1.close();

    // the same JSON through sqlDotnet2, in a database of its own so that the two can be compared
    const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
    const fileV2Db = getDbFilename(dataSource).replace(".db", "-sqlDotnet2.db");
    deleteFileSync(fileV2Db);
    const all = await readJsonT(fileCoreJson, isAll);
    const tablesV2 = openSqlV2(fileV2Db, await whenFile(fileCoreJson), all);
    const next = fullNameLines(tablesV2.fullNames.selectAll());
    printLines("fullnames.sqlDotnet2.txt", next);
    tablesV2.close();

    const inLegacy = new Set(legacy);
    const inNext = new Set(next);
    const onlyLegacy = legacy.filter((line) => !inNext.has(line));
    const onlyNext = next.filter((line) => !inLegacy.has(line));

    log(
      `fullnames: ${legacy.length} legacy, ${next.length} sqlDotnet2, ` +
        `${onlyLegacy.length} only in legacy, ${onlyNext.length} only in sqlDotnet2`
    );

    // the same names in the same order: the two files are there to be diffed when this fails
    const same = legacy.length === next.length && legacy.every((line, index) => line === next[index]);
    assert(
      same,
      `fullnames differ: ${onlyLegacy.slice(0, 3).join(" | ")} absent from sqlDotnet2, ` +
        `${onlyNext.slice(0, 3).join(" | ")} absent from legacy`
    );
  });

  it("view state", async () => {
    // the database the test above leaves behind, reused rather than rebuilt: opening it with the same `when` skips
    // the insert, and a run of this test alone builds it once
    const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
    const fileV2Db = getDbFilename(dataSource).replace(".db", "-sqlDotnet2.db");
    const all = await readJsonT(fileCoreJson, isAll);
    const tables = openSqlV2(fileV2Db, await whenFile(fileCoreJson), all);

    try {
      const view = tables.views.selectOne({ viewType: "calls" });
      assert(!!view);
      // nothing to assert yet: the first step is that the model, the tree and the states build without throwing
      createDotnetViewState(tables, view.viewType, view.id, defaultDotnetOptions);
    } finally {
      tables.close();
    }
  });
});
