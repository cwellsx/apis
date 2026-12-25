import { fireEvent, render, within } from "@testing-library/react";
import {
  AnyNodeType,
  EdgeInfo,
  EdgePopups,
  GraphEvent,
  Label,
  Node,
  NodeInfo,
  NodePopups,
  NodeType,
  textToNodeId,
} from "backend-ui";
import * as React from "react";
import { Graph } from "../../electron-app/src/renderer/graphs";

// a stand-in for what GraphViz plus insertSvgMap produce: an id and a class on each <g>, where an
// edge id is its two node ids joined by ||
const svg = `
  <svg width="100pt" height="50pt" viewBox="0 0 100 50">
    <g id="1073741825" class="node collapsible"><polygon points="0,0 10,0 10,10 0,10"/></g>
    <g id="1073741828" class="node leaf"><polygon points="90,40 100,40 100,50 90,50"/></g>
    <g id="999" class="cluster collapsible">
      <polygon points="20,20 30,20 30,30 20,30"/>
      <g id="1000" class="node collapsible"><polygon points="22,22 28,22 28,28 22,28"/></g>
    </g>
    <g id="2000" class="node leaf"><polygon points="60,0 70,0 70,10 60,10"/></g>
    <g id="1073741825||1073741828" class="edge">
      <polygon class="hit-edge" points="10,10 90,40 89,41 11,11" data-from-id="1073741825||1073741828"/>
      <path d="M10,10 L90,40"/>
    </g>
    <g id="1073741828||1073741825" class="edge">
      <polygon class="hit-edge" points="90,40 10,10 11,11 89,41" data-from-id="1073741828||1073741825"/>
      <path d="M90,40 L10,10"/>
    </g>
    <g id="1073741825||1073741829" class="edge">
      <polygon class="hit-edge" points="10,10 40,30 41,29 11,11" data-from-id="1073741825||1073741829"/>
      <path d="M10,10 L40,30"/>
    </g>
  </svg>`;

const edgeId = "1073741825||1073741828";
const nodeId = "1073741825";
// a node which can be opened or closed: emitted as a node while closed and as a cluster while open
const clusterId = "999";
const insideClusterId = "1000";
// a leaf: a node which cannot be opened, so clicking it is sent rather than toggled
const leafNodeId = "1073741828";
// this edge is not in edgePopups, i.e. its bundle is unknown
const noDataEdgeId = "1073741828||1073741825";
// this edge's entry has no pairs, as an edge to a method has: nothing is one level below a method
const emptyEdgeId = "1073741825||1073741829";
// a node whose popup holds more rows than one column shows
const bigNodeId = "2000";

// a node of the kind which one end of an edge can be
const makeNode = (label: string, nodeId: string, type: AnyNodeType): Node => ({
  label,
  nodeId: textToNodeId(nodeId),
  parent: null,
  type,
  isVisible: true,
  collapsible: "none",
});

// the labels are one level below the edge's own nodes: namespaces inside the two assemblies
const edgePopups: EdgePopups = new Map<string, EdgeInfo>([
  [
    edgeId,
    {
      nodes: {
        client: makeNode("Core", nodeId, NodeType.Assembly),
        server: makeNode("Mono.Cecil", "1073741828", NodeType.Assembly),
      },
      labels: [
        {
          client: { label: "Core.Cecil", nodeId: textToNodeId("5385486336"), type: NodeType.Namespace },
          server: { label: "Mono.Cecil.Cil", nodeId: textToNodeId("5385486340"), type: NodeType.Namespace },
        },
      ],
    },
  ],
  [
    emptyEdgeId,
    {
      nodes: {
        client: makeNode("Core", nodeId, NodeType.Assembly),
        server: makeNode("LoadAssemblies", "1073741829", NodeType.Method),
      },
      labels: [],
    },
  ],
]);

const makeLabel = (label: string, nodeId: string, type: AnyNodeType): Label => ({
  label,
  nodeId: textToNodeId(nodeId),
  type,
});

