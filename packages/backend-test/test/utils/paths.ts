import * as fs from "fs";
import path from "path";
import { pathExists, pathMkdir } from "./file";

// the generated output lives in this package, so it resolves from this file rather than the working directory
const dirRoot = path.resolve(path.join(__dirname, "..", ".."));

pathMkdir(dirRoot);
const dirTestRoot = path.join(dirRoot, "generated.dotnet");
pathMkdir(dirTestRoot);

export const dirTestCustomRoot = path.join(dirRoot, "generated.custom");
export const dirSnapshots = path.join(dirRoot, "snapshots");
//pathMkdir(dirTestRoot);

// viewState

export const dirAppData = path.join(dirTestRoot, "appData");
pathMkdir(dirAppData);

// The folder one implementation's view state is written to: what that implementation is called, the folder itself, how a
// file in it is named, and how to empty it before the run which fills it. The four belong together -- a folder which is
// emptied has to be the folder the files are written to -- so they are made here and handed around as one thing. The
// shipped implementation and the reimplementation have a folder each, so that the two can be compared file for file
export type ViewStateOutput = { name: string; dir: string; file: (filename: string) => string; reset: () => void };

const makeOutputFolder = (name: string, dirName: string): ViewStateOutput => {
  const dir = path.join(dirTestRoot, dirName);
  // a folder a run empties has to be one this test owns: inside the generated tree, and named for the output it holds
  if (path.dirname(dir) != dirTestRoot || !dirName.startsWith("viewState"))
    throw new Error(`not an output folder: ${dir}`);
  pathMkdir(dir);

  // Emptying is a recursive delete, which is the way these things go wrong, and it takes no argument: the only folder it can
  // reach is the one this object writes to, which nothing else writes and git does not track
  const reset = (): void => {
    fs.rmSync(dir, { recursive: true, force: true });
    pathMkdir(dir);
  };

  return { name, dir, file: (filename) => path.join(dir, filename), reset };
};

export const outputViewState = makeOutputFolder("viewDotnet", "viewState");
export const outputViewState2 = makeOutputFolder("viewDotnet2", "viewState2");

// db files

export const fileTempDb = path.join(dirAppData, "temp.db");
export const fileCoreJson = path.join(dirAppData, "core.json");
export const fileCorePrettyJson = path.join(dirAppData, "core.pretty.json");

// sql table contents

export const dirDbJsonl = path.join(dirTestRoot, "db.jsonl");
pathMkdir(dirDbJsonl);
export const fileDbJsonl = (tableName: string) => path.join(dirDbJsonl, tableName + ".jsonl");

// test-dotnet-load output

export const dirLoaded = path.join(dirTestRoot, "loaded");
pathMkdir(dirLoaded);
export const fileLoaded = (filename: string) => path.join(dirLoaded, filename);

// better-sqlite3.node

export const fileNativeSqlite = (() => {
  const betterSqlite3Path = require.resolve("better-sqlite3");
  const betterSqlite3lib = path.resolve(path.dirname(betterSqlite3Path));
  const nativePath = path.join(betterSqlite3lib, "..", "build", "Release", "better_sqlite3.node");
  if (!pathExists(nativePath)) {
    throw new Error(`Native better_sqlite3 module not found at expected path: ${nativePath}`);
  }
  return nativePath;
})();

// externals/dotnet/*

export const dirDotnet = path.resolve("./externals/dotnet");
export const fileCoreExe = path.join(dirDotnet, "core.exe");

// custom/*

export const dirCustom = path.resolve("./custom");

// examples which the tests copy into the repository, so that what the renderer is given is versioned

export const dirExample = path.join(__dirname, "..", "..", "..", "..", "docs", "ui");
export const fileExample = (filename: string) => path.join(dirExample, filename);
