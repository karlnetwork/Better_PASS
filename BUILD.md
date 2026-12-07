# Better PASS — building the submitted package

The submitted package is the source code with comments removed. No bundler, no minifier, no transpiler, no template engine.

## Requirements
- macOS or Linux with `zsh`, `python3` (3.9+), `node` (18+) and `zip`.
- No dependency to install: the build only uses the standard libraries of Python and Node.

## Steps
```sh
cd better-pass
./release/build.sh
```

## What the build does (release/build.sh)
1. Copies `manifest.json`, `*.js`, `*.css`, `*.html`, `campus.json`, `icons/`, `fonts/` into `dist/better-pass-<version>/`.
2. Removes two hooks only used by local test pages (`window.__nvTestAgenda`, `window.__bpFakeFetch`).
3. Runs `release/strip.mjs`, which removes comments from JS, CSS and HTML files with a small character-level scanner (strings, template literals and regular expressions are left untouched). Formatting and identifiers are kept as written.
4. Removes comments from SVG files.
5. Checks every script with `node --check`, validates `manifest.json`, then zips the folder into `dist/better-pass-<version>.zip`.

The files in `dist/better-pass-<version>/` are byte-for-byte the files of the submitted package.

## Third-party data
- `campus.json`: building outlines of the IMT Atlantique Brest campus, from OpenStreetMap (© OpenStreetMap contributors, ODbL).
- `fonts/inter.woff2` (Inter, SIL Open Font License) and `fonts/geistmono.woff2` (Geist Mono, SIL Open Font License).
