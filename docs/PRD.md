# PRD — Polyglot QR Code Generator + Multi-SDK Demo Workspace

**Status:** Draft for review · **Date:** 2026-07-16 · **Owner:** Pieterjan
**Repos involved:** this workspace (`C:\Repos\qr-code-viewer`), the transpiler (`C:\Repos\MintPlayer.Polyglot`), reference oracle (`C:\Repos\node-qrcode` / npm `qrcode`)

## 1. Summary

Write **one** QR code generator in the MintPlayer.Polyglot script language (`qrcode.pg`), transpile it with the existing plugins to **C#, TypeScript, Python, and PHP**, and prove all four outputs work — and agree with each other — via demo apps and an automated cross-language consistency test, all hosted in a single **Nx monorepo** in this folder.

The point being demonstrated is not "QR codes" — it is that the Polyglot transpiler can carry a real, non-trivial, bit-twiddling algorithm to four runtimes from one source of truth.

## 2. Goals

| # | Goal |
|---|------|
| G1 | A single `qrcode.pg` script implementing a spec-correct QR encoder: **byte mode, versions 1–40, ECC levels L/M/Q/H, full Reed–Solomon with block interleaving, penalty-based mask selection**. |
| G2 | Transpilation to C#, TypeScript, Python, PHP using the existing Polyglot CLI + plugins, wired as cached Nx `generate` targets. |
| G3 | One demo app per language that renders a QR code from a user-supplied string + error correction level. |
| G4 | An automated **consistency gate**: identical input ⇒ byte-identical module matrix across all four languages, plus verification against an independent oracle (node-qrcode). |
| G5 | A PHP demo that is actually runnable and verifiable on this Windows machine (CLI-first; browser demo as a bonus). |

### Non-goals

- Numeric / alphanumeric / kanji / ECI segment modes (byte mode covers every input; other modes only improve density). The pipeline is designed so they are additive later.
- Micro QR, structured append, QR decoding.
- Publishing any of the generated libraries as packages.
- Fixing the two transpiler bugs found during investigation (workarounds exist; bugs get filed upstream instead — see §7).

## 3. Background: investigation findings

Three investigations feed this PRD (full reports in the session log):

1. **Algorithm** (via Nayuki qrcodegen + thonky + ISO 18004 structure): byte-mode/v1–40/full-RS/full-masking is ~500–750 lines in a plain imperative language and needs only lowest-common-denominator features: integer math, `& | ^ << >>`, `%`, integer division, 1D/2D int arrays, constant tables. Most QR tables are derivable by formula; the only unavoidable table is the ECC block structure (~320 ints).
2. **Transpiler** (empirically probed against all four targets): the language supports everything needed (`i32[]`, `i32[][]`, `List<T>`, all bitwise ops, module-level `const`/`let` tables, `for i in 0..n`). The PHP plugin is partial but its unsupported features (exceptions, pattern matching, interfaces…) are not needed here. Prebuilt CLI exists — no C++ build required. **Two bugs found, both with clean workarounds** (§7).
3. **Nx** (verified mid-2026): Nx 23, `apps` preset, official `@nx/dotnet` plugin (community `@nx-dotnet/core` archived 2026-04), `@nxlv/python` + uv, PHP via winget (`PHP.PHP.8.4`) driven by `nx:run-commands`.

## 4. Functional requirements

### 4.1 The polyglot core (`qrcode.pg`)

- **API:**
  ```
  fn qrGenerate(data: i32[], ecl: i32): i32[][]
  ```
  - `data` — the payload as byte values 0–255 (see §7 for why bytes, not `string`).
  - `ecl` — 0 = L, 1 = M, 2 = Q, 3 = H.
  - Returns the module matrix as `i32[][]` of 0/1, row-major, `matrix.count` = size = `4*version + 17`. Dark = 1. **No quiet zone** — renderers add the 4-module border (documented requirement).
- **Behavior:** smallest version that fits; terminator + `0xEC`/`0x11` padding; RS ECC over GF(256) (poly 0x11D) with log/antilog tables computed at init; block split + interleave (general routine, no single-block special case); function patterns, alignment patterns (formula-based positions), dark module, format info (BCH 15,5 XOR 0x5412), version info for v7+ (BCH 18,6); all 8 masks tried, all 4 penalty rules scored, lowest wins.
- **Errors:** data too long for v40 at the requested ECC level ⇒ return an empty matrix (`i32[][]` with 0 rows); no exceptions (PHP plugin refuses them, and "define errors out of existence" anyway). Demos check for size 0 and report.
- Function decomposition mirrors Nayuki's qrcodegen (proven portable); node-qrcode's `lib/core/*` is the secondary reference.

