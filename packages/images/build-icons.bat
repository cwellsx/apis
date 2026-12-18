@echo off
setlocal

REM npm runs a script from the package it belongs to -- here the repository root -- and a person may run it from
REM anywhere: the paths below are relative to this file, so start by making that the working directory.
cd /d "%~dp0"

REM The SVG sources are in `org`, and the TypeScript they are converted to is in `tsx`. The TSX is generated and
REM committed, so this runs when an icon is added or replaced rather than as part of a build.
set IMG_DIR=org

REM The JSX runtime is stated rather than left to the generator's default: the automatic runtime imports `jsx` from React
REM itself, so a generated file needs no React import -- which the app compiles with (`jsx: react-jsx` in its tsconfig) and
REM which no editor then has an unused import to remove.
set JSX_RUNTIME=--jsx-runtime automatic

REM First command
echo building "%IMG_DIR%\google"
call npx @svgr/cli --out-dir "tsx\google" --typescript %JSX_RUNTIME% --index-template "index-template.js" -- "%IMG_DIR%\google"

REM Second command
echo building "%IMG_DIR%\microsoft.imagelibrary"
call npx @svgr/cli --out-dir "tsx\microsoft.imagelibrary" --typescript %JSX_RUNTIME% --index-template "index-template.js" -- "%IMG_DIR%\microsoft.imagelibrary"

REM Third command
echo building "%IMG_DIR%\microsoft.codicons"
call npx @svgr/cli --out-dir "tsx\microsoft.codicons" --typescript %JSX_RUNTIME% --index-template "index-template.js" -- "%IMG_DIR%\microsoft.codicons"

endlocal