import { AppView } from "./appView";
import { PresenterApi } from "./presenterApi";

export type OpenDataSource = {
  presenterApi: PresenterApi;
  views: AppView[];
  // Releases the store behind the source. The app calls it when it replaces the window's source and when the window
  // goes; the source must not be used afterwards
  close: () => void;
};