### 4.2 Per-language wrapper (hand-written, ~15 lines each)

Each demo includes a thin `encodeText(text) → byte[]` UTF-8 encoder in the host language (trivial: `Encoding.UTF8.GetBytes`, `TextEncoder`, `str.encode`, PHP strings are already bytes) and feeds `qrGenerate`. This is a deliberate seam, not an accident — see §7 Bug 2.

### 4.3 Demo apps

Every demo supports two modes:

- **`--matrix` mode (machine):** `<demo> --text "<input>" --ecl <L|M|Q|H> --matrix` prints the raw matrix as lines of `0`/`1` characters, LF-normalized. This is the contract the consistency gate consumes — identical across all four languages.
- **Visual mode (human):** language-appropriate rendering with quiet zone.

| App | Stack | Visual mode |
|---|---|---|
| `qr-web` (TS) | `@nx/web` + Vite, vanilla TS | Input box + ECC selector, renders to `<canvas>`; `nx serve qr-web` |
| `qr-dotnet` (C#) | net9 console via `@nx/dotnet` | ASCII blocks (`██`) in the terminal |
| `qr-python` | `@nxlv/python` + uv, CLI | ASCII blocks in the terminal |
| `qr-php` | `nx:run-commands`, PHP 8.4 (winget) | CLI ASCII blocks (primary); bonus: `php -S` page rendering an SVG/table |

### 4.4 Code generation targets

Per-language `generate` target runs `MintPlayer.Polyglot.Cli.exe build qrcode.pg --target <lang> --out <app>/src/generated`, with Nx caching keyed on a shared `codegen` named input = the `.pg` script + the transpiler exe. `dependsOn` chain: `generate → build → test/serve`.

### 4.5 Verification (`tools/consistency`)

Layered, strongest first:

1. **Cross-language equality:** for a corpus × {L,M,Q,H}, run all four demos in `--matrix` mode and assert byte-identical output. Corpus: empty string, `"a"`, `"HELLO WORLD"`, a ~100-char URL, a ~1 KB payload (forces high version + multi-block interleaving + alignment patterns), a multibyte UTF-8 string, and an exactly-at-capacity payload (terminator/padding boundary).
2. **Oracle check:** the same corpus through node-qrcode (`QRCode.create(text, {errorCorrectionLevel}).modules`) and diff matrices. Both implementations follow the ISO penalty rules, so matrices should match exactly; if a legitimate mask-choice tie-break divergence appears, the fallback assertion is decode-equality (layer 3) plus documented rationale.
3. **Decode ground truth (stretch):** render matrices to PNG and decode with an independent decoder (`jsqr` in Node); assert round-trip equality. Guards against all four ports + oracle sharing a bug (they share the oracle's algorithm lineage only, so risk is low).

Exposed as `nx run consistency:verify`, `dependsOn` all four builds.

## 5. Workspace design

Nx 23, `apps` preset, npm. Layout (per the Nx investigation, adapted):

```
qr-code-viewer/
  nx.json                      # namedInputs.codegen, targetDefaults
  package.json                 # nx@23, @nx/web, @nx/vite, @nx/dotnet, @nxlv/python
  qrcode.pg                    # THE single source of truth
  pgconfig.json                # optional: bare `build` emits all 4 targets
  docs/ (this PRD, PLAN.md)
  tools/
    consistency/ (project.json, compare.mjs, corpus.json)  # depends on npm `qrcode` + `jsqr`
  apps/
    qr-web/     (Vite vanilla TS; src/generated/qrcode.ts)
    qr-dotnet/  (csproj; src/generated/qrcode.cs)
    qr-python/  (pyproject via uv; src/generated/qrcode.py)
    qr-php/     (src/generated/qrcode.php, cli.php, public/)
```

- Transpiler is referenced **in place** at `C:\Repos\MintPlayer.Polyglot\x64\Debug\MintPlayer.Polyglot.Cli.exe` (the Debug binary — Release lacks the TS/Python plugins). Path centralized in one spot (nx.json named input + a small wrapper script) so it can later move to a copied `tools/transpiler/` if pinning is preferred.
- Windows discipline: `commands` arrays instead of `&&`, explicit `cwd` per target, forward slashes, LF-normalization in compare.mjs.
- `git init` the workspace; generated `src/generated/**` is **gitignored** (decision revised after M5: `qrcode.pg` is the artifact — fresh clones run `tools/transpiler/sync.ps1` + `nx run-many -t generate`, per the README).

## 6. Environment prerequisites

| Tool | Source | Status on this machine |
|---|---|---|
| Node 20+/npm | existing | assumed present |
| .NET SDK (net9) | existing | assumed present |
| uv + Python 3.12+ | `winget install astral-sh.uv` | verify in M1 |
| PHP 8.4 | `winget install PHP.PHP.8.4` | verify in M1 (the "PHP won't be easy" risk is now just one winget install) |
| Polyglot CLI | prebuilt `x64\Debug` binary, dated 2026-07-16 | verified working |

## 7. Constraints & known transpiler issues (workarounds are hard requirements)

> **2026-07-19 update:** issues 1 and 2 below (plus two more PHP-specific bugs
> found during M2: module-level bindings invisible in functions, list-parameter
> value semantics) were filed as MintPlayer.Polyglot #33–#36 and fixed upstream
> on 2026-07-18. The workarounds were removed from this workspace; the bytes-in
> API (item 2) is retained as a deliberate design decision — see README.

1. **Bug 1 — lowercase hex suffix miscompile (all targets):** literals ending in `f`/`d` are truncated (`0xff`→`0xf`, `0x11d`→`0x11`). **Rule: every hex literal in `qrcode.pg` is UPPERCASE (`0xFF`, `0x1D`, `0x11D`) or decimal.** QR code is saturated with exactly these constants, so this rule is load-bearing. Enforce with a lint step in the consistency project (grep the `.pg` for `0x[0-9a-fA-F]*[fd]\b`).
2. **Bug 2 — no char→byte path:** `(i32)char` miscompiles on TS/Python and the stdlib has no `charCodeAt`/`ord`. **Rule: the polyglot API takes `i32[]` bytes; UTF-8 encoding lives in each host wrapper (§4.2).** This also guarantees byte-identical inputs across targets, which the consistency gate depends on.
3. `u8[]` literals need per-element casts — use `i32` throughout, mask with `& 0xFF`.
4. PHP plugin: no exceptions/interfaces/pattern-matching — the core uses none of these (plain functions + arrays).
5. Both bugs get filed as issues on MintPlayer.Polyglot (that repo's convention prefers root-cause fixes; fixing them there is out of scope here but unlocks a nicer `qrGenerateText(string)` API later).

## 8. Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Oracle mask choice differs from ours on tie-breaks | Low | Fall back to decode-equality (verification layer 3) for the divergent case; cross-language equality (layer 1) is unaffected |
| Undiscovered transpiler miscompile on some construct | Medium | Build the `.pg` incrementally, transpiling + running the consistency probe after each stage (GF tables → RS → matrix → masking); reuse the explorer's probe scripts |
| Nx cache serves stale generated code if transpiler output is nondeterministic | Low | Inspect emitted files for timestamps/GUIDs in M2; exclude or disable cache on `generate` if found |
| `@nxlv/python` peer-compat lag with Nx 23 | Low | Fallback is plain run-commands wrapping `uv run` — one file change |
| PHP not installable via winget on this machine | Low | Fallbacks: scoop/choco, or zip from windows.php.net; demo is CLI-first so no server config needed |

## 9. Acceptance criteria

1. `nx run-many -t generate` emits fresh `qrcode.{cs,ts,py,php}` from `qrcode.pg`; second run is a cache hit; touching `qrcode.pg` invalidates all four.
2. `nx run consistency:verify` passes: full corpus × 4 ECC levels, all four languages byte-identical AND matching the node-qrcode oracle (or decode-verified where documented).
3. `nx serve qr-web` shows a scannable QR code (phone-scan spot check) for a typed string at each ECC level.
4. `nx run qr-dotnet:run`, `qr-python:run`, `qr-php:run` each print a scannable ASCII QR code in the terminal.
5. Over-capacity input produces a clean error message in every demo, not a crash.
6. Two upstream issues filed on MintPlayer.Polyglot (hex-suffix lexer bug, char-ordinal gap) with repro scripts.

## 10. Future work

- `qrGenerateText(string)` in pure polyglot once upstream Bug 2 is fixed.
- Numeric/alphanumeric segment modes for denser codes.
- Kotlin target (a kotlin plugin already ships beside the Debug CLI).
- PNG/SVG file output demos; decode-based fuzzing.
