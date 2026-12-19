import { ChildProcess, spawn } from "child_process";
import { createInterface } from "readline";
import { getCoreExePath, log } from "../utils";

// Read a stream a line at a time, which is what both of them carry: one message per line
const readLines = (stream: NodeJS.ReadableStream, onLine: (line: string) => void): void => {
  createInterface({ input: stream }).on("line", onLine);
};

// What a failed run is rejected with, from the end of stderr: the exception is the last thing written, and the log which
// precedes it is already in the log file, where an error message does not belong
const lastLines = (text: string, count: number): string => text.trim().split(/\r?\n/).slice(-count).join("\n");

// The runs which are still going, so that closing the window -- which quits the app -- does not leave one behind: a child
// process outlives its parent on Windows unless something kills it
const running = new Set<ChildProcess>();
process.on("exit", () => running.forEach((child) => child.kill()));

// Run `Core.exe` once, for the one thing it does: reflect a directory and write the model where it is told to.
//
// The process is given its work on the command line and is expected to finish, so there is no protocol here, no request id
// and nothing kept alive between calls. Its stdout is the log it writes while it works, which is what `onProgress` is
// shown; its stderr is an exception, which is what a failed run is rejected with.
export const runDotnet = (args: string[], onProgress: (line: string) => void): Promise<void> => {
  const coreExePath = getCoreExePath();
  log(`run: ${coreExePath} ${args.join(" ")}`);

  return new Promise((resolve, reject) => {
    // no `shell`: a directory whose path has a space in it is passed as it is, rather than re-parsed by a shell
    const child = spawn(coreExePath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    running.add(child);

    let errors = "";
    if (child.stdout)
      readLines(child.stdout, (line) => {
        log(line);
        // an empty line separates one part of a dump from the next, so it is not something to show: what is on screen stays
        // until there is a line which says something
        if (line.trim().length > 0) onProgress(line);
      });
    if (child.stderr)
      readLines(child.stderr, (line) => {
        errors += `${line}\n`;
        log(line);
      });

    child.on("error", (error) => {
      running.delete(child);
      reject(error);
    });
    child.on("close", (code) => {
      running.delete(child);
      if (code === 0) {
        resolve();
        return;
      }
      // the exit code is the answer to whether the file is complete, and the tail of stderr is why it is not
      reject(new Error([`Core.exe exited with code ${code}`, lastLines(errors, 10)].filter(Boolean).join(": ")));
    });
  });
};
