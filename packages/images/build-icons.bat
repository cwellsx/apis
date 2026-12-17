@echo off
setlocal

REM The SVG sources are in `org`, and the TypeScript they are converted to is in `tsx`. The TSX is generated and
REM committed, so this runs when an icon is added or replaced rather than as part of a build.
set IMG_DIR=org

REM First command
echo building "%IMG_DIR%\google"
call npx @svgr/cli --out-dir "tsx\google" --typescript --index-template "index-template.js" -- "%IMG_DIR%\google"

REM Second command
echo building "%IMG_DIR%\microsoft.imagelibrary"
call npx @svgr/cli --out-dir "tsx\microsoft.imagelibrary" --typescript --index-template "index-template.js" -- "%IMG_DIR%\microsoft.imagelibrary"

REM Third command
echo building "%IMG_DIR%\microsoft.codicons"
call npx @svgr/cli --out-dir "tsx\microsoft.codicons" --typescript --index-template "index-template.js" -- "%IMG_DIR%\microsoft.codicons"

endlocal