import { render } from "@testing-library/react";
import { NodeType, textToNodeId, type DetailsView } from "backend-ui";
import * as React from "react";
import { Details } from "../../electron-app/src/renderer/details";

// the ancestors the backend sends closest-first, as getMethodDetails builds them: the type which declares the
// method, then that type's namespace, then its assembly
const view: DetailsView = {
  label: { label: "Main", nodeId: textToNodeId("9830401|100663305"), type: NodeType.Method },
  ancestors: [
    { label: "Program", nodeId: textToNodeId("9830401|33554437"), type: NodeType.Type },
    { label: "Core", nodeId: textToNodeId("9830401|1090519041"), type: NodeType.Namespace },
    { label: "Core", nodeId: textToNodeId("9830401|1073741825"), type: NodeType.Assembly },
  ],
  asText: "using System;\n\nprivate static int Main(string[] args)\n{\n\treturn 0;\n}",
};

// the ancestors end with the assembly, so LIFO draws the chain from the outside in, and the leaf itself last
test("shows the leaf's full chain of labels, each on a line of its own", () => {
  const { container } = render(<Details view={view} />);
  const labels = [...container.querySelectorAll(".labels .label-row-text")].map((it) => it.textContent);
  expect(labels).toEqual(["Core", "Core", "Program", "Main"]);
});

// the icon is the only thing which says what kind of thing a label is, so each row carries its node type's, as a
// popup's rows do
test("shows each label with the icon of its node type", () => {
  const { container } = render(<Details view={view} />);
  const rows = [...container.querySelectorAll(".labels .label-row")];
  expect(rows.map((row) => row.querySelector("svg")?.getAttribute("aria-label"))).toEqual([
    "Assembly",
    "Namespace",
    "Type",
    "Method",
  ]);
});

test("shows the decompiled text as code, keeping its whitespace", () => {
  const { container } = render(<Details view={view} />);
  const code = container.querySelector(".asText") as HTMLPreElement;
  // the code face is the document's one code face, and the text is untouched: the identifier offsets in textIds
  // are counted over the very text this pane shows
  expect(code.className).toContain("code");
  expect(code.textContent).toBe(view.asText);
});

// a textId marks one identifier: the pane draws it as a span of its own which carries the node it names, so a
// click can report it later, and the kind which colours it
test("draws each marked identifier as its own span, carrying the node it names", () => {
  const marked: DetailsView = {
    ...view,
    asText: "a SelfTest.Run();\n",
    textIds: [
      { start: 2, end: 10, nodeId: textToNodeId("0|2"), type: NodeType.Type },
      { start: 11, end: 14, nodeId: textToNodeId("0|11"), type: NodeType.Method },
    ],
  };
  const { container } = render(<Details view={marked} />);
  const spans = [...container.querySelectorAll(".asText .textId")];
  expect(spans.map((span) => span.textContent)).toEqual(["SelfTest", "Run"]);
  expect(spans.map((span) => span.getAttribute("data-node-id"))).toEqual(["0|2", "0|11"]);
  expect(spans.map((span) => span.getAttribute("data-type"))).toEqual(["t", "m"]);
});
