import { nodeIdToText, type DetailsView } from "backend-ui";
import * as React from "react";
import { LabelRow } from "../elements";
import "./Details.scss";

// The details of one leaf, in the right-hand column of the layout: the chain of labels which contain the leaf,
// read outward -- the assembly first and the leaf last -- and the text the backend decompiled for it. The text's
// identifiers are marked up in textIds, which the pane will draw next; for now the code is shown as it is
type DetailsProps = { view: DetailsView };

export const Details: React.FunctionComponent<DetailsProps> = (props: DetailsProps) => {
  const { view } = props;

  // the ancestors arrive closest-first, so reversing makes the column read from the outside in, and the leaf last
  const labels = [...view.ancestors].reverse().concat(view.label);

  return (
    <div id="details">
      <div className="labels">
        {labels.map((label) => (
          <LabelRow key={nodeIdToText(label.nodeId)} label={label} />
        ))}
      </div>
      <pre className="code asText">{view.asText}</pre>
    </div>
  );
};
