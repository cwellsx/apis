import { assert, log } from "backend-api";
import type { DotnetOptions } from "backend-config";
import * as fs from "fs";
import * as path from "path";
import { AnyNodeType, Node, NodeType, RootNodeType } from "sut/contracts-ui";
import { createImage } from "sut/image/renderImage";
import { Sql, ViewType } from "sut/sqlDotnet";
import type { Tables as Tables2 } from "sut/sqlDotnet2/schema";
import type { GraphNodes, ViewState } from "sut/types";
import { stringify } from "sut/utils";
import { createDotnetViewState as createDotnetViewStateLegacy } from "sut/viewDotnet";
import { createDotnetViewState as createDotnetViewStateNext } from "sut/viewDotnet2/createDotnetViewState";
import { printForest } from "test/utils/printForest";
import { printVisibleCalls } from "test/utils/printVisibleCalls";
import { createDotnetTables, createDotnetTables2 } from "./utils/createDotnetTables";
import { dirSnapshots, fileExample, outputViewState, outputViewState2, type ViewStateOutput } from "./utils/paths";
import { printEdgePopups, type RequestedEdge } from "./utils/printEdgePopups";
import { printNodePopups, type RequestedNode } from "./utils/printNodePopups";
import { printTestLines } from "./utils/printTestLines";

// Both implementations are driven through the same scenario, each into an output folder of its own with the same filenames,
// so that the two folders can be compared file for file: viewState is the implementation which is still the shipped one and
// viewState2 the reimplementation
type Impl = {
  output: ViewStateOutput;
  createViewState: (viewType: ViewType, options: DotnetOptions) => ViewState;
  // the snapshots are the pinned oracle and the example files are versioned: both stay the shipped implementation's
  withSnapshots: boolean;
  // the popups the scenario asks for are written as text for both implementations, so that they are compared like the nodes and the
  // calls are; only the shipped one's are copied into the snapshots folder
  withPopups: boolean;
  // an image costs a graphviz run per step, and the text files are what the two implementations are compared by
  withImages: boolean;
  // a call's token line holds node ids, which the two implementations format differently
  withCallTokens: boolean;
};

let tables: Sql.Tables;
let tables2: Tables2;

const impls: Impl[] = [
  {
    output: outputViewState,
    createViewState: (viewType, options) => {
      const view = tables.views.selectOne({ viewType });
      assert(!!view);
      return createDotnetViewStateLegacy(tables, view.viewType, view.id, options);
    },
    withSnapshots: true,
    withPopups: true,
    withImages: true,
    withCallTokens: true,
  },
  {
    output: outputViewState2,
    createViewState: (viewType, options) => {
      const view = tables2.views.selectOne({ viewType });
      assert(!!view);
      return createDotnetViewStateNext(tables2, view.viewType, view.id, options);
    },
    withSnapshots: false,
    withPopups: true,
    withImages: false,
    withCallTokens: false,
  },
];

// the popups a step asked for, rendered to text into the implementation's own folder: the requested edges and nodes are the same for
// both implementations, so the two files can be compared like the nodes and the calls can
const printPopups = (
  fileViewState: (filename: string) => string,
  snapshot: SnapshotOptions,
  filenameRoot: string,
  graphNodes: GraphNodes
): void => {
  if (snapshot.edges?.length)
    printTestLines(fileViewState, `${filenameRoot}.edgePopups.txt`, printEdgePopups(graphNodes, snapshot.edges));
  if (snapshot.nodes?.length)
    printTestLines(fileViewState, `${filenameRoot}.nodePopups.txt`, printNodePopups(graphNodes, snapshot.nodes));
};

// the snapshot of a step: its tree, calls and popups are copied into the version-controlled snapshots folder -- see SNAPSHOTS.md.
// The popups are printed into the shipped implementation's folder before this, and are only copied here
const copySnapshot = (
  fileViewState: (filename: string) => string,
  snapshot: SnapshotOptions,
  filenameRoot: string
): void => {
  const extensions = ["nodes.txt", "calls.txt"];
  if (snapshot.edges?.length) extensions.push("edgePopups.txt");
  if (snapshot.nodes?.length) extensions.push("nodePopups.txt");
  extensions.forEach((extension) =>
    fs.copyFileSync(
      fileViewState(`${filenameRoot}.${extension}`),
      path.join(dirSnapshots, `${filenameRoot}.${extension}`)
    )
  );
};