// The child rows and call rows of a node popup, in the order the backend sorts them: children by type then name, calls by
// direction then type then name -- so a call pointing left, which the node is the server of, comes first
const nodePopups: NodePopups = new Map<string, NodeInfo>([
  [
    clusterId,
    {
      node: makeLabel("Core", clusterId, NodeType.Assembly),
      children: [makeLabel("LoadAssemblies", insideClusterId, NodeType.Method)],
      calls: [],
    },
  ],
  [
    insideClusterId,
    {
      node: makeLabel("LoadAssemblies", insideClusterId, NodeType.Method),
      children: [makeLabel("ReadFile", "3000", NodeType.Method)],
      calls: [
        { ...makeLabel("Core.Program", "3001", NodeType.Type), direction: "left" },
        { ...makeLabel("Mono.Cecil", "3002", NodeType.Assembly), direction: "right" },
      ],
    },
  ],
  [
    leafNodeId,
    {
      node: makeLabel("Mono.Cecil", leafNodeId, NodeType.Assembly),
      children: [],
      calls: [{ ...makeLabel("Core", nodeId, NodeType.Assembly), direction: "left" }],
    },
  ],
  [
    bigNodeId,
    {
      node: makeLabel("Core.Generated", bigNodeId, NodeType.Namespace),
      children: Array.from({ length: 25 }, (_, index) =>
        makeLabel(`Child${index + 1}`, `${4000 + index}`, NodeType.Type)
      ),
      calls: [],
    },
  ],
]);

const onGraphEvent = vi.fn();

beforeEach(() => onGraphEvent.mockClear());

// the ids of the events the graph has sent to the backend
const sentIds = (): unknown[] => onGraphEvent.mock.calls.map((call) => (call[0] as GraphEvent).id);

const graph = (zoomPercent: number) => (
  <Graph
    svg={svg}
    edgePopups={edgePopups}
    nodePopups={nodePopups}
    zoomPercent={zoomPercent}
    onWheelZoomPercent={vi.fn()}
    onGraphEvent={onGraphEvent}
  />
);

const renderGraph = (zoomPercent = 100) => {
  const result = render(graph(zoomPercent));
  const edge = result.container.querySelector(`[id="${edgeId}"]`) as SVGElement;
  const noDataEdge = result.container.querySelector(`[id="${noDataEdgeId}"]`) as SVGElement;
  const emptyEdge = result.container.querySelector(`[id="${emptyEdgeId}"]`) as SVGElement;
  const node = result.container.querySelector(`[id="${nodeId}"]`) as SVGElement;
  const leaf = result.container.querySelector(`[id="${leafNodeId}"]`) as SVGElement;
  const cluster = result.container.querySelector(`[id="${clusterId}"]`) as SVGElement;
  const insideCluster = result.container.querySelector(`[id="${insideClusterId}"]`) as SVGElement;
  const bigNode = result.container.querySelector(`[id="${bigNodeId}"]`) as SVGElement;
  // one box serves both popups, so the kind is a class on it rather than a different element
  const popup = result.container.querySelector(".popup") as HTMLDivElement;
  return { ...result, edge, noDataEdge, emptyEdge, node, leaf, cluster, insideCluster, bigNode, popup };
};

test("shows each pair of the hovered edge's bundle as source, arrow and destination", () => {
  const { edge, popup } = renderGraph();
  expect(popup.style.display).toBe("none");

  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });
  expect(popup.style.display).toBe("block");

  // the first row is the header, so this is the first row of the bundle itself
  const row = popup.querySelector(".edge-popup-row:not(.edge-popup-header)") as HTMLDivElement;
  expect(row.children).toHaveLength(3);
  expect(row.children[0].textContent).toBe("Core.Cecil");
  // the arrow is an icon rather than a text glyph, so it says what it stands for in its label
  expect(row.children[1].querySelector("svg")?.getAttribute("aria-label")).toBe("calls");
  expect(row.children[2].textContent).toBe("Mono.Cecil.Cil");
});

