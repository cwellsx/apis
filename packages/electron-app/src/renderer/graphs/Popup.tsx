import { EdgeInfo, NodeInfo } from "backend-ui";
import * as React from "react";
import { EdgePopupContent } from "./EdgePopup";
import { NodePopupContent } from "./NodePopup";
import "./Popup.css";

// What the popup is showing, and the id of the element it was found by. The kind and the id are what tell Graph that the
// mouse has moved to a different edge or node: the content is replaced rather than updated, so it is the two of them and
// not the content itself which are compared.
export type HoveredPopup = { kind: "edge"; id: string; info: EdgeInfo } | { kind: "node"; id: string; info: NodeInfo };

type PopupProps = { divRef: React.Ref<HTMLDivElement>; hovered: HoveredPopup | undefined };

const popupClass = (hovered: HoveredPopup | undefined): string =>
  ["popup", hovered && `${hovered.kind}-popup`].filter(Boolean).join(" ");

// The popup is never unmounted: it is hidden with display instead, so that its ref is always valid and Graph can position
// it imperatively on every mouse move (writing transform, without re-rendering). One box serves both kinds, because only
// one popup is ever shown at a time and the kind changes only the class: the content after it is all that differs.
export const Popup: React.FunctionComponent<PopupProps> = (props: PopupProps) => {
  const hovered = props.hovered;
  return (
    <div className={popupClass(hovered)} ref={props.divRef} style={{ display: hovered ? "block" : "none" }}>
      {hovered?.kind === "edge" && <EdgePopupContent info={hovered.info} />}
      {hovered?.kind === "node" && <NodePopupContent info={hovered.info} />}
    </div>
  );
};
