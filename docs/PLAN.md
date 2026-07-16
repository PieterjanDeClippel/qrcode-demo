# Implementation Plan — Polyglot QR Code Generator

Companion to [PRD.md](PRD.md). Milestones are ordered so that every stage ends with something runnable and verified; the transpiler is exercised from M2 onward so miscompiles surface early, not after 700 lines of `.pg`.

**Transpiler:** `C:\Repos\MintPlayer.Polyglot\x64\Debug\MintPlayer.Polyglot.Cli.exe build <in.pg> --target <lang> --out <dir>`
**Hard rules while writing `.pg`:** UPPERCASE hex literals only; input as `i32[]` (no string→byte in polyglot); `i32` everywhere + `& 0xFF`, no `u8[]` literals.

## M0 — Workspace bootstrap (½ h)

1. `git init` in `C:\Repos\qr-code-viewer` (commit the docs first).
2. Scaffold Nx in place: `npx create-nx-workspace@latest . --preset=apps --nx-cloud=skip --packageManager=npm` (or scaffold in temp dir and merge, since docs/ already exists).
3. `nx add @nx/web @nx/vite @nx/dotnet`; install `@nxlv/python` (check Nx 23 peer compat — fallback per PRD §8 is run-commands).
4. Verify/install prerequisites: `dotnet --version`, `winget install astral-sh.uv`, `winget install PHP.PHP.8.4`, then `php --version` in a fresh shell.
5. `nx.json`: add `namedInputs.codegen = [qrcode.pg, transpiler exe path]`, `targetDefaults` for `generate` (cache, outputs).

**Gate:** `nx graph` runs; `php --version`, `uv --version`, `dotnet --version` all succeed.

## M1 — Codegen pipeline with a stub script (1 h)

Prove the whole pipeline before the algorithm exists.

1. Write stub `qrcode.pg`: `qrGenerate(data: i32[], ecl: i32): i32[][]` returning a hardcoded 21×21 checkerboard.
2. Create the four app skeletons (`qr-web` via `nx g @nx/web:application --bundler=vite`, `qr-dotnet` console csproj, `qr-python` via `@nxlv/python` generator or uv init, `qr-php` hand-rolled `project.json`).
3. Wire per-app `generate` targets (run-commands invoking the CLI, `--out <app>/src/generated`), `dependsOn` chains `generate → build`.
4. Minimal `--matrix`-mode entrypoint in each app (arg parsing + UTF-8 `encodeText` wrapper + print 0/1 rows).
5. `tools/consistency/compare.mjs` v1: run all four in `--matrix` mode, LF-normalize, assert identical (no oracle yet). Plus the hex-literal lint (grep `.pg` for `0x[0-9a-fA-F]*[fd]\b`).

**Gate:** `nx run consistency:verify` passes on the checkerboard across all 4 languages; `generate` cache hit/invalidate behaves (PRD acceptance #1).

## M2 — QR encoder in polyglot, staged (the core work, ~1–2 days)

Grow `qrcode.pg` in verified stages; after each stage transpile all 4 targets and run a stage-specific probe through the consistency harness (extend compare.mjs with a `--probe <fn>` mode or temporary prints):

1. **Stage A — GF(256) + RS:** log/antilog init (poly `0x11D`), `rsComputeDivisor(degree)`, `rsComputeRemainder(data, divisor)`. Probe: known RS vector (e.g. thonky's example block).
2. **Stage B — bit buffer + segment:** mode indicator, count bits (8 for v1–9 / 16 for v10–40), terminator, `0xEC`/`0x11` padding; version selection from `getNumRawDataModules(ver)` formula + `ECC_CODEWORDS_PER_BLOCK`/`NUM_ERROR_CORRECTION_BLOCKS` tables (4×41 ints each, from Nayuki, spot-checked against node-qrcode's `error-correction-code.js`).
3. **Stage C — block split + interleave** (general routine; single block = degenerate case).
4. **Stage D — matrix:** function patterns + isFunction mask, alignment positions by formula, dark module, zig-zag codeword placement.
5. **Stage E — masking + format/version info:** 8 mask formulas, 4 penalty rules, BCH(15,5)+`0x5412` format bits, BCH(18,6) version info for v7+.

Reference order: Nayuki qrcodegen for structure, `C:\Repos\node-qrcode\lib\core\*` for cross-checking tables/penalties.

**Gate:** `"HELLO WORLD"` at M produces the same matrix from all four languages, and it scans with a phone from the ASCII render.

## M3 — Full verification harness (½ day)

1. Add npm deps `qrcode` + `jsqr` to the consistency project.
2. corpus.json per PRD §4.5 (incl. exactly-at-capacity + over-capacity cases; the ~1 KB payload must select v27+ so interleaving + version info are exercised).
3. compare.mjs v2: cross-language equality → node-qrcode oracle matrix diff → (stretch) render-to-PNG + jsqr decode round-trip.
4. Handle the over-capacity case: all demos print a clean error (PRD acceptance #5).

**Gate:** PRD acceptance #2 green: full corpus × {L,M,Q,H}.

## M4 — Real demo apps (½–1 day)

1. **qr-web:** input box + ECC `<select>`, canvas render with quiet zone, module scaling; `nx serve qr-web`.
2. **qr-dotnet / qr-python / qr-php CLI:** `██`/space ASCII render with quiet zone (shared visual convention).
3. **qr-php bonus:** `public/index.php` rendering an SVG `<rect>` grid; served via `php -S localhost:8080 -t apps/qr-php/public` behind an `nx run qr-php:serve` target.

**Gate:** PRD acceptance #3 & #4 — phone-scan each demo's output once.

## M5 — Wrap-up (½ day)

1. README.md: architecture sketch (one `.pg` → four runtimes), command cheat-sheet, prerequisite list.
2. File the two upstream issues on MintPlayer.Polyglot with the explorer's repro scripts (hex-suffix lexer bug; missing char-ordinal / broken `(i32)char` cast). *(PRD acceptance #6 — needs the repo's issue tracker; confirm target before filing.)*
3. Final `nx run-many -t build test` + `consistency:verify` clean run; commit.

## Sequencing & effort

```
M0 ─ M1 ─ M2(A→E) ─ M3 ─ M4 ─ M5        total ≈ 3–4 focused days
```

M2 is the only stage with real algorithmic risk; its staging exists precisely so a transpiler miscompile is localized to one stage's diff. Everything else is wiring with known-good recipes from the investigation reports.

## Decisions already taken (don't re-litigate during build)

- Byte mode only, v1–40, full RS + interleave, full penalty-based masking (spec-correct, deterministic — the test strategy depends on it).
- Polyglot API takes bytes, not string (transpiler Bug 2); UTF-8 encoding is host-side per demo.
- Generated code is committed; transpiler referenced in place at its Debug path.
- PHP demo is CLI-first, validated headlessly; web page is a bonus.
- Errors (over-capacity) = empty matrix return, no exceptions.
