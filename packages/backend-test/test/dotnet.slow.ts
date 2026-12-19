// this is slow so it's run as an explicit script instead of being a test
import { getJson, getWhen } from "sut/dotnetFetch";
import "./global-hooks";
import { dirDotnet, fileCoreJson } from "./utils/paths";

describe("dotnet", () => {
  it("getWhen", async () => {
    const when = await getWhen(dirDotnet);
    console.log(`when: ${when}`);
  });

  // the model is written by `Core.exe` into the file the app caches it in, indented, so the script has nothing left to do
  // with it but ask for it, showing the process's own log as it goes
  it("getJson", async () => {
    await getJson(dirDotnet, fileCoreJson, console.log);
  });
});
