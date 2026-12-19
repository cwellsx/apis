import { deleteFileSync, log, renameSync } from "../utils";
import { runDotnet } from "./runDotnet";

// The model of a directory, written by `Core.exe` into the file the app caches it in. It is asked for by name rather than
// answered with, which is what makes a run which is killed harmless: it writes to a name which is not the cache's until it
// has finished, so the cache is either the whole model of an earlier run or nothing, and the next open builds it rather
// than reading half of it.
export const getJson = async (
  directory: string,
  filename: string,
  onProgress: (line: string) => void
): Promise<void> => {
  const partialFilename = `${filename}.partial`;
  log(`getJson: ${directory} -> ${filename}`);
  try {
    await runDotnet([directory, "--out", partialFilename], onProgress);
    renameSync(partialFilename, filename);
    log(`getJson completed.`);
  } catch (error) {
    log(`getJson failed.`);
    deleteFileSync(partialFilename);
    throw error;
  }
};
