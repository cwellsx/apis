import type { Label } from "backend-ui";
import * as React from "react";
import { toNodeIcon } from "../nodeIcon";
import "./LabelRow.css";

// The row of one label with its node type's icon: the icon names the kind, which the label on its own doesn't say.
// Used wherever a single name is drawn with its kind -- a node popup's children, and the labels of the details pane.
// The two tracks of the grid let the name take the row's spare width, so a long one can be shortened.
type LabelRowProps = { label: Label };

export const LabelRow: React.FunctionComponent<LabelRowProps> = (props: LabelRowProps) => {
  const { label } = props;
  return (
    <div className="label-row">
      <span className="label-row-icon">{toNodeIcon(label.type)}</span>
      <div className="label-row-text">{label.label}</div>
    </div>
  );
};
