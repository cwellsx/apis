import { NodeType } from "backend-ui";
import { type TextSpan } from "../../electron-app/src/renderer/details/textToSpans";
import { wrapSpans } from "../../electron-app/src/renderer/details/wrapSpans";

// the wrap is a fixed width applied to the spans: every line is at most that wide, a break drops the whitespace
// it was made at, and a continuation line is indented one tab further than the line it was split from
test("keeps a line which fits as it is", () => {
  expect(wrapSpans([{ text: "abc" }], 10)).toEqual([{ text: "abc" }]);
});

test("breaks a line before a word which would not fit, dropping the whitespace", () => {
  expect(wrapSpans([{ text: "one two three" }], 7)).toEqual([
    { text: "one" },
    { text: " " },
    { text: "two" },
    { text: "\n" },
    { text: "\t" },
    { text: "three" },
  ]);
});

test("indents a continuation one tab further than the line it was split from", () => {
  expect(wrapSpans([{ text: "\tfoo bar" }], 8)).toEqual([
    { text: "\t" },
    { text: "foo" },
    { text: "\n" },
    { text: "\t\t" },
    { text: "bar" },
  ]);
});

// a marked run which is broken across lines keeps the node it names on every piece, so the colour and the click
// which will come survive the wrap
test("a marked run split after its punctuation keeps the node on every piece", () => {
  expect(wrapSpans([{ text: "x " }, { text: "SelfTest.Run()", nodeId: "0|2", type: NodeType.Type }], 11)).toEqual([
    { text: "x" },
    { text: "\n" },
    { text: "\t" },
    { text: "SelfTest.", nodeId: "0|2", type: "t" },
    { text: "\n" },
    { text: "\t" },
    { text: "Run()", nodeId: "0|2", type: "t" },
  ]);
});

test("keeps a marked run whole, with its node, when the line fits", () => {
  expect(
    wrapSpans([{ text: "call " }, { text: "Foo", nodeId: "0|2", type: NodeType.Type }, { text: "()" }], 20)
  ).toEqual([{ text: "call" }, { text: " " }, { text: "Foo", nodeId: "0|2", type: "t" }, { text: "()" }]);
});

test("keeps the spaces which fit, and drops the ones a line ends with", () => {
  expect(wrapSpans([{ text: "a  b \n" }], 10)).toEqual([{ text: "a" }, { text: "  " }, { text: "b" }, { text: "\n" }]);
});

test("a line which is only whitespace stays an empty line", () => {
  expect(wrapSpans([{ text: "\t\t\nx" }], 10)).toEqual([{ text: "\n" }, { text: "x" }]);
});

test("reads a \\r\\n pair as one line break", () => {
  expect(wrapSpans([{ text: "a\r\nb" }], 10)).toEqual([{ text: "a" }, { text: "\n" }, { text: "b" }]);
});

test("a width which is not positive leaves the text alone", () => {
  const spans: TextSpan[] = [{ text: "abc" }];
  expect(wrapSpans(spans, 0)).toBe(spans);
});
