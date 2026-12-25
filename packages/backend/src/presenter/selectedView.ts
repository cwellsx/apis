import { MenuItem } from "../contracts-app";
import type { AnyOptions } from "../contracts-config";
import type { DetailsView, NodeId } from "../contracts-ui";
import { ViewState } from "../types";

export type SelectedView = {
  viewState: ViewState;
  // the options of the view which is selected: the dotnet view's, or the custom view's, read and written through
  options: AnyOptions;
  getMenuItems: () => MenuItem[];
  // the details of one of the view's nodes, read from the store rather than from the view state: the method the
  // presenter calls when a leaf is clicked, and sends back as a `details` view of its own
  getDetails: (nodeId: NodeId) => DetailsView;
  // return code true means to refresh the menu items
  onMenuItem: (menuItemId: string) => boolean;
  hasParentEdges: boolean;
  // release the store behind this view; the view must not be used afterwards
  close: () => void;
};
