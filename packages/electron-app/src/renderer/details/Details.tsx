import { nodeIdToText, type DetailsView } from "backend-ui";
import * as React from "react";
import { LabelRow } from "../elements";
import { textToSpans } from "./textToSpans";
import { wrapSpans } from "./wrapSpans";
import "./Details.scss";

// The details of one leaf, in the right-hand column of the layout: the chain of labels which contain the leaf,
// read outward -- the assembly first and the leaf last -- and the text the backend decompiled for it. The text's
// identifiers are marked up in textIds, so each one is drawn as a span which carries the node it names -- where
// a click can find it later -- and is coloured by its kind for now
type DetailsProps = { view: DetailsView };

// the probe below is this many characters of the code face, and its width over that is a character's width
const probeLength = 32;

export const Details: React.FunctionComponent<DetailsProps> = (props: DetailsProps) => {
  const { view } = props;

  // the ancestors arrive closest-first, so reversing makes the column read from the outside in, and the leaf last
  const labels = [...view.ancestors].reverse().concat(view.label);

  // the text, cut where the backend marked an identifier: a plain run stays as text, a marked run is a span
  const spans = textToSpans(view.asText, view.textIds ?? []);

  // The width in characters of the code area: the pane's width over the width of a character of its own code
  // face, so a wrapped line of `width` characters fills the pane. Nothing measures before the pane is laid out,
  // so the text is shown unwrapped until it is.
  const codeRef = React.useRef<HTMLPreElement>(null);
  const probeRef = React.useRef<HTMLSpanElement>(null);
  const [width, setWidth] = React.useState<number | undefined>(undefined);
  React.useLayoutEffect(() => {
    const measure = (): void => {
      const code = codeRef.current;
      const probe = probeRef.current;
      if (code === null || probe === null) return;
      const charWidth = probe.getBoundingClientRect().width / probeLength;
      if (!(charWidth > 0)) return;
      setWidth(Math.max(1, Math.floor(code.clientWidth / charWidth)));
    };
    measure();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measure);
      if (codeRef.current !== null) observer.observe(codeRef.current);
      return () => observer.disconnect();
    }
  }, []);

  // the same spans, re-flowed to lines which fit the pane: the display text is not the text the offsets were
  // counted over, so the raw asText is never touched and the identifiers keep their nodes
  const wrapped = width !== undefined && width > 0 ? wrapSpans(spans, width) : spans;

  return (
    <div id="details">
      <div className="labels">
        {labels.map((label) => (
          <LabelRow key={nodeIdToText(label.nodeId)} label={label} />
        ))}
      </div>
      <pre ref={codeRef} className="code asText">
        {wrapped.map((span, index) =>
          span.nodeId === undefined ? (
            span.text
          ) : (
            <span key={index} className="textId" data-node-id={span.nodeId} data-type={span.type}>
              {span.text}
            </span>
          )
        )}
      </pre>
      <span ref={probeRef} className="code measure" aria-hidden="true">
        {"0".repeat(probeLength)}
      </span>
    </div>
  );
};