test("shows the edge's own two nodes as a header, each named with its type's icon", () => {
  const { edge, popup } = renderGraph();
  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });

  const header = popup.firstElementChild as HTMLDivElement;
  expect(header.className).toContain("edge-popup-header");
  expect(header.children).toHaveLength(3);

  // the client's icon comes before its label, and the server's icon after its label. Each icon names the
  // kind of node it stands for, which the label on its own doesn't say
  const source = header.children[0] as HTMLElement;
  const destination = header.children[2] as HTMLElement;
  // the node's own icon, taken by position: the cells hold the corner annotation as well, which is a different icon
  const sourceIcon = source.firstElementChild as SVGElement;
  const destinationIcon = destination.lastElementChild as SVGElement;
  expect(sourceIcon.tagName.toLowerCase()).toBe("svg");
  expect(sourceIcon.getAttribute("aria-label")).toBe("Assembly");
  expect(within(source).getByText("Core")).toBeTruthy();
  expect(header.children[1].querySelector("svg")?.getAttribute("aria-label")).toBe("calls");
  expect(within(destination).getByText("Mono.Cecil")).toBeTruthy();
  expect(destinationIcon.tagName.toLowerCase()).toBe("svg");
  expect(destinationIcon.getAttribute("aria-label")).toBe("Assembly");

  // the corners are the other kind of icon in a cell: each says what kind most of its column's labels are, which here
  // are the pair's namespaces rather than the header's assemblies
  expect(source.querySelector(".edge-popup-corner svg")?.getAttribute("aria-label")).toBe("Namespace");
  expect(destination.querySelector(".edge-popup-corner svg")?.getAttribute("aria-label")).toBe("Namespace");

  // the pairs below the header are labels and the arrow, and this pair's kinds are the ones the corner shows, so the row
  // has no icons of its own: the arrow is its only svg
  const row = popup.querySelector(".edge-popup-row:not(.edge-popup-header)") as HTMLDivElement;
  expect(row.querySelectorAll("svg")).toHaveLength(1);
  expect(row.querySelector(".edge-popup-source svg")).toBeNull();
  expect(row.querySelector(".edge-popup-destination svg")).toBeNull();
});

test("hides when a node is hovered, and shows nothing for an edge with no bundle", () => {
  const { edge, noDataEdge, node, popup } = renderGraph();

  // its bundle is unknown, so this edge has no popup
  fireEvent.mouseMove(noDataEdge, { clientX: 30, clientY: 40 });
  expect(popup.style.display).toBe("none");

  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });
  expect(popup.style.display).toBe("block");

  // this node has no entry in nodePopups, so hovering it hides the popup as an edge with no bundle does
  fireEvent.mouseMove(node, { clientX: 5, clientY: 5 });
  expect(popup.style.display).toBe("none");
});

test("shows a header and no pairs for an edge whose bundle is empty", () => {
  const { emptyEdge, popup } = renderGraph();

  fireEvent.mouseMove(emptyEdge, { clientX: 30, clientY: 40 });

  expect(popup.style.display).toBe("block");
  // the header is the only row: an edge to a method has nothing below it
  expect(popup.querySelectorAll(".edge-popup-row")).toHaveLength(1);
  const header = popup.firstElementChild as HTMLDivElement;
  expect(header.className).toContain("edge-popup-header");
  expect(within(header).getByText("LoadAssemblies")).toBeTruthy();
  const destination = header.children[2] as HTMLElement;
  expect(destination.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("Method");
});

test("follows the mouse", () => {
  const { edge, popup } = renderGraph();

  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });
  expect(popup.style.transform).toBe("translate(42px, 52px)"); // the mouse position plus popupOffset

  fireEvent.mouseMove(edge, { clientX: 31, clientY: 41 });
  expect(popup.style.transform).toBe("translate(43px, 53px)");
});

test("hides when the mouse leaves the graph", () => {
  const { edge, popup } = renderGraph();
  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });
  expect(popup.style.display).toBe("block");

  // React synthesises onMouseLeave from mouseout, so that is the event to dispatch
  fireEvent.mouseOut(edge, { relatedTarget: document.body });
  expect(popup.style.display).toBe("none");
});

test("neither moves nor hides while a modifier key is held", () => {
  const { edge, node, popup } = renderGraph();
  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });
  const transform = popup.style.transform;
  const text = popup.textContent;

  // useKeyboard listens on document, which is where a key press arrives
  fireEvent.keyDown(document, { key: "Shift", shiftKey: true });

  fireEvent.mouseMove(node, { clientX: 5, clientY: 5 });
  fireEvent.mouseOut(edge, { relatedTarget: document.body });
  expect(popup.style.display).toBe("block");
  expect(popup.textContent).toBe(text);
  expect(popup.style.transform).toBe(transform);

  // releasing the key lets the popup follow the mouse again
  fireEvent.keyUp(document, { key: "Shift" });
  fireEvent.mouseMove(edge, { clientX: 70, clientY: 20 });
  expect(popup.style.transform).toBe("translate(82px, 32px)");
});

