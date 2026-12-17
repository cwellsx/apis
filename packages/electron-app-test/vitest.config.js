const path = require("path");
const { defineConfig } = require("vitest/config");

// the renderer imports its contracts through these aliases (see packages/electron-app/tsconfig.json)
const alias = {
  "backend-config": path.resolve(__dirname, "../backend/contracts/config/index.ts"),
  "backend-ui": path.resolve(__dirname, "../backend/contracts/ui/index.ts"),
  // the popups and the node tree draw icons, so the resolved alias reaches them
  images: path.resolve(__dirname, "../images/tsx/index.ts"),
};

module.exports = defineConfig({ resolve: { alias }, test: { environment: "jsdom", globals: true } });
