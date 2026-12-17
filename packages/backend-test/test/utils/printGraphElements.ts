import { DOMParser, Element } from "@xmldom/xmldom";
import { assert, compareOrdinal } from "sut/utils";

// The classes which make an element one of the graph's own. They are restated rather than imported from the renderer's
// `graphElement.ts`: this is the contract between the backend which writes the SVG and the front end which reads it, and a
// test of a contract should not take one of its two sides as read.
const graphClasses = ["node", "cluster", "edge"];

const getClassNames = (element: Element): string[] =>
  (element.getAttribute("class") ?? "").split(/\s+/).filter((name) => name.length > 0);

const hasClass = (element: Element, className: string): boolean => getClassNames(element).includes(className);

// What the renderer reads out of the SVG, and nothing else. Every gesture -- a click which opens or closes a node, the
// hover which shows a popup -- starts by finding the innermost element with an id and reading its classes, so those are
// what is pinned here: an id and a class per element, in id order so that the file does not move when the layout does.
// The markers beneath them are counted rather than listed, because a hit area and an arrow head carry neither an id nor a
// name: what matters is that there is one of each. Geometry is deliberately absent -- it changes whenever GraphViz moves a
// box -- and the pinned `.svg` of the same step holds it.
export const printGraphElements = (svg: string): string[] => {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const elements = Array.from(doc.getElementsByTagName("*"));

  const ofClass = (className: string): Element[] => elements.filter((element) => hasClass(element, className));
  const withId = elements.filter((element) => !!element.getAttribute("id"));
  const edges = ofClass("edge");
  const hitAreas = ofClass("hit-edge");

  // An edge is hovered and clicked through the hit area it was given, which is also the only polygon inserted after
  // GraphViz's own: an edge without one has no target, and an edge with two would have two
  assert(edges.length == hitAreas.length, `${edges.length} edges but ${hitAreas.length} hit areas`);
  edges.forEach((edge) =>
    assert(
      Array.from(edge.getElementsByTagName("polygon")).some((polygon) => hasClass(polygon, "hit-edge")),
      `the edge ${edge.getAttribute("id")} has no hit area`
    )
  );

  // The label is the only place the model's name reaches the SVG, and what a native tooltip would show
  withId
    .filter((element) => graphClasses.some((className) => hasClass(element, className)))
    .forEach((element) =>
      assert(!!element.getAttribute("aria-label"), `the element ${element.getAttribute("id")} has no label`)
    );

  const lines = withId
    .map((element) => `${element.getAttribute("id")} ${getClassNames(element).join(" ")}`)
    .sort(compareOrdinal);

  return [
    ...lines,
    "",
    `nodes ${ofClass("node").length}, clusters ${ofClass("cluster").length}, edges ${edges.length}`,
    `hit areas ${hitAreas.length}, arrow heads ${ofClass("arrow").length}`,
  ];
};
