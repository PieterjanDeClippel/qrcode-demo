# qr-code-viewer — one QR encoder, four languages

A demonstration of the [MintPlayer.Polyglot](https://github.com/MintPlayer/MintPlayer.Polyglot)
transpiler carrying a real, bit-twiddling algorithm to four runtimes from one source of truth:

```
                      qrcode.pg  (byte-mode QR encoder, v1-40, ECC L/M/Q/H,
                          │       Reed-Solomon + interleaving, penalty-based masking)
        MintPlayer.Polyglot.Cli.exe  (nx run-many -t generate, cached)
                          │
   ┌──────────────┬──────┴───────┬──────────────┐
qrcode.cs      qrcode.ts      qrcode.py      qrcode.php
   │              │              │              │
qr-dotnet      qr-web         qr-python      qr-php
(console)   (vite + canvas)    (CLI)      (CLI + php -S page)
```

Every generator returns the same thing: the module matrix as rows of `0`/`1`
ints (no quiet zone — renderers add the mandatory 4-module border). Strings
are UTF-8-encoded **host-side** in each demo; the polyglot core takes bytes.

## Getting started

Prerequisites on PATH: Node 20+, .NET SDK, PHP 8.x, Python 3.12+.

```powershell
npm install                        # nx + workspace tooling
pwsh tools/transpiler/sync.ps1     # copy the prebuilt Polyglot CLI (Debug build:
                                   # it ships all target plugins; exe is gitignored)
npx nx run-many -t generate        # transpile qrcode.pg to all four targets
npx nx run consistency:verify      # full gate: build + 3-layer verification
```

Generated sources (`apps/*/src/generated/`) are **not** committed — the
`generate` step is required after a fresh clone and after every `qrcode.pg`
change (every `build`/`run`/`serve` target depends on it, so Nx reruns it
automatically when needed).

## Commands

| What | Command |
|---|---|
| Regenerate all four outputs from `qrcode.pg` | `npx nx run-many -t generate` |
| Full verification gate | `npx nx run consistency:verify` |
| Web demo (TypeScript, canvas) | `npx nx serve qr-web` → http://localhost:4200 |
| PHP browser demo (SVG) | `npx nx run qr-php:serve` → http://localhost:8081 |
| Terminal demos | `npx nx run qr-dotnet:run` / `qr-python:run` / `qr-php:run` |

CLI flags (all terminal demos): `--text "..." --ecl L|M|Q|H` for an ASCII
render, plus `--matrix` for the raw 0/1 rows the consistency gate consumes.

## Verification (`tools/consistency/compare.mjs`)

Three layers, run over a corpus covering empty input, multibyte UTF-8, 1 KB
payloads and the exact v40 capacity boundaries, at all four ECC levels:

1. **Cross-language equality** — all four transpiled generators must print
   byte-identical matrices (deterministic because mask selection follows the
   spec's penalty rules).
2. **Oracle** — node-qrcode (forced to byte mode) must agree exactly, or
   differ only in mask choice with identical codewords (its penalty rule 3
   deviates slightly from ISO 18004; this repo follows Nayuki's reading).
3. **Ground truth** — jsqr, an independent decoder, must decode our rendered
   matrix back to the original text.

Over-capacity inputs must fail with a clean `does not fit` error (exit 1) in
every language — the polyglot core returns an empty matrix, no exceptions.

## Transpiler ground rules (learned the hard way)

`qrcode.pg` deliberately avoids four upstream bugs/gaps found while building
this (filed on the MintPlayer.Polyglot tracker):

1. **Hex literals ending in lowercase `f`/`d` are truncated** (`0xff` → `0xf`).
   All hex here is UPPERCASE; the consistency gate lints for it.
2. **No char→byte path** (`(i32)char` miscompiles on TS/Python; no `ord`
   equivalent in std). The core takes `i32[]` bytes; hosts do UTF-8.
3. **Module-level `let`/`const` are invisible inside functions on PHP**
   (emitted without `global`). Tables live in functions instead.
4. **List parameters have value semantics on PHP** (plain arrays) but
   reference semantics elsewhere. All mutation goes through `this.*` fields
   (PHP objects are references); helpers return fresh lists.

## Layout

```
qrcode.pg                 the single source of truth
tools/transpiler/         synced Polyglot CLI + plugins (sync.ps1)
tools/consistency/        the three-layer verification gate
apps/qr-dotnet/           net10 console app
apps/qr-web/              vite + vanilla TS, canvas render, node CLI (type stripping)
apps/qr-python/           python CLI
apps/qr-php/              php CLI + php -S browser demo (SVG)
docs/                     PRD + implementation plan
```

The `generate` targets are cached on the content of `qrcode.pg` and the
transpiler binary (`nx.json` → `namedInputs.codegen`).
