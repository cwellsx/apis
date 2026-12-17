import { BrowserWindow, IpcMainEvent } from "electron";
import { WindowContext } from "./types";

export const appWindows = (() => {
  const instances: { [index: number]: WindowContext } = {};

  const find = (event: IpcMainEvent): WindowContext | undefined => instances[event.sender.id];
  // the same lookup for a caller which has the window rather than the event: a menu item has no event of its own
  const findByWindow = (browserWindow: BrowserWindow): WindowContext | undefined =>
    instances[browserWindow.webContents.id];
  const add = (windowContext: WindowContext): void => {
    const { browserWindow } = windowContext;
    const id = browserWindow.webContents.id;
    instances[id] = windowContext;
    browserWindow.on("closed", () => {
      // the window is gone, so nothing can use its source any more: release what is behind it before forgetting it
      windowContext.close();
      delete instances[id];
    });
  };
  // The other windows are closed, and each releases what is behind it in its own `closed` handler; the main window stays
  // open to be given the new source, so its previous source is released here -- before the new one is opened, which is
  // what keeps two exclusive locks off the same database file
  const closeAll = (mainWindow: BrowserWindow): void =>
    Object.entries(instances).forEach(([index, windowContext]) => {
      if (windowContext.browserWindow !== mainWindow) windowContext.browserWindow.close();
      else windowContext.close();
      delete instances[+index];
    });

  return { find, findByWindow, add, closeAll };
})();
