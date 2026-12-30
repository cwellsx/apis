import { assert, log } from "backend-api";
import type { DotnetOptions } from "backend-config";
import * as fs from "fs";
import * as path from "path";
import { AnyNodeType, Node, NodeType, RootNodeType, textToNodeId } from "sut/contracts-ui";
import { createImage } from "sut/image/renderImage";
import { anyIdToText, type ViewType } from "sut/sqlDotnet";
import type { Tables } from "sut/sqlDotnet/schema";
import type { GraphNodes, ViewState } from "sut/types";
import { stringify } from "sut/utils";
import { createDotnetViewState } from "sut/viewDotnet/createDotnetViewState";
import { getMethodDetails } from "sut/viewDotnet/getMethodDetails";
import { printForest } from "test/utils/printForest";
import { printVisibleCalls } from "test/utils/printVisibleCalls";
import { createDotnetTables } from "./utils/createDotnetTables";
import { fileRead, fileWrite, pathExists } from "./utils/file";
import { dirSnapshots, fileExample, outputViewState } from "./utils/paths";
import { printEdgePopups, type RequestedEdge } from "./utils/printEdgePopups";
import { printGraphElements } from "./utils/printGraphElements";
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

// The files of a step which `snapshots` pins: its tree and its calls, the elements the renderer finds in the image it
// rendered, and the popups the step asked for -- see SNAPSHOTS.md
const getSnapshotFilenames = (filenameRoot: string, snapshot?: SnapshotOptions): string[] => {
  const extensions = ["nodes.txt", "calls.txt"];
  // A snapshot step is one which renders an image, so the elements of that image are pinned with the rest: every gesture
  // -- click, hover, popup -- begins with those, and nothing else asserts them. The image itself is not pinned: it is the
  // whole of what the front end is handed, but it is also around 100KB a step and moves whenever GraphViz does
  if (snapshot) extensions.push("graphElements.txt");
  if (snapshot?.edges?.length) extensions.push("edgePopups.txt");
  if (snapshot?.nodes?.length) extensions.push("nodePopups.txt");
  return extensions.map((extension) => `${filenameRoot}.${extension}`);
};

// The pinned files are the regression check: the run writes its own copy of a step's files, and each is compared with the copy in the
// version-controlled folder, which fails naming the file and the first line which differs. A pinned file which is not there is written
// instead of compared -- that is how a new step is pinned, and how one is re-pinned after a change which was meant: delete the file and
// run. The comparison is of the text, which is safe because these files are checked out as LF (.gitattributes) and written as LF here.
// See SNAPSHOTS.md.
const getSnapshotDifference = (filename: string, pinned: string, printed: string): string => {
  const expected = pinned.split("\n");
  const actual = printed.split("\n");
  const index = expected.findIndex((line, lineIndex) => line !== actual[lineIndex]);
  const lineNumber = index == -1 ? Math.min(expected.length, actual.length) + 1 : index + 1;
  const getLine = (lines: string[]) => (lineNumber <= lines.length ? lines[lineNumber - 1] : "nothing, the file ends");
  return `snapshot ${filename} differs at line ${lineNumber}:\n  pinned:  ${getLine(expected)}\n  printed: ${getLine(actual)}`;
};

