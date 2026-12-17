import { assert, log } from "backend-api";
import type { AppView, DataSource } from "backend-app";
import { defaultDotnetOptions } from "backend-config";
import type { Node } from "sut/contracts-ui";
import { openDataSource } from "sut/open/openDataSource";
import type { Tables } from "sut/sqlDotnet/schema";
import { createDotnetViewState } from "sut/viewDotnet/createDotnetViewState";
import { createDotnetTables } from "./utils/createDotnetTables";
import { fileCoreJson, fileDbJsonl, fileLoaded } from "./utils/paths";
import { printTestLines } from "./utils/printTestLines";
import { rowsToJsonL } from "./utils/toJsonL";

const printLines = (filename: string, printed: string[]) => printTestLines(fileLoaded, filename, printed);

// what the front end is handed when a source opens: the nodes, which are the first of the views, and the close with them
const dataSource: DataSource = { path: fileCoreJson, type: "coreJson" };
// the app shows progress while a source opens; a test has nowhere to show it
const showProgress = (): void => {};
const open = async (): Promise<{ nodes: Node[]; close: () => void }> => {
  const { views, close } = await openDataSource(dataSource, showProgress);
  const view = views.find((value): value is Extract<AppView, { type: "nodes" }> => value.type === "nodes");
  assert(!!view, "no nodes view");
  return { nodes: view.payload.nodes, close };
};

// an id is unique only within its assembly, and a call names the pair, so a key has to carry both
const getItemKey = (assemblyId: number, id: number): string => `${assemblyId}|${id}`;

// The full names are what the view state's labels are written from, so there is one for every item the model holds: each assembly,
// namespace, type, method, type spec and method spec is a node, and nothing else is
const getFullNameCounts = (tables: Tables): { fullNames: number; items: number } => ({
  fullNames: tables.fullNames.selectAll().length,
  items:
    tables.assemblies.selectAll().length +
    tables.namespaces.selectAll().length +
    tables.typeNames.selectAll().length +
    tables.methodNames.selectAll().length +
    tables.typeSpecs.selectAll().length +
    tables.methodSpecs.selectAll().length,
});

// Every call names two methods, and both of them are in `methodNames`: the new schema stores method-level calls only, so there is no
// roll-up row whose endpoint would be a type or an assembly, and an endpoint which names no method is a broken write
const assertCalls = (tables: Tables): number => {
  const methods = new Set(tables.methodNames.selectAll().map((method) => getItemKey(method.assemblyId, method.id)));
  const calls = tables.calls.selectAll();
  assert(calls.length > 0);

  const orphansFrom = calls.filter((call) => !methods.has(getItemKey(call.fromAssemblyId, call.fromId)));
  const orphansTo = calls.filter((call) => !methods.has(getItemKey(call.toAssemblyId, call.toId)));
  assert(orphansFrom.length == 0, `${orphansFrom.length} calls whose client is not a method`);
  assert(orphansTo.length == 0, `${orphansTo.length} calls whose server is not a method`);

  return calls.length;
};

type AssemblySizes = {
  name: string;
  namespaces: number;
  types: number;
  methods: number;
  // method-level calls with this assembly as the client (from), the server (to), or either endpoint
  callsFrom: number;
  callsTo: number;
  callsAny: number;
};

// The counts per assembly, which the schema can be read straight for: each item says which assembly it belongs to, and a call names the
// assembly of each of its two methods
const getAssemblySizes = (tables: Tables): AssemblySizes[] => {
  const sizes = new Map<number, AssemblySizes>();
  tables.assemblies
    .selectAll()
    .forEach((assembly) =>
      sizes.set(assembly.id, {
        name: assembly.name,
        namespaces: 0,
        types: 0,
        methods: 0,
        callsFrom: 0,
        callsTo: 0,
        callsAny: 0,
      })
    );

  const count = (rows: { assemblyId: number }[], key: "namespaces" | "types" | "methods") =>
    rows.forEach((row) => {
      const size = sizes.get(row.assemblyId);
      if (size) ++size[key];
    });

  count(tables.namespaces.selectAll(), "namespaces");
  count(tables.typeNames.selectAll(), "types");
  count(tables.methodNames.selectAll(), "methods");

  tables.calls.selectAll().forEach((call) => {
    const from = sizes.get(call.fromAssemblyId);
    const to = sizes.get(call.toAssemblyId);
    if (from) ++from.callsFrom;
    if (to) ++to.callsTo;
    for (const size of new Set([from, to])) if (size) ++size.callsAny;
  });

  return [...sizes.values()].sort((x, y) => x.name.localeCompare(y.name));
};

describe("dotnet.load", () => {
  // the cold path: the insert is what writes the schema from the JSON which `Core.exe` produced
  it("builds the database from the JSON", async () => {
    const tables = await createDotnetTables(true);
    tables.close();
  });

  it("full names", async () => {
    const tables = await createDotnetTables(false);
    try {
      const { fullNames, items } = getFullNameCounts(tables);
      log(`full names: ${fullNames} names for ${items} items`);
      printLines(
        "fullnames.txt",
        tables.fullNames
          .selectAll()
          .map((value) => value.fullName)
          .sort()
      );
      assert(fullNames == items, `${fullNames} full names for ${items} items`);
    } finally {
      tables.close();
    }
  });

  it("calls", async () => {
    const tables = await createDotnetTables(false);
    try {
      log(`calls: ${assertCalls(tables)} method-level rows`);
    } finally {
      tables.close();
    }
  });

  it("assembly sizes", async () => {
    const tables = await createDotnetTables(false);
    try {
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
    } finally {
      tables.close();
    }
  });

  it("nested types", async () => {
    const tables = await createDotnetTables(false);
    try {
      const assembly = tables.assemblies.selectOne({ name: "Core" });
      assert(!!assembly);

      const nestedTypes = tables.typeNames
        .selectWhere({ assemblyId: assembly.id })
        .filter((typeName) => typeName.declaringTypeId !== null);
      assert(nestedTypes.length > 0);

      const names = nestedTypes.map((typeName) => {
        const fullName = tables.fullNames.selectOne({ assemblyId: typeName.assemblyId, id: typeName.id });
        assert(!!fullName);
        return { fullName: fullName.fullName };
      });

      rowsToJsonL(fileDbJsonl("nestedTypes"), names, true);
    } finally {
      tables.close();
    }
  });

  it("view state", async () => {
    const tables = await createDotnetTables(false);
    try {
      const view = tables.views.selectOne({ viewType: "calls" });
      assert(!!view);
      // nothing to assert yet: the first step is that the model, the tree and the states build without throwing
      createDotnetViewState(tables, view.viewType, view.id, defaultDotnetOptions);
    } finally {
      tables.close();
    }
  });

  // The store is opened with an exclusive lock and a WAL, so a store which is not released is not a slow leak which shows up
  // later: the next open of the same file fails. That is what this asserts, and why it needs no count of open handles.
  it("opens a source and releases the store", async () => {
    const first = await open();
    assert(first.nodes.length > 0);

    first.close();
    // the app closes a source when it replaces it and again when its window goes, so the second call must do nothing
    first.close();

    // and the file opens again, which it could not while the first store still held its lock
    const second = await open();
    assert(second.nodes.length == first.nodes.length, "the reopened store holds a different model");
    second.close();
  });
});
