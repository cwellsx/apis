import { DataSource, MenuItem, PresenterApi } from "backend-app";
import { BrowserWindow } from "electron";

export type SetMenuItems = (menuItems: MenuItem[]) => void;

export type WindowContext = {
  presenterApi: PresenterApi;
  browserWindow: BrowserWindow;
  setMenuItems: SetMenuItems;
  // releases the store behind this window's source, which nothing can use once the window is gone; the window's own
  // lifetime is what calls it
  close: () => void;
};

// this function invokes openDataSource and binds the result to the WindowContext
export type BindDataSource = (dataSource: DataSource) => Promise<void>;
