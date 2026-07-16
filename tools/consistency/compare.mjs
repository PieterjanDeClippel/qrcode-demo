// Verification gate for the polyglot QR generator, three layers:
//  1. Cross-language equality: all four transpiled generators must print
//     byte-identical matrices for every corpus entry (deterministic because
//     mask selection is spec-correct penalty scoring).
//  2. Oracle: node-qrcode (byte mode forced) must agree exactly, or differ
//     only in mask choice with identical codewords (node-qrcode's penalty
//     rule 3 deviates slightly from ISO 18004; ours follows Nayuki).
//  3. Ground truth: jsqr (an independent decoder) must decode our rendered
//     matrix back to the original text.
// Plus: the hex-literal lint for the transpiler's lowercase-suffix bug, and
// the over-capacity error path across all four languages.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import QRCode from 'qrcode';
import jsQR from 'jsqr';

// ---------- corpus ----------

// v40 byte-mode capacity: 2953 bytes at L, 1273 at H (needed 4+16+8n bits).
const A = (n) => 'A'.repeat(n);
const BLOB_1K = 'The quick brown fox jumps over the lazy dog. '.repeat(23).slice(0, 1024);
const URL = 'https://www.mintplayer.com/some/long/path?query=string&more=params';
const UNICODE = 'Ünïcödé πολύγλωττος 多言語';

const CORPUS = [
  ...['L', 'M', 'Q', 'H'].map((ecl) => ({ text: '', ecl })),
  ...['L', 'M', 'Q', 'H'].map((ecl) => ({ text: 'a', ecl })),
  { text: 'HELLO WORLD', ecl: 'Q' },
  { text: 'Hello, Polyglot!', ecl: 'M' },
  ...['L', 'M', 'Q', 'H'].map((ecl) => ({ text: URL, ecl })),
  { text: UNICODE, ecl: 'M' },
  { text: UNICODE, ecl: 'H' },
  { text: BLOB_1K, ecl: 'M' },
  { text: BLOB_1K, ecl: 'H' },
  { text: A(2953), ecl: 'L', note: 'exactly at v40-L capacity' },
  { text: A(1273), ecl: 'H', note: 'exactly at v40-H capacity' },
];

const OVER_CAPACITY = [
  { text: A(2954), ecl: 'L' },
  { text: A(1274), ecl: 'H' },
];

// ---------- runners ----------

const RUNNERS = {
  csharp: (a) => spawn('dotnet', ['run', '--project', 'apps/qr-dotnet', '-c', 'Release', '--no-build', '--', ...a]),
  typescript: (a) => spawn('node', ['apps/qr-web/src/cli.ts', ...a]),
  python: (a) => spawn('python', ['apps/qr-python/src/cli.py', ...a]),
  php: (a) => spawn('php', ['apps/qr-php/src/cli.php', ...a]),
};

function spawn(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  return { status: r.status, stdout: r.stdout.replace(/\r\n/g, '\n').replace(/\n+$/, ''), stderr: r.stderr };
}

function runOk(lang, args) {
  const r = RUNNERS[lang](args);
  if (r.status !== 0) throw new Error(`${lang} exited with ${r.status}: ${r.stderr.slice(0, 300)}`);
  return r.stdout;
}

// ---------- oracle + decoder ----------

function oracleMatrix(text, ecl, maskPattern) {
  const opts = { errorCorrectionLevel: ecl };
  if (maskPattern !== undefined) opts.maskPattern = maskPattern;
  const qr = QRCode.create([{ data: text, mode: 'byte' }], opts);
  const { size, data } = qr.modules;
  const rows = [];
  for (let r = 0; r < size; r++) {
    let line = '';
    for (let c = 0; c < size; c++) line += data[r * size + c] ? '1' : '0';
    rows.push(line);
  }
  return { text: rows.join('\n'), mask: qr.maskPattern };
}

// Render the 0/1 matrix to RGBA (quiet zone + scale) and decode with jsqr.
function decodeWithJsqr(matrixText) {
  const rows = matrixText.split('\n');
  const size = rows.length;
  const quiet = 4;
  const scale = size > 100 ? 3 : 6;
  const px = (size + 2 * quiet) * scale;
  const rgba = new Uint8ClampedArray(px * px * 4).fill(255);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (rows[r][c] !== '1') continue;
      for (let dy = 0; dy < scale; dy++) {
        const base = ((r + quiet) * scale + dy) * px + (c + quiet) * scale;
        for (let dx = 0; dx < scale; dx++) {
          const o = (base + dx) * 4;
          rgba[o] = rgba[o + 1] = rgba[o + 2] = 0;
        }
      }
    }
  }
  return jsQR(rgba, px, px);
}

