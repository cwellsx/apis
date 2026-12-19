import { spawn } from "child_process";
import { createInterface } from "readline";
import { getCoreExePath, log } from "../utils";

// Read a stream a line at a time, which is what both of them carry: the log the process writes, one message per line
const readLines = (stream: NodeJS.ReadableStream, onLine: (line: string) => void): void => {
  createInterface({ input: stream }).on("line", onLine);
};

// What a failed run is rejected with, from the end of stderr: the exception is the last thing written, and the log which
// precedes it is already in the log file, where an error message does not belong
const lastLines = (text: string, count: number): string => text.trim().split(/\r?\n/).slice(-count).join("\n");

// Run `Core.exe` once, for the one thing it does: reflect a directory and write the model where it is told to.
//
// The process is given its work on the command line and is expected to finish, so there is no protocol here, no request id
// and nothing kept alive between calls. Both of its streams are read as the log it writes -- stderr, which is where the log
// goes while electron-cgi owns stdout -- and what stderr says is also the exception when the exit code says the run failed.
export const runDotnet = (args: string[]): Promise<void> => {
  const coreExePath = getCoreExePath();
  log(`run: ${coreExePath} ${args.join(" ")}`);

  return new Promise((resolve, reject) => {
    // no `shell`: a directory whose path has a space in it is passed as it is, rather than re-parsed by a shell
    const child = spawn(coreExePath, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });

    let errors = "";
    if (child.stdout) readLines(child.stdout, (line) => log(line));
    if (child.stderr)
      readLines(child.stderr, (line) => {
        errors += `${line}\n`;
        log(line);
      });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      // the exit code is the answer to whether the file is complete, and the tail of stderr is why it is not
      reject(new Error([`Core.exe exited with code ${code}`, lastLines(errors, 10)].filter(Boolean).join(": ")));
    });
  });
};
