import fsPromises from "fs/promises";
import path from "path";
import { assert } from "../utils";

// The files a directory is dated by: `*.dll` as `Directory.GetFiles` matched them when this was a message to the .NET
// process, which on Windows is with or without a capital
const isAssembly = (filename: string): boolean => /\.dll$/i.test(filename);

// When the model built from a directory was made, which is the same question as when its newest assembly was written: the
// last-write time of the most recently written DLL in it, top level only, as the ISO string which `whenFile` gives for a
// file, so that a JSON file can be compared with the directory it came from as a string.
//
// The file system answers this, rather than `Core.exe`, which used to: the timestamp of an assembly is not a fact about
// what reflection found in it, and asking for it cost a message, a round trip and a handler in another language, where
// what the .NET process is for is decompiling. What that handler did is kept -- the maximum of the times, and an
// exception rather than a date when there are no assemblies to take one from.
export const getWhen = async (directory: string): Promise<string> => {
  const entries = await fsPromises.readdir(directory, { withFileTypes: true });
  const assemblies = entries.filter((entry) => entry.isFile() && isAssembly(entry.name));
  const whens = await Promise.all(
    assemblies.map(async (assembly) => (await fsPromises.stat(path.join(directory, assembly.name))).mtime.getTime())
  );
  assert(whens.length > 0, `Input directory contains no DLLs: \`${directory}\``);
  return new Date(Math.max(...whens)).toISOString();
};