// ---------- checks ----------

let failures = 0;
const fail = (msg) => { console.error(`FAIL ${msg}`); failures++; };

// hex-literal lint (transpiler Bug 1: 0xff -> 0xf)
{
  const pg = readFileSync('qrcode.pg', 'utf8');
  const bad = [...pg.matchAll(/0x[0-9a-fA-F]*[fd](?![0-9a-fA-F])/g)].map((m) => m[0]);
  if (bad.length > 0) fail(`hex lint: lowercase-suffixed hex literals in qrcode.pg (miscompiled by transpiler): ${bad.join(', ')}. Write them UPPERCASE or decimal.`);
  else console.log('OK   hex lint');
}

let maskDiffs = 0;
for (const { text, ecl, note } of CORPUS) {
  const args = ['--text', text, '--ecl', ecl, '--matrix'];
  const label = `${JSON.stringify(text.length > 32 ? text.slice(0, 29) + '...' : text)}(${text.length}B) ecl=${ecl}${note ? ` [${note}]` : ''}`;

  // 1. cross-language equality
  const results = {};
  let runFailed = false;
  for (const lang of Object.keys(RUNNERS)) {
    try {
      results[lang] = runOk(lang, args);
    } catch (e) {
      fail(`${label}: ${e.message}`);
      runFailed = true;
    }
  }
  if (runFailed) continue;
  const mine = results.csharp;
  const divergent = Object.keys(results).filter((l) => results[l] !== mine);
  if (divergent.length > 0) {
    fail(`${label}: languages diverge (${divergent.join(', ')} vs csharp)`);
    continue;
  }

  // 2. oracle
  const auto = oracleMatrix(text, ecl);
  let oracleNote;
  if (auto.text === mine) {
    oracleNote = `oracle exact (mask ${auto.mask})`;
  } else {
    let matched = -1;
    for (let m = 0; m < 8 && matched < 0; m++) {
      if (oracleMatrix(text, ecl, m).text === mine) matched = m;
    }
    if (matched >= 0) {
      oracleNote = `oracle mask-diff (ours ${matched}, oracle ${auto.mask})`;
      maskDiffs++;
    } else {
      fail(`${label}: differs from node-qrcode beyond mask choice`);
      continue;
    }
  }

  // 3. decode ground truth
  let decodeNote = 'decode skipped (empty)';
  if (text.length > 0) {
    const decoded = decodeWithJsqr(mine);
    const utf8 = Buffer.from(text, 'utf8');
    const binMatch = decoded && Buffer.from(decoded.binaryData).equals(utf8);
    if (!decoded || (decoded.data !== text && !binMatch)) {
      fail(`${label}: jsqr ${decoded ? `decoded ${JSON.stringify(decoded.data.slice(0, 40))}` : 'could not decode'}`);
      continue;
    }
    decodeNote = 'decode ok';
  }

  const size = mine.indexOf('\n');
  console.log(`OK   ${label}: ${size}x${size}, 4 languages identical, ${oracleNote}, ${decodeNote}`);
}

// over-capacity: every language must fail cleanly (exit 1, no matrix)
for (const { text, ecl } of OVER_CAPACITY) {
  const args = ['--text', text, '--ecl', ecl, '--matrix'];
  const label = `over-capacity ${text.length}B ecl=${ecl}`;
  let allClean = true;
  for (const lang of Object.keys(RUNNERS)) {
    const r = RUNNERS[lang](args);
    if (r.status !== 1 || r.stdout !== '' || !r.stderr.includes('does not fit')) {
      fail(`${label}: ${lang} expected clean exit-1 'does not fit' error, got status ${r.status}`);
      allClean = false;
    }
  }
  if (allClean) console.log(`OK   ${label}: clean error in all 4 languages`);
}

console.log(failures === 0
  ? `\nPASS: ${CORPUS.length} corpus entries + ${OVER_CAPACITY.length} over-capacity cases across 4 languages (${maskDiffs} accepted mask-choice diffs vs oracle)`
  : `\n${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
