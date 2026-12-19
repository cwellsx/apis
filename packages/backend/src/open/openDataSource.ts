import type { DataSource, OpenDataSource, ShowProgress } from "../contracts-app";
import { openFromCustom } from "../openCustom";
import { openFromDotnet } from "../openDotnet";
import { createPresenter, SelectedView } from "../presenter";
import { log } from "../utils";
import { getDbFilename, getFilename } from "./getDbFilename";
import { wrapPresenterApi } from "./wrapPresenterApi";

/*
  openDataSource to open any and all types of DataSource
*/

const getSelectedView = async (dataSource: DataSource, onProgress: (line: string) => void): Promise<SelectedView> => {
  const dbFilename = getDbFilename(dataSource);
  const jsonFilename = getFilename(dataSource, "json");
  log(`dbFilename: ${dbFilename}`);
  log(`jsonFilename: ${jsonFilename}`);
  switch (dataSource.type) {
    case "loadedAssemblies":
    case "coreJson":
      return await openFromDotnet(dataSource, dbFilename, jsonFilename, onProgress);

    case "customJson":
      return openFromCustom(dataSource, dbFilename);
  }
};

export const openDataSource = async (dataSource: DataSource, showProgress: ShowProgress): Promise<OpenDataSource> => {
  const path = dataSource.path;
  log(`openDataSource: ${path}`);
  const title = `Loading ${path}`;
  // Every call replaces what the window shows, so what is passed is the whole of the log rather than its last line: the
  // message grows a line at a time as `Core.exe` prints them. The first line is what is there before it has printed
  // anything, and the only thing there is for a source which it does not build
  const message = ["Loading..."];
  const showMessage = (): void => showProgress(title, message.join("\n"));
  const onProgress = (line: string): void => {
    message.push(line);
    showMessage();
  };
  showMessage();

  const selectedView = await getSelectedView(dataSource, onProgress);
  try {
    const result = await createPresenter(selectedView);
    result.presenterApi = wrapPresenterApi(result.presenterApi);
    return result;
  } catch (error) {
    // the store is open by now, and nobody is going to be handed it to close: release it here rather than leave it to
    // the finalizer of a native handle
    selectedView.close();
    throw error;
  }
};
