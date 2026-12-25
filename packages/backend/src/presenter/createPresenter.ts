import { AppEvent, AppView, OpenDataSource, PresenterApi } from "../contracts-app";
import type { Node } from "../contracts-ui";
import { isClosed, isEdgeId } from "../contracts-ui";
import { renderImage } from "../image";
import { GraphNodes } from "../types";
import { SelectedView } from "./selectedView";

export const createPresenter = async (selectedView: SelectedView): Promise<OpenDataSource> => {
  let graphNodes: GraphNodes;

  // The two views which are not the graph, and which are sent only when they are asked for: the menu items, when
  // the menu has changed, and the options, when they have been edited and so have to be shown back.
  const showMenuItems = (): AppView => ({ type: "menuItems", payload: selectedView.getMenuItems() });
  const showOptions = (): AppView => ({ type: "options", payload: selectedView.options });

  const showViews = async (extraViews: AppView[]): Promise<AppView[]> => {
    graphNodes = selectedView.viewState.getGraphNodes();
    const image = await renderImage(graphNodes.imageData, selectedView.hasParentEdges);

    if (!(typeof image === "string")) {
      image.edgePopups = graphNodes.edgePopups;
      image.nodePopups = graphNodes.nodePopups;
    }

    const nodes: Node[] = graphNodes.imageData.roots;
    return [{ type: "nodes", payload: { nodes } }, { type: "image", payload: { image } }, ...extraViews];
  };

  const presenterApi: PresenterApi = async (events: AppEvent[]) => {
    const extraViews: AppView[] = [];

    for (const event of events) {
      switch (event.type) {
        case "graph": {
          // a graph event mostly mutates the view state
          // except a leaf has no view state so a leaf click returns the leaf's details without mutating the view state

          const { id /*, event*/ } = event.payload;
          if (isEdgeId(id)) {
            throw new Error("Edge details not yet implemented");
          }
          // else it's a node not an edge
          const node = graphNodes.getNode(id);
          if (graphNodes.leafType !== node.type) {
            // this is a group -- toggle expanded -- if it was closed then it's now expanded or vice versa
            selectedView.viewState.setNodeState(id, node.type, { isExpanded: isClosed(node) }, graphNodes);
            break;
          }
          // else this is a leaf: its click asks for the node's details, which the selected view reads from its own
          // store rather than from the view state; a details view is the whole answer, so the graph is not re-rendered
          return [{ type: "details", payload: selectedView.getDetails(id) }];
        }

        case "filter":
          event.payload.forEach((newNodeState) => {
            const { id, nodeType, nodeState } = newNodeState;
            selectedView.viewState.setNodeState(id, nodeType, nodeState, graphNodes);
          });
          break;

        case "menuItem":
          if (selectedView.onMenuItem(event.payload.menuItemId)) extraViews.push(showMenuItems());
          break;

        case "options":
          selectedView.options = event.payload;
          extraViews.push(showOptions());
          break;
      }
    }

    const result = await showViews(extraViews);
    return result;
  };

  // the start-up sends the menu, and the options so that the panel can show them
  const views = await showViews([showMenuItems(), showOptions()]);
  return { presenterApi, views, close: selectedView.close };
};
