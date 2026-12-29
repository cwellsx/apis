import { NodeType, textToNodeId, type AnyNodeType, type TextId } from "backend-ui";
import { textToSpans } from "../../electron-app/src/renderer/details/textToSpans";

// one marked run: a range into the text, naming a node -- the nodeId is any text, since only the round-trip through
// nodeIdToText is what the function does with it -- and, for a type or a method, the kind which colours it
const id = (start: number, end: number, type?: AnyNodeType): TextId => ({
  start,
  end,
  nodeId: textToNodeId(`0|${start}`),
  type,
});

test("a text with no ids is one plain run", () => {
  expect(textToSpans("abc", [])).toEqual([{ text: "abc" }]);
});

// a marked run carries what the pane will draw on it: the node it names, and the kind which colours it
test("a marked run is its own span, carrying the node it names", () => {
  expect(textToSpans("abCDef", [id(2, 4, NodeType.Method)])).toEqual([
    { text: "ab" },
    { text: "CD", nodeId: "0|2", type: "m" },
    { text: "ef" },
  ]);
});

// the runs always join back up to the very text the offsets were counted over
test("the runs join up to the original text", () => {
  const text = "a bb ccc dddd";
  const ids = [id(2, 4), id(6, 9, NodeType.Type), id(10, 14, NodeType.Method)];
  expect(
    textToSpans(text, ids)
      .map((span) => span.text)
      .join("")
  ).toBe(text);
});

// the ids are read in position order, however the backend sent them
test("the ids are read in position order, not the order given", () => {
  expect(textToSpans("abcdef", [id(4, 6), id(1, 3)])).toEqual([
    { text: "a" },
    { text: "bc", nodeId: "0|1" },
    { text: "d" },
    { text: "ef", nodeId: "0|4" },
  ]);
});

// an id which falls wholly inside an earlier one has nothing left to draw: the earlier one drew it
test("an id wholly inside an earlier one is dropped", () => {
  expect(textToSpans("abcdef", [id(1, 5), id(2, 4, NodeType.Method)])).toEqual([
    { text: "a" },
    { text: "bcde", nodeId: "0|1" },
    { text: "f" },
  ]);
});

// the first and last runs of the text are plain like every other: an id at an edge still marks just its own text
test("an id at the start or the end still marks just its own run", () => {
  expect(textToSpans("abc", [id(0, 2), id(2, 3, NodeType.Type)])).toEqual([
    { text: "ab", nodeId: "0|0" },
    { text: "c", nodeId: "0|2", type: "t" },
  ]);
});