const checkSnapshots = (fileViewState: (filename: string) => string, filenames: string[]): void =>
  filenames.forEach((filename) => {
    const printed = fileRead(fileViewState(filename));
    const pinnedFilename = path.join(dirSnapshots, filename);
    if (!pathExists(pinnedFilename)) {
      fileWrite(pinnedFilename, printed);
      log(`pinned ${filename}`);
      return;
    }
    const pinned = fileRead(pinnedFilename);
    assert(printed === pinned, getSnapshotDifference(filename, pinned, printed));
  });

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
    tables = await createDotnetTables(false); // runs once
    // A run of the scenario is the only source of its folder's files. Emptying it first is what makes that true even when a step is
    // renamed or removed: otherwise the earlier run's files sit beside the new ones and read as output
    outputViewState.reset();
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

  describe(outputViewState.name, function () {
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
              // the argument edges are part of what the view draws by default, so every variant draws them
              typeArguments: true,
            });
            viewState.resetNodeStates();
          });

          // The popups, the image and the pinned files are written for every step which asks for a snapshot: the popups and the image
          // are what the step is looked at by, and the pinned files are what it is checked by, so there is no flag left to switch any of
          // them off
          const printViewState = async (snapshot?: SnapshotOptions) => {
            const { file } = outputViewState;
            const graphNodes = viewState.getGraphNodes();
            const filenameRoot = `${viewType}${variant.name}-${suffix++}`;
            printTestLines(file, `${filenameRoot}.nodes.txt`, printForest(graphNodes.imageData.roots));
            printTestLines(file, `${filenameRoot}.calls.txt`, printVisibleCalls(graphNodes));

            if (snapshot) printPopups(file, snapshot, filenameRoot, graphNodes);

            assert(graphNodes.imageData.edges.length != 0);

            const result = await createImage(graphNodes.imageData, false);
            assert(typeof result === "object");

            fs.writeFileSync(file(`${filenameRoot}.svg`), result.svg);
            fs.writeFileSync(file(`${filenameRoot}.dot`), result.dotText);
            fs.writeFileSync(file(`${filenameRoot}.map`), result.mapXml);
            fs.writeFileSync(file(`${filenameRoot}.json`), stringify(graphNodes.imageData));

            // The comparison is last, because two of the files it compares are among those just written: the image, and the
            // elements of the image which the renderer finds
            if (snapshot) {
              printTestLines(file, `${filenameRoot}.graphElements.txt`, printGraphElements(result.svg));
              checkSnapshots(file, getSnapshotFilenames(filenameRoot, snapshot));
            }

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

          // a group of platform assemblies, collapsed: the step before this one expands .NET Framework, so the group is
          // drawn and what it holds disappears. It was a Microsoft group until electron-cgi went: it was the only client
          // of the Microsoft.Extensions assemblies, so they left the view with it
          it("collapse System.Text nodes", async function () {
            const [graphNodes, node] = getForestNode(viewState, "System.Text", NodeType.Group);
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
                { clientLabel: "Run", serverLabel: "WriteJsonToFiles" },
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
    // type into methods, hide `System.Collections` and collapse `System.Text` -- have nothing to act on. What there is to see is
    // its default state: which nodes the tree draws, and which assemblies are drawn as an edge -- the rows of `tables.references`,
    // so a reference which no call uses is an edge of this view
    describe("viewType: references", function () {
      let viewState: ViewState;
      let suffix = 0;

      before(function () {
        viewState = createViewState("references", {
          clusterNamespaces: false,
          clusterTypes: false,
          typeArguments: false, // a references view draws references, so the option has nothing to act on
        });
        viewState.resetNodeStates();
      });

      it("initial state", function () {
        const { file } = outputViewState;
        const graphNodes = viewState.getGraphNodes();
        const filenameRoot = `references-${suffix++}`;
        printTestLines(file, `${filenameRoot}.nodes.txt`, printForest(graphNodes.imageData.roots));
        printTestLines(file, `${filenameRoot}.calls.txt`, printVisibleCalls(graphNodes));
        // pinned too, so that this view is not the one with no record: the step used to write its files and compare none
        checkSnapshots(file, getSnapshotFilenames(filenameRoot));
      });
    });

    // The details of a leaf, pinned as the steps are: the method the presenter returns when its node is clicked,
    // found through the tables the same way -- a nodeId which is the method's own, and a store which is open
    describe("details", function () {
      it("shows the details of Core.Program.Main", function () {
        const core = tables.assemblies.selectOne({ name: "Core" });
        assert(!!core);
        const program = tables.typeNames.selectOne({ assemblyId: core.id, name: "Program" });
        assert(!!program);
        const main = tables.methodNames.selectOne({ assemblyId: core.id, typeId: program.id, name: "Main" });
        assert(!!main);

        // Tier 0 of entry points: the assembly names the method the runtime starts in, which is a fact of the
        // model rather than a guess -- Core.exe's Main here, and null for a library
        assert(core.entryPointId === main.id);

        const nodeId = textToNodeId(anyIdToText({ assemblyId: core.id, id: main.id }));
        const details = getMethodDetails(tables, nodeId);

        // what a details view is, whatever else changes: the method itself, its chain of declaring types with the
        // namespace and assembly, and the decompiled text its identifiers are marked up in
        assert(details.label.label === "Main");
        assert(details.label.nodeId === nodeId);
        assert(details.label.type === NodeType.Method);
        assert(details.ancestors.map((ancestor) => ancestor.label).join(".") === "Program.Core.Core");
        assert(details.ancestors.map((ancestor) => ancestor.type).join("-") === "t-n-a");
        assert(details.asText.length != 0);
        assert(Array.isArray(details.textIds));

        const filename = "details-Core.Program.Main.txt";
        printTestLines(outputViewState.file, filename, [stringify(details)]);
        checkSnapshots(outputViewState.file, [filename]);
      });
    });
  });
});
