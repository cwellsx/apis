import { MenuItem } from "../contracts-app";
import type { AnyOptions, CustomOptions } from "../contracts-config";
import { isDotnetOptions } from "../contracts-config";
import type { DetailsView, NodeId } from "../contracts-ui";
import { IdView } from "../id0";
import { SelectedView } from "../presenter";
import { SqlCustom } from "../sqlCustom";
import type { ViewState } from "../types";
import { assert } from "../utils";
import { createCustomViewState } from "../viewCustom";

export const createCustomSelectedView = (sqlTables: SqlCustom.Tables): SelectedView => {
  const initialView = (): SqlCustom.View => {
    const viewId = sqlTables.config.getViewId() ?? IdView.minViewId(sqlTables.views.selectAll().map((view) => view.id));
    const view = sqlTables.views.selectOne({ id: viewId });
    assert(!!view);
    return view;
  };

  const view = initialView();

  // the options are held here as the view state is, and not read again for every get
  let options: CustomOptions = sqlTables.getOptions();

  // Called again whenever the view state has to be rebuilt, which here is when the options change: the custom
  // view has no menu of views to select another view.id from.
  const createViewState = (): ViewState => createCustomViewState(sqlTables, view.id, options);

  let viewState = createViewState();

  const onReset = (): void => {
    viewState.resetNodeStates();
  };

  const onMenuItem = (menuItemId: string): boolean => {
    switch (menuItemId) {
      case "reset":
        onReset();
        break;
    }
    return false;
  };

  const getMenuItems = (): MenuItem[] => [{ type: "normal", label: "Reset", menuItemId: "reset" }];

  // the details of the node which was clicked, independent of the view state -- a custom leaf will answer with the
  // element's own details, read from the store; until then the view carries only the node's identity
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const getDetails = (nodeId: NodeId): DetailsView => {
    throw new Error("getDetails is not yet implemented");
  };

  // The store is released once, however often it is asked for: the app closes it when the source is replaced and again
  // when the window goes, and SQLite throws on a handle which is already closed
  let isClosed = false;
  const close = (): void => {
    if (isClosed) return;
    isClosed = true;
    sqlTables.close();
  };

  return {
    viewState,
    get options(): AnyOptions {
      return options;
    },
    set options(value: AnyOptions) {
      // the custom view has no options of its own yet, so the only value it can store is the empty one
      assert(!isDotnetOptions(value), "the custom view has no options yet");
      sqlTables.setOptions(value);
      // read back what was stored, then rebuild the view state, which is where the options are used
      options = sqlTables.getOptions();
      viewState = createViewState();
    },
    getMenuItems,
    getDetails,
    onMenuItem,
    hasParentEdges: true,
    close,
  };
};
