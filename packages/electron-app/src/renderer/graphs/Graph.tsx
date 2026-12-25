import { EdgePopups, NodeId, NodePopups, textToNodeId } from "backend-ui";
import * as React from "react";
import { GraphElement, toGraphElement } from "./graphElement";
import { HoveredPopup, Popup } from "./Popup";
import { log } from "../log";
import { OnGraphEvent } from "../onEvent";
import { useKeyboard } from "../useKeyboard";
import { OnWheel } from "../useZoomPercent";

type GraphProps = {
  svg: string;
  edgePopups?: EdgePopups;
  nodePopups?: NodePopups;
  zoomPercent: number;
  onWheelZoomPercent: OnWheel;
  onGraphEvent: OnGraphEvent;
};

// how far the popup is kept from the cursor or from the node it is anchored to, so that it sits under neither
const popupOffset = 12;

export const Graph: React.FunctionComponent<GraphProps> = (props: GraphProps) => {
  const divRef = React.useRef<HTMLDivElement>(null);
  const popupRef = React.useRef<HTMLDivElement>(null);
  const zoomPercent = props.zoomPercent;
  const keyboard = useKeyboard();
  const isFrozen = keyboard.shiftKey || keyboard.ctrlKey;
  const [hovered, setHovered] = React.useState<HoveredPopup | undefined>(undefined);
  // the element a node popup is anchored to. Its rectangle is what positions the popup, and it is read after the popup
  // renders rather than when the mouse moves, because the popup's own size is what says where it fits
  const nodeElementRef = React.useRef<Element | null>(null);

  React.useEffect(() => {
    const svg = divRef.current?.querySelector("svg");

    if (svg) {
      // Remember the SVG's original (100%) width/height once, so repeated
      // zoom changes scale from the original size instead of compounding.
      if (!svg.dataset.originalWidth) {
        svg.dataset.originalWidth = svg.getAttribute("width") ?? "";
      }
      if (!svg.dataset.originalHeight) {
        svg.dataset.originalHeight = svg.getAttribute("height") ?? "";
      }

      const scale = zoomPercent / 100;

      const setScaled = (attr: "width" | "height", original: string | undefined) => {
        if (!original) return;
        const value = Number.parseFloat(original);
        if (Number.isNaN(value)) return;
        // Keep the unit (e.g. "pt", "px") that Graphviz emitted.
        const unit = original.replace(/^[\d.]+/, "");
        svg.setAttribute(attr, `${value * scale}${unit}`);
      };

      setScaled("width", svg.dataset.originalWidth);
      setScaled("height", svg.dataset.originalHeight);
    }
  }, [zoomPercent, props.svg]);

  // while a modifier key is held the graph container gets a class, which the CSS uses for cursors
  const keyboardClassName = keyboard.shiftKey
    ? keyboard.ctrlKey
      ? "shiftKey ctrlKey"
      : "shiftKey"
    : keyboard.ctrlKey
      ? "ctrlKey"
      : undefined;

  // A node which can be opened or closed carries the "collapsible" class whether it is closed -- emitted as a
  // node -- or open -- emitted as a cluster; a leaf which has details carries the "leaf" class. Both are
  // clickable, and the injected style colours them so: a collapsible node green and a leaf blue. An assembly
  // reference -- a leaf which is an assembly, with no details -- carries the "assem-ref" class instead, and an
  // edge carries neither of the node classes, so clicking them sends nothing at all.
  const getClickableNodeId = (graphElement: GraphElement): NodeId | undefined =>
    graphElement.classNames.includes("collapsible") || graphElement.classNames.includes("leaf")
      ? textToNodeId(graphElement.id)
      : undefined;

  const onClick = (e: React.MouseEvent) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    // the innermost element with an id, so that a node inside an open node is the one which is clicked
    const element = target.closest("[id]");
    const graphElement = element ? toGraphElement(element) : undefined;
    if (!graphElement) return;

    const nodeId = getClickableNodeId(graphElement);
    if (!nodeId) return;

    log("clicked", { id: graphElement.id, graphClass: graphElement.graphClass });

    props.onGraphEvent({
      id: nodeId,
      event: {
        altKey: e.altKey,
        button: e.button,
        buttons: e.buttons,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
      },
    });
  };

  // An edge which has no entry in edgePopups is one whose bundle is not known, so it shows no popup at all; an entry whose
  // labels are empty is different, since the header still shows the edge's own two nodes
  const findHoveredEdge = (graphElement: GraphElement): HoveredPopup | undefined => {
    if (graphElement.graphClass !== "edge") return undefined;

    const info = props.edgePopups?.get(graphElement.id);
    return info ? { kind: "edge", id: graphElement.id, info } : undefined;
  };

  // A node which can be opened or closed is emitted as a cluster while it is open, so both of GraphViz's classes are a
  // node, and both carry the node's id. No entry means no popup, which is what every node of the references view and of
  // the custom view has, since only the calls view has node popups.
  const findHoveredNode = (graphElement: GraphElement): HoveredPopup | undefined => {
    if (graphElement.graphClass !== "node" && graphElement.graphClass !== "cluster") return undefined;

    const info = props.nodePopups?.get(graphElement.id);
    return info ? { kind: "node", id: graphElement.id, info } : undefined;
  };

  const setPopupPosition = (clientX: number, clientY: number) => {
    const popup = popupRef.current;
    // the popup is positioned by writing transform, so that following the mouse doesn't re-render
    if (popup) popup.style.transform = `translate(${clientX + popupOffset}px, ${clientY + popupOffset}px)`;
  };

  // A node has a rectangle, so its popup is anchored beside it rather than under the cursor -- which also keeps it off
  // the node it describes. It is placed after it renders, since its own size is what says whether it fits to the right of
  // the node or has to go to the left, and whether it fits below the top of the window; a layout effect places it before
  // it is painted. An edge has no such rectangle -- its path spans the graph -- so its popup follows the cursor instead.
  React.useLayoutEffect(() => {
    const element = nodeElementRef.current;
    const popup = popupRef.current;
    if (hovered?.kind !== "node" || !element || !popup) return;

    const node = element.getBoundingClientRect();
    const size = popup.getBoundingClientRect();
    const fitsRight = node.right + popupOffset + size.width <= window.innerWidth;
    const left = fitsRight ? node.right + popupOffset : node.left - popupOffset - size.width;
    const top = Math.max(popupOffset, Math.min(node.top, window.innerHeight - size.height - popupOffset));

    popup.style.transform = `translate(${left}px, ${top}px)`;
    // the zoom changes the node's rectangle without the mouse moving, so the popup is placed again when it changes
  }, [hovered, zoomPercent]);

  const onMouseMove = (e: React.MouseEvent) => {
    // while a modifier key is held an existing popup is frozen: it neither moves nor changes, so that
    // the mouse can travel from the element to the popup itself
    if (isFrozen && hovered) return;

    const element = e.target instanceof Element ? e.target.closest("[id]") : null;
    const graphElement = element ? toGraphElement(element) : undefined;

    // an edge is the thinner target of the two, and easy to miss, so it is the one a popup is shown for when the mouse is
    // over both -- which is what happens wherever an edge crosses a node
    const next = graphElement ? (findHoveredEdge(graphElement) ?? findHoveredNode(graphElement)) : undefined;

    // an edge popup follows the cursor, so it is positioned on every move, whether or not it changed
    if (next?.kind === "edge") setPopupPosition(e.clientX, e.clientY);

    // the popup changes only when what is under the mouse changes, so moving within one node does not re-render it
    if (next?.kind === hovered?.kind && next?.id === hovered?.id) return;

    nodeElementRef.current = next?.kind === "node" ? element : null;
    setHovered(next);
  };

  const onMouseLeave = () => {
    // a frozen popup outlives the mouse leaving the graph, otherwise it could never be reached
    if (!isFrozen) setHovered(undefined);
  };

  return (
    <>
      <div
        className={keyboardClassName}
        onWheel={props.onWheelZoomPercent}
        ref={divRef}
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
        dangerouslySetInnerHTML={{ __html: props.svg }}
        onClick={onClick}
      ></div>
      <div className="zoom bottom">{`${props.zoomPercent}%`}</div>
      <Popup divRef={popupRef} hovered={hovered} />
    </>
  );
};
