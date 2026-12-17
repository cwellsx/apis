import path from "path";
import type { ModuleOptions } from "webpack";

export const rules: Required<ModuleOptions>["rules"] = [
  // Add support for native node modules
  {
    // We're specifying native_modules in the test because the asset relocator loader generates a
    // "fake" .node file which is really a cjs file.
    test: /native_modules[/\\].+\.node$/,
    use: "node-loader",
  },
  {
    test: /[/\\]node_modules[/\\].+\.(m?js|node)$/,
    parser: { amd: false },
    use: { loader: "@vercel/webpack-asset-relocator-loader", options: { outputAssetBase: "native_modules" } },
  },
  {
    test: /\.tsx?$/,
    exclude: /(node_modules|\.webpack)/,
    include: [
      path.resolve(__dirname, "src"),
      path.resolve(__dirname, "../backend/src"),
      path.resolve(__dirname, "../backend/contracts"),
      // the generated icons: shared source in the way the backend is, compiled by this front end because it is not built
      // on its own
      path.resolve(__dirname, "../images/tsx"),
    ],
    use: { loader: "ts-loader", options: { transpileOnly: true } },
  },
];