test("keeps the position which was written imperatively when Graph re-renders", () => {
  const { edge, popup, rerender } = renderGraph();
  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });

  rerender(graph(110));

  expect(popup.style.display).toBe("block");
  expect(popup.style.transform).toBe("translate(42px, 52px)");
});

// a click on a node which can be opened or closed is sent to the backend, which toggles it
test("sends a click on a node as that node's id, whichever of its elements was clicked", () => {
  const { node } = renderGraph();

  fireEvent.click(node.firstElementChild as Element);

  expect(sentIds()).toEqual([textToNodeId(nodeId)]);
});

// an open node is emitted as a cluster rather than as a node, and clicking inside it hits the innermost
// element with an id: the node which was clicked, not the cluster around it
test("sends a click on an open node's cluster, and on a node inside it, as that node's id", () => {
  const { cluster, insideCluster } = renderGraph();

  fireEvent.click(cluster.firstElementChild as Element);
  fireEvent.click(insideCluster.firstElementChild as Element);

  expect(sentIds()).toEqual([textToNodeId(clusterId), textToNodeId(insideClusterId)]);
});

// a leaf has nothing to toggle, but it is a node, so its click is still sent to the backend; an edge is not a
// node and its click sends nothing
test("sends a click on a leaf as that node's id, and nothing when an edge is clicked", () => {
  const { leaf, edge } = renderGraph();

  fireEvent.click(leaf.firstElementChild as Element);
  fireEvent.click(edge.firstElementChild as Element);

  expect(sentIds()).toEqual([textToNodeId(leafNodeId)]);
});

// a node's popup is its children in one column and its calls in the other, and the arrow on a call is the only thing
// which says whether this node makes it or receives it
test("shows a node's children and its calls, each call with the direction it points", () => {
  const { insideCluster, popup } = renderGraph();

  fireEvent.mouseMove(insideCluster.firstElementChild as Element, { clientX: 30, clientY: 40 });

  expect(popup.style.display).toBe("block");
  expect(popup.className).toContain("node-popup");

  const header = popup.firstElementChild as HTMLDivElement;
  expect(header.className).toContain("node-popup-header");
  expect(within(header).getByText("LoadAssemblies")).toBeTruthy();
  // the node's own icon says what kind of thing it is, as the header icons of an edge popup do
  expect(header.querySelector("svg")?.getAttribute("aria-label")).toBe("Method");
  // and the count is what the popup stands for: this node's one child
  expect(header.querySelector(".node-popup-count")?.textContent).toBe("1");

  const children = popup.querySelector(".node-popup-children") as HTMLDivElement;
  expect(children.querySelectorAll(".node-popup-child")).toHaveLength(1);
  const child = children.firstElementChild as HTMLDivElement;
  expect(child.querySelector("svg")?.getAttribute("aria-label")).toBe("Method");
  expect(within(child).getByText("ReadFile")).toBeTruthy();

  const calls = popup.querySelector(".node-popup-calls") as HTMLDivElement;
  const rows = [...calls.querySelectorAll(".node-popup-call")];
  // the order is the backend's: a call this node is the server of points left, and comes first. The arrow is an icon
  // rather than a text glyph, so which way it points is what it is labelled with
  expect(rows.map((row) => row.querySelector(".node-popup-arrow svg")?.getAttribute("aria-label"))).toEqual([
    "called by",
    "calls",
  ]);
  expect(rows.map((row) => row.querySelector(".node-popup-label")?.textContent)).toEqual([
    "Core.Program",
    "Mono.Cecil",
  ]);
  // a call's icon comes after its name, as an edge popup's destination icon does. It is in a box of its own, which is
  // what makes it inline content rather than a grid item, so the icon is found inside that box
  expect(rows[1].lastElementChild?.querySelector("svg")?.getAttribute("aria-label")).toBe("Assembly");
});