// which popups to render to text when snapshotting: edges and nodes of the graph, by their labels
type SnapshotOptions = { edges?: RequestedEdge[]; nodes?: RequestedNode[] };

// The example files are copied into the repository, so that what the renderer is given is versioned and can
// be read without running anything -- see docs/ui/README.md. Only the first view of a type is copied: it is the
// initial state, which has both open and closed nodes, and it is small enough to read end to end.
const copyExample = (viewType: ViewType): void => {
  const from = `${viewType}-0`;
  const extensions = ["dot", "svg", "nodes.txt"];
  extensions.forEach((extension) =>
    fs.copyFileSync(outputViewState.file(`${from}.${extension}`), fileExample(`example-${viewType}.${extension}`))
  );
};

const getRootNodeType = (viewType: ViewType): RootNodeType => {
  switch (viewType) {
    case "calls":
    case "references":
      return NodeType.Assembly;
  }
};

const getForestNode = (
  viewState: ViewState,
  name: string,
  rootNodeType: AnyNodeType
): [GraphNodes, Node | undefined] => {
  const graphNodes = viewState.getGraphNodes();
  return [graphNodes, graphNodes.findNode((value) => value.type == rootNodeType && value.label == name)];
};

describe("testViewStates", function () {
  this.timeout(60000);

  before(async function () {
    tables = await createDotnetTables(false); // runs once
    tables2 = await createDotnetTables2(false); // runs once
  });

  after(function () {
    tables.close();
    tables2.close();
  });

  // The vanilla run is the one the example files in the repository are copied from, so it is pinned to the option
  // which makes every namespace a node of its assembly. The clustered run writes a second set of files, to compare
  // against it.
  const variants = [
    { name: "", clusterNamespaces: false },
    { name: "-clustered", clusterNamespaces: true },
  ];

  for (const impl of impls) {
    describe(impl.output.name, function () {
      // A run of the scenario is the only source of its folder's files. Emptying it first is what makes that true even when
      // a step is renamed or removed: otherwise the earlier run's files sit beside the new ones and read as output. Once per
      // implementation, because both variants write into the same folder under different names
      before(function () {
        impl.output.reset();
      });

      const viewTypes: ViewType[] = ["calls"];
      for (const viewType of viewTypes) {
        //continue;
        for (const variant of variants) {
          describe(`viewType: ${viewType}${variant.name}`, function () {
            let viewState: ViewState;
            //let forest: Forest;
            let suffix = 0;

            before(function () {
              viewState = impl.createViewState(viewType, {
                clusterNamespaces: variant.clusterNamespaces,
                // the clustered run clusters both, so that one baseline covers both options
                clusterTypes: variant.clusterNamespaces,
              });
              viewState.resetNodeStates();
              //forest = viewState.getGraphNodes().forest;
            });

            const printViewState = async (snapshot?: SnapshotOptions) => {
              const { file } = impl.output;
              const graphNodes = viewState.getGraphNodes();
              const filenameRoot = `${viewType}${variant.name}-${suffix++}`;
              printTestLines(file, `${filenameRoot}.nodes.txt`, printForest(graphNodes.imageData.roots));
              printTestLines(file, `${filenameRoot}.calls.txt`, printVisibleCalls(graphNodes, impl.withCallTokens));

              if (snapshot && impl.withPopups) printPopups(file, snapshot, filenameRoot, graphNodes);
              if (snapshot && impl.withSnapshots) copySnapshot(file, snapshot, filenameRoot);

              assert(graphNodes.imageData.edges.length != 0);

              if (impl.withImages) {
                const result = await createImage(graphNodes.imageData, false);
                assert(typeof result === "object");

                fs.writeFileSync(file(`${filenameRoot}.svg`), result.svg);
                fs.writeFileSync(file(`${filenameRoot}.dot`), result.dotText);
                fs.writeFileSync(file(`${filenameRoot}.map`), result.mapXml);
                fs.writeFileSync(file(`${filenameRoot}.json`), stringify(graphNodes.imageData));

                log(`${filenameRoot}.svg`);
              }

              if (impl.withSnapshots && filenameRoot === `${viewType}-0`) copyExample(viewType);
            };

            it("initial state", async function () {
              await printViewState();
            });

            it("expand Core node", async function () {
              const [graphNodes, node] = getForestNode(viewState, "Core", getRootNodeType(viewType));
              assert(!!node);
              viewState.setNodeState(node.nodeId, node.type, { isExpanded: true }, graphNodes);
              await printViewState();
              // close it again before the next test, because it's expensive to show so many
              // viewState.setNodeState(node.nodeId, node.type, { isExpanded: false, isHidden: false });
            });

            it("export .NET Framework node", async function () {
              const [graphNodes, node] = getForestNode(viewState, ".NET Framework", NodeType.Group);
              assert(!!node);
              viewState.setNodeState(node.nodeId, node.type, { isExpanded: true }, graphNodes);
              await printViewState();
            });

            it("collapse Microsoft nodes", async function () {
              const [graphNodes, node] = getForestNode(viewState, "Microsoft", NodeType.Group);
              assert(!!node);
              viewState.setNodeState(node.nodeId, node.type, { isExpanded: false }, graphNodes);
              await printViewState();
            });

            it("hide System.Collections node", async function () {
              const [graphNodes, node] = getForestNode(viewState, "System.Collections", NodeType.Group);
              assert(!!node);
              viewState.setNodeState(node.nodeId, node.type, { isHidden: true }, graphNodes);
              await printViewState();
            });

            it("expand Core namespace", async function () {
              // choose a type which exists in the Core assembly and in the Core namespace
              const [graphNodes, node] = getForestNode(viewState, "Core", NodeType.Namespace);
              assert(!!node);
              viewState.setNodeState(node.nodeId, node.type, { isExpanded: true, isHidden: false }, graphNodes);
              await printViewState();
            });

            it("expand Program node", async function () {
              // choose a type which exists in the Core assembly and in the Core namespace
              const [graphNodes, node] = getForestNode(viewState, "Program", NodeType.Type);
              assert(!!node);
              viewState.setNodeState(node.nodeId, node.type, { isExpanded: true, isHidden: false }, graphNodes);
              // The popups are the sample the snapshots pin, so they are chosen to cover the kinds of row and of node there
              // are: a method to a method (the row which is a node itself), a type to a namespace (an edge to a closed
              // assembly), and a type to a type; and, as nodes, a group whose children are assemblies, an assembly which is
              // open and one which is closed. Nothing here names an assembly which the .NET bridge is expected to replace.
              await printViewState({
                edges: [
                  { clientLabel: "Core.Application", serverLabel: "Core.Cecil" },
                  { clientLabel: "Core.Application", serverLabel: "Mono.Cecil" },
                  { clientLabel: "TestLoad", serverLabel: "WriteJsonToFiles" },
                ],
                nodes: [
                  { label: "Core.Application", type: NodeType.Namespace },
                  { label: "Assertions", type: NodeType.Type },
                  { label: "Program", type: NodeType.Type },
                  { label: "WriteJsonToFiles", type: NodeType.Method },
                  { label: "Core", type: NodeType.Group },
                  { label: "Core", type: NodeType.Assembly },
                  { label: "Mono.Cecil", type: NodeType.Assembly },
                ],
              });
            });
          });
        }
      }

      // The references view is not a variant of the calls scenario: its leaves are assemblies, so the steps above -- which expand a
      // type into methods, hide a group and collapse `Microsoft` -- have nothing to act on. What there is to see is its default state:
      // which nodes the tree draws, and which assemblies are drawn as an edge. The two implementations agree on the edges of this
      // dataset, but by different rules: old draws the assemblies which call each other -- `insertCalls` rolls calls up to assembly
      // level in the `calls` table -- and the new one draws the rows of `tables.references`, so a reference which no call uses is an
      // edge of the new view and not of the old
      describe("viewType: references", function () {
        let viewState: ViewState;
        let suffix = 0;

        before(function () {
          viewState = impl.createViewState("references", { clusterNamespaces: false, clusterTypes: false });
          viewState.resetNodeStates();
        });

        it("initial state", function () {
          const graphNodes = viewState.getGraphNodes();
          const filenameRoot = `references-${suffix++}`;
          printTestLines(impl.output.file, `${filenameRoot}.nodes.txt`, printForest(graphNodes.imageData.roots));
          printTestLines(
            impl.output.file,
            `${filenameRoot}.calls.txt`,
            printVisibleCalls(graphNodes, impl.withCallTokens)
          );
        });
      });
    });
  }
});
