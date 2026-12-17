In my https://github.com/cwellsx/time/tree/main/src/topbar/icons project I import SVG files directly -- that
project is based on and built using create-react-app (not Electron Forge), which includes the `@svgr/webpack` loader.

Instead of integrating the `@svgr/webpack` loader with Electron Forge,
for this project I use the CLI to convert the `*.svg` files to TypeScript:

- https://react-svgr.com/docs/cli

`build-icons.bat` in this package converts the SVG files in `org` to TSX files in `tsx`, using `index-template.js`.
The TSX is generated but committed, so nothing has to run `@svgr/cli` to build the application -- only to add or replace
an icon. It is not a dependency of the repository, so `npx` fetches whichever version is current; the diff of `tsx` says
whether that version changed anything.