test("shows a node's calls and no children when the node is a leaf", () => {
  const { leaf, popup } = renderGraph();

  fireEvent.mouseMove(leaf.firstElementChild as Element, { clientX: 30, clientY: 40 });

  // a leaf has nothing below it, so there is no children column at all rather than an empty one
  expect(popup.querySelector(".node-popup-children")).toBeNull();
  expect(popup.querySelectorAll(".node-popup-call")).toHaveLength(1);
  // and its count is its calls, which is all a leaf stands for
  expect(popup.querySelector(".node-popup-count")?.textContent).toBe("1");
});

// an open node is emitted as a cluster, and the popup is found from the innermost element with an id: the cluster's own
// box is one, and so is each node inside it
test("shows an open node's popup from its cluster, and the inner node's from the node itself", () => {
  const { cluster, insideCluster, popup } = renderGraph();

  fireEvent.mouseMove(cluster.firstElementChild as Element, { clientX: 30, clientY: 40 });
  expect(within(popup.firstElementChild as HTMLDivElement).getByText("Core")).toBeTruthy();

  fireEvent.mouseMove(insideCluster.firstElementChild as Element, { clientX: 30, clientY: 40 });
  expect(within(popup.firstElementChild as HTMLDivElement).getByText("LoadAssemblies")).toBeTruthy();
});

// one popup at a time: the node's replaces the edge's in the same box rather than being shown beside it
test("shows one popup at a time, whichever kind was hovered last", () => {
  const { edge, insideCluster, popup } = renderGraph();

  fireEvent.mouseMove(edge, { clientX: 30, clientY: 40 });
  expect(popup.className).toContain("edge-popup");

  fireEvent.mouseMove(insideCluster.firstElementChild as Element, { clientX: 3, clientY: 4 });
  expect(popup.className).toContain("node-popup");
  expect(popup.className).not.toContain("edge-popup");
  expect(popup.querySelector(".edge-popup-row")).toBeNull();
});

// A node popup is anchored to the node, so where the mouse is within the node says nothing about where the popup is.
// jsdom has no layout, so the node's rectangle is all zeros: what matters is that the position does not come from the
// mouse, which would be the mouse's position plus popupOffset
test("anchors a node's popup to the node rather than to the cursor", () => {
  const { insideCluster, popup } = renderGraph();

  fireEvent.mouseMove(insideCluster.firstElementChild as Element, { clientX: 30, clientY: 40 });
  expect(popup.style.transform).toBe("translate(12px, 12px)");

  fireEvent.mouseMove(insideCluster.firstElementChild as Element, { clientX: 70, clientY: 20 });
  expect(popup.style.transform).toBe("translate(12px, 12px)");
});

test("neither moves nor changes a node's popup while a modifier key is held", () => {
  const { insideCluster, leaf, popup } = renderGraph();

  fireEvent.mouseMove(insideCluster.firstElementChild as Element, { clientX: 30, clientY: 40 });
  const transform = popup.style.transform;
  const text = popup.textContent;

  fireEvent.keyDown(document, { key: "Shift", shiftKey: true });

  fireEvent.mouseMove(leaf.firstElementChild as Element, { clientX: 5, clientY: 5 });
  expect(popup.textContent).toBe(text);
  expect(popup.style.transform).toBe(transform);

  // releasing the key lets the hover be found again, and the leaf has a popup of its own
  fireEvent.keyUp(document, { key: "Shift" });
  fireEvent.mouseMove(leaf.firstElementChild as Element, { clientX: 5, clientY: 5 });
  expect(popup.querySelector(".node-popup-children")).toBeNull();
  expect(within(popup).getByText("Mono.Cecil")).toBeTruthy();
});

// a namespace or a generated type can hold hundreds of children, so a column shows the first of them and counts the rest
test("shows at most 20 rows of a column, then how many it left out", () => {
  const { bigNode, popup } = renderGraph();

  fireEvent.mouseMove(bigNode.firstElementChild as Element, { clientX: 30, clientY: 40 });

  expect(popup.querySelectorAll(".node-popup-child")).toHaveLength(20);
  expect(popup.querySelector(".node-popup-more")?.textContent).toBe("+ 5 more of 25");
});
