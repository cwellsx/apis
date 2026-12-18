import { Label, NodeCallRow, NodeInfo, nodeIdToText } from "backend-ui";
import * as React from "react";
import { toNodeIcon } from "../nodeIcon";
import { arrowLeft, arrowRight } from "./arrows";
import "./NodePopup.css";

type NodePopupProps = { info: NodeInfo };

// A column shows at most this many rows, then says how many it left out: a namespace or a generated type can hold
// hundreds of children, which is unreadable, and the popup would run off the window
const rowCap = 20;

const moreRows = (count: number): number => Math.max(0, count - rowCap);

// the number of rows the node stands for: its children, which is what opening it would reveal, or the calls of a leaf,
// which has no children to count
const toCount = (info: NodeInfo): number => (info.children.length > 0 ? info.children.length : info.calls.length);

// one child: its type's icon, then its name. The name is a box of its own so that a long one can be ellipsized, and the
// icon is in a box of its own so that it is inline content, which is what gives it a text baseline to be aligned by
const childRow = (child: Label): React.ReactNode => (
  <div className="node-popup-child" key={nodeIdToText(child.nodeId)}>
    <span className="node-popup-icon">{toNodeIcon(child.type)}</span>
    <div className="node-popup-label">{child.label}</div>
  </div>
);

// One call: the arrow which says which way it points, the remote end's name, then its icon, which is last as an edge
// popup's destination icon is. A call in both directions is two rows, and the arrow is on every row because it is the
// only thing which says which way each one points.
const callRow = (call: NodeCallRow): React.ReactNode => (
  <div className="node-popup-call" key={`${call.direction}:${nodeIdToText(call.nodeId)}`}>
    <div className="node-popup-arrow">{call.direction === "right" ? arrowRight : arrowLeft}</div>
    <div className="node-popup-label">{call.label}</div>
    <span className="node-popup-icon">{toNodeIcon(call.type)}</span>
  </div>
);

type ColumnProps = { className: string; rows: React.ReactNode[] };

// one column of the popup: its rows, then a row for the ones the cap left out
const Column: React.FunctionComponent<ColumnProps> = (props: ColumnProps) => {
  const more = moreRows(props.rows.length);
  return (
    <div className={props.className}>
      {props.rows.slice(0, rowCap)}
      {more > 0 && <div className="node-popup-more">{`+ ${more} more of ${props.rows.length}`}</div>}
    </div>
  );
};

// The rows of a node popup: the node itself as the header, then what is inside it -- its children -- beside the calls
// which touch it. The two are separate columns rather than one table, because their rows have nothing to do with each
// other and either may be absent: a leaf has calls and no children. A node with neither shows the header alone.
export const NodePopupContent: React.FunctionComponent<NodePopupProps> = (props: NodePopupProps) => {
  const info = props.info;
  const count = toCount(info);
  return (
    <>
      <div className="popup-header node-popup-header">
        <span className="node-popup-icon">{toNodeIcon(info.node.type)}</span>
        <div className="node-popup-label">{info.node.label}</div>
        {count > 0 && <div className="node-popup-count">{count}</div>}
      </div>
      {(info.children.length > 0 || info.calls.length > 0) && (
        <div className="node-popup-columns">
          {info.children.length > 0 && <Column className="node-popup-children" rows={info.children.map(childRow)} />}
          {info.calls.length > 0 && <Column className="node-popup-calls" rows={info.calls.map(callRow)} />}
        </div>
      )}
    </>
  );
};
