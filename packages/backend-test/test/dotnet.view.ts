import { assert, log } from "backend-api";
import type { DotnetOptions } from "backend-config";
import * as fs from "fs";
import * as path from "path";
import { AnyNodeType, Node, NodeType, RootNodeType } from "sut/contracts-ui";
import { createImage } from "sut/image/renderImage";
import type { ViewType } from "sut/sqlDotnet2";
import type { Tables } from "sut/sqlDotnet2/schema";
import type { GraphNodes, ViewState } from "sut/types";
import { stringify } from "sut/utils";
import { createDotnetViewState } from "sut/viewDotnet2/createDotnetViewState";
import { printForest } from "test/utils/printForest";
import { printVisibleCalls } from "test/utils/printVisibleCalls";
import { createDotnetTables2 } from "./utils/createDotnetTables";
import { dirSnapshots, fileExample, outputViewState2 } from "./utils/paths";
import { printEdgePopups, type RequestedEdge } from "./utils/printEdgePopups";
import { printNodePopups, type RequestedNode } from "./utils/printNodePopups";
import { printTestLines } from "./utils/printTestLines";

// One implementation, one run of the scenario, one output folder: the folder whose files are pinned in `snapshots/` is the same one
// the examples in `docs/ui` are copied from, so both records are of the implementation which is shipped. The two folders, the flags
// and the indirection which let two implementations share this file went with the one they replaced.
let tables: Tables;

// the popups a step asked for, rendered to text into the run's folder: the edges and nodes requested are the same each run, so the two
// files are compared like the nodes and the calls are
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

// The files of a step which `snapshots` pins: its tree and its calls, and the popups it asked for -- see SNAPSHOTS.md
const getSnapshotFilenames = (filenameRoot: string, snapshot?: SnapshotOptions): string[] => {
  const extensions = ["nodes.txt", "calls.txt"];
  if (snapshot?.edges?.length) extensions.push("edgePopups.txt");
  if (snapshot?.nodes?.length) extensions.push("nodePopups.txt");
  return extensions.map((extension) => `${filenameRoot}.${extension}`);
};

// The one place which writes the version-controlled folder rather than reading it: this is what has to become a comparison for the
// pinned files to be the regression check SNAPSHOTS.md says they are
const copySnapshots = (fileViewState: (filename: string) => string, filenames: string[]): void =>
  filenames.forEach((filename) => fs.copyFileSync(fileViewState(filename), path.join(dirSnapshots, filename)));

// which popups to render to text when snapshotting: edges and nodes of the graph, by their labels
type SnapshotOptions = { edges?: RequestedEdge[]; nodes?: RequestedNode[] };

// The example files are copied into the repository, so that what the renderer is given is versioned and can
// be read without running anything -- see docs/ui/README.md. Only the first view of a type is copied: it is the
// initial state, which has both open and closed nodes, and it is small enough to read end to end.
const copyExample = (viewType: ViewType): void => {
  const from = `${viewType}-0`;
  const extensions = ["dot", "svg", "nodes.txt"];
  extensions.forEach((extension) =>
    fs.copyFileSync(outputViewState2.file(`${from}.${extension}`), fileExample(`example-${viewType}.${extension}`))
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

// The view state of a view type, built from the tables which the `before` of the suite opens: it is called when a describe needs it,
// rather than where these functions are declared, because the tables do not exist until then
const createViewState = (viewType: ViewType, options: DotnetOptions): ViewState => {
  const view = tables.views.selectOne({ viewType });
  assert(!!view);
  return createDotnetViewState(tables, view.viewType, view.id, options);
};

describe("testViewStates", function () {
  this.timeout(60000);

  before(async function () {
    tables = await createDotnetTables2(false); // runs once
    // A run of the scenario is the only source of its folder's files. Emptying it first is what makes that true even when a step is
    // renamed or removed: otherwise the earlier run's files sit beside the new ones and read as output
    outputViewState2.reset();
  });

  after(function () {
    tables.close();
  });

  // The vanilla run is the one the example files in the repository are copied from, so it is pinned to the option
  // which makes every namespace a node of its assembly. The clustered run writes a second set of files, to compare
  // against it.
  const variants = [
    { name: "", clusterNamespaces: false },
    { name: "-clustered", clusterNamespaces: true },
  ];

  describe(outputViewState2.name, function () {
    const viewTypes: ViewType[] = ["calls"];
    for (const viewType of viewTypes) {
      //continue;
      for (const variant of variants) {
        describe(`viewType: ${viewType}${variant.name}`, function () {
          let viewState: ViewState;
          let suffix = 0;

          before(function () {
            viewState = createViewState(viewType, {
              clusterNamespaces: variant.clusterNamespaces,
              // the clustered run clusters both, so that one baseline covers both options
              clusterTypes: variant.clusterNamespaces,
            });
            viewState.resetNodeStates();
          });

          // The popups, the image and the pinned copy are written for every step which asks for a snapshot: they are what the step
          // is compared by, so there is no flag left to switch any of them off
          const printViewState = async (snapshot?: SnapshotOptions) => {
            const { file } = outputViewState2;
            const graphNodes = viewState.getGraphNodes();
            const filenameRoot = `${viewType}${variant.name}-${suffix++}`;
            printTestLines(file, `${filenameRoot}.nodes.txt`, printForest(graphNodes.imageData.roots));
            printTestLines(file, `${filenameRoot}.calls.txt`, printVisibleCalls(graphNodes));

            if (snapshot) {
              printPopups(file, snapshot, filenameRoot, graphNodes);
              copySnapshots(file, getSnapshotFilenames(filenameRoot, snapshot));
            }

            assert(graphNodes.imageData.edges.length != 0);

            const result = await createImage(graphNodes.imageData, false);
            assert(typeof result === "object");

            fs.writeFileSync(file(`${filenameRoot}.svg`), result.svg);
            fs.writeFileSync(file(`${filenameRoot}.dot`), result.dotText);
            fs.writeFileSync(file(`${filenameRoot}.map`), result.mapXml);
            fs.writeFileSync(file(`${filenameRoot}.json`), stringify(graphNodes.imageData));

            log(`${filenameRoot}.svg`);

            if (filenameRoot === `${viewType}-0`) copyExample(viewType);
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
    // which nodes the tree draws, and which assemblies are drawn as an edge -- the rows of `tables.references`, so a reference which
    // no call uses is an edge of this view
    describe("viewType: references", function () {
      let viewState: ViewState;
      let suffix = 0;

      before(function () {
        viewState = createViewState("references", { clusterNamespaces: false, clusterTypes: false });
        viewState.resetNodeStates();
      });

      it("initial state", function () {
        const { file } = outputViewState2;
        const graphNodes = viewState.getGraphNodes();
        const filenameRoot = `references-${suffix++}`;
        printTestLines(file, `${filenameRoot}.nodes.txt`, printForest(graphNodes.imageData.roots));
        printTestLines(file, `${filenameRoot}.calls.txt`, printVisibleCalls(graphNodes));
        // pinned too: the step used to write its files and copy neither, which left this view with no record at all
        copySnapshots(file, getSnapshotFilenames(filenameRoot));
      });
    });
  });
});
